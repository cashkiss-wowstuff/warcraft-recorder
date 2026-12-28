import { auraStateAt } from './defensiveEvidence';
import { percentOf } from './recap';
import type {
  CueNextAction,
  CueTimingEvidence,
  DeathEvent,
  Occurrence,
  PullRecord,
  SurvivalAbility,
  Timeline,
} from './types';

const MIN_EXPIRY_GAP_MS = 500;
const MAX_EXPIRY_GAP_MS = 6000;
const SAME_PHASE_WINDOW_SEC = 15;
const COMPARABLE_DAMAGE_RATIO_MIN = 0.5;
const COMPARABLE_DAMAGE_RATIO_MAX = 2;
const COMPARABLE_HP_PCT_DIFF_MAX = 25;

type CastExpiry = {
  ability: SurvivalAbility;
  castTs: number;
  castAt: number;
  endTs: number;
  endAt: number;
  basis: 'aura-removed' | 'cast-duration';
  gapMs: number;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function isObservedDefensiveActiveAt(
  timeline: Timeline,
  ability: SurvivalAbility,
  atMs: number,
): boolean {
  const aura = auraStateAt(timeline, ability.id, atMs);
  if (aura) {
    return aura.active;
  }
  if (ability.durationSec <= 0) {
    return false;
  }
  const durationMs = ability.durationSec * 1000;
  return timeline.casts.some(
    (cast) =>
      cast.own &&
      cast.kind === 'success' &&
      cast.abilityId === ability.id &&
      cast.ts <= atMs &&
      atMs - cast.ts <= durationMs,
  );
}

function firstEndingAuraAfter(
  timeline: Timeline,
  abilityId: number,
  castTs: number,
  lethalTs: number,
): number | undefined {
  const events = timeline.auras
    .filter(
      (aura) =>
        aura.targetGuid === timeline.ownGuid &&
        aura.spellId === abilityId &&
        aura.ts >= castTs &&
        aura.ts <= lethalTs,
    )
    .sort((a, b) => a.ts - b.ts);
  return events.find((event) => !event.applied)?.ts;
}

function findExpiringDefensive(
  timeline: Timeline,
  kitAbilities: SurvivalAbility[],
  lethalTs: number,
): CastExpiry | undefined {
  const candidates: CastExpiry[] = [];
  for (const ability of kitAbilities) {
    if (ability.durationSec <= 0) {
      continue;
    }
    const casts = timeline.casts
      .filter(
        (cast) =>
          cast.own &&
          cast.kind === 'success' &&
          cast.abilityId === ability.id &&
          cast.ts <= lethalTs,
      )
      .sort((a, b) => a.ts - b.ts);
    for (const cast of casts) {
      const durationMs = ability.durationSec * 1000;
      const auraAtLethal = auraStateAt(timeline, ability.id, lethalTs);
      if (auraAtLethal?.active) {
        // The aura was still observed active on the lethal hit.
        continue;
      }
      const removalTs = firstEndingAuraAfter(
        timeline,
        ability.id,
        cast.ts,
        lethalTs,
      );
      let endTs: number;
      let basis: CastExpiry['basis'];
      if (
        removalTs !== undefined &&
        removalTs >= cast.ts &&
        removalTs <= cast.ts + durationMs + 1000
      ) {
        endTs = removalTs;
        basis = 'aura-removed';
      } else {
        endTs = cast.ts + durationMs;
        basis = 'cast-duration';
      }
      // If any aura event after the cast exists but the aura is still active
      // at lethal, it was handled above. A removal after nominal duration is
      // ignored; the observed cast duration bounds coverage.
      const gapMs = lethalTs - endTs;
      if (gapMs < MIN_EXPIRY_GAP_MS || gapMs > MAX_EXPIRY_GAP_MS) {
        continue;
      }
      const relativeEndAt = cast.at + (endTs - cast.ts) / 1000;
      candidates.push({
        ability,
        castTs: cast.ts,
        castAt: cast.at,
        endTs,
        endAt: round1(relativeEndAt),
        basis,
        gapMs,
      });
    }
  }
  if (candidates.length === 0) {
    return undefined;
  }
  candidates.sort((a, b) => b.endTs - a.endTs || b.castTs - a.castTs);
  return candidates[0];
}

function tickMatchesOccurrence(
  tickTs: number,
  occurrence: Occurrence,
  timeline: Timeline,
): boolean {
  return (
    tickTs >= timeline.identity.start + occurrence.startAt * 1000 - 100 &&
    tickTs <= timeline.identity.start + occurrence.endAt * 1000 + 100
  );
}

function sameMechanic(a: Occurrence, b: Occurrence): boolean {
  return (
    a.sourceGuid === b.sourceGuid &&
    a.spellId === b.spellId &&
    a.abilityName === b.abilityName
  );
}

function findLethalOccurrence(
  timeline: Timeline,
  death: DeathEvent,
): Occurrence | undefined {
  const kb = death.killingBlow;
  if (!kb) {
    return undefined;
  }
  const lethalAt = kb.at;
  const matches = timeline.occurrences.filter(
    (occ) =>
      occ.spellId === kb.abilityId &&
      occ.sourceGuid === kb.sourceGuid &&
      occ.abilityName === kb.abilityName &&
      occ.startAt <= lethalAt + 0.01 &&
      occ.endAt >= lethalAt - 0.05,
  );
  if (matches.length === 0) {
    return undefined;
  }
  matches.sort((a, b) => b.startAt - a.startAt);
  return matches[0];
}

type CoverageAroundHit = {
  beforeSec: number;
  afterSec: number;
  certainty: 'observed' | 'estimated';
};

function coverageAroundHit(
  timeline: Timeline,
  ability: SurvivalAbility,
  hitTs: number,
): CoverageAroundHit | undefined {
  const auras = timeline.auras
    .filter(
      (aura) =>
        aura.targetGuid === timeline.ownGuid && aura.spellId === ability.id,
    )
    .sort((a, b) => a.ts - b.ts);
  let openAt: number | undefined;
  for (const aura of auras) {
    if (aura.applied) {
      openAt = aura.ts;
    } else if (openAt !== undefined) {
      if (openAt <= hitTs && aura.ts >= hitTs) {
        return {
          beforeSec: round1((hitTs - openAt) / 1000),
          afterSec: round1((aura.ts - hitTs) / 1000),
          certainty: 'observed',
        };
      }
      openAt = undefined;
    }
  }
  if (openAt !== undefined && openAt <= hitTs) {
    return {
      beforeSec: round1((hitTs - openAt) / 1000),
      afterSec: 0,
      certainty: 'observed',
    };
  }
  const casts = timeline.casts
    .filter(
      (cast) =>
        cast.own &&
        cast.kind === 'success' &&
        cast.abilityId === ability.id &&
        cast.ts <= hitTs,
    )
    .sort((a, b) => a.ts - b.ts);
  const cast = casts[casts.length - 1];
  if (cast && ability.durationSec > 0) {
    const endTs = cast.ts + ability.durationSec * 1000;
    if (endTs >= hitTs) {
      return {
        beforeSec: round1((hitTs - cast.ts) / 1000),
        afterSec: round1((endTs - hitTs) / 1000),
        certainty: 'estimated',
      };
    }
  }
  return undefined;
}

type EarlierMatch = {
  pull: PullRecord;
  occurrence: Occurrence;
  hitTs: number;
  occurrenceDamage: number;
  occurrenceHpBeforePct?: number;
  samePhase: boolean;
};

function earlierOccurrenceMatch(
  previous: PullRecord,
  target: Occurrence,
  ability: SurvivalAbility,
  current: {
    damage: number;
    hpBeforePct?: number;
    occurrenceStartAt: number;
  },
): EarlierMatch | undefined {
  const timeline = previous.timeline;
  if (timeline.error) {
    return undefined;
  }
  const ownDeaths = timeline.deaths.filter((death) => death.isOwn);
  const matches: EarlierMatch[] = [];
  for (const occurrence of timeline.occurrences) {
    if (!sameMechanic(occurrence, target)) {
      continue;
    }
    const ticks = timeline.damage
      .filter(
        (hit) =>
          hit.isOwn &&
          hit.sourceGuid === occurrence.sourceGuid &&
          hit.abilityId === occurrence.spellId &&
          tickMatchesOccurrence(hit.ts, occurrence, timeline),
      )
      .sort((a, b) => a.ts - b.ts);
    if (ticks.length === 0) {
      continue;
    }
    if (ticks.some((hit) => hit.overkill > 0 || hit.hpAfter <= 0)) {
      continue;
    }
    const occStartMs = timeline.identity.start + occurrence.startAt * 1000;
    const occEndMs = timeline.identity.start + occurrence.endAt * 1000;
    if (
      ownDeaths.some(
        (death) => death.ts >= occStartMs - 200 && death.ts <= occEndMs + 1500,
      )
    ) {
      continue;
    }
    if (
      !ticks.every((hit) =>
        isObservedDefensiveActiveAt(timeline, ability, hit.ts),
      )
    ) {
      continue;
    }
    const occurrenceDamage = ticks.reduce((sum, hit) => sum + hit.amount, 0);
    if (occurrenceDamage <= 0 || current.damage <= 0) {
      continue;
    }
    const ratio = current.damage / occurrenceDamage;
    if (
      ratio < COMPARABLE_DAMAGE_RATIO_MIN ||
      ratio > COMPARABLE_DAMAGE_RATIO_MAX
    ) {
      continue;
    }
    const firstTick = ticks[0];
    const hpBefore =
      firstTick.hpBefore ??
      Math.max(0, firstTick.hpAfter + firstTick.amount - firstTick.overkill);
    const hpPct = percentOf(hpBefore, firstTick.maxHp);
    if (
      hpPct !== undefined &&
      current.hpBeforePct !== undefined &&
      Math.abs(hpPct - current.hpBeforePct) > COMPARABLE_HP_PCT_DIFF_MAX
    ) {
      continue;
    }
    matches.push({
      pull: previous,
      occurrence,
      hitTs: ticks[ticks.length - 1].ts,
      occurrenceDamage,
      occurrenceHpBeforePct: hpPct,
      samePhase:
        Math.abs(occurrence.startAt - current.occurrenceStartAt) <=
        SAME_PHASE_WINDOW_SEC,
    });
  }
  if (matches.length === 0) {
    return undefined;
  }
  matches.sort((a, b) => b.occurrence.startAt - a.occurrence.startAt);
  return matches[0];
}

export function selectTimingAction(args: {
  timeline: Timeline;
  kitAbilities: SurvivalAbility[];
  death: DeathEvent;
  previousPulls: PullRecord[];
}): CueNextAction | undefined {
  const { timeline, kitAbilities, death, previousPulls } = args;
  const kb = death.killingBlow;
  if (!kb || kb.amount <= 0) {
    return undefined;
  }
  const specId = timeline.specId ?? timeline.identity.specId;
  if (specId === undefined) {
    // Without a known spec we cannot establish comparability.
    return undefined;
  }
  const expiring = findExpiringDefensive(timeline, kitAbilities, kb.ts);
  if (!expiring) {
    return undefined;
  }
  const lethalOccurrence = findLethalOccurrence(timeline, death);
  if (!lethalOccurrence) {
    return undefined;
  }
  const hpBefore =
    death.hpBefore ?? Math.max(0, kb.hpAfter + kb.amount - kb.overkill);
  const hpBeforePct = percentOf(hpBefore, kb.maxHp ?? death.maxHp);

  const eligiblePrevious = previousPulls
    .filter(
      (pull) =>
        pull.logStatus === 'complete' &&
        !pull.timeline.error &&
        pull.identity.playerGuid === timeline.identity.playerGuid &&
        pull.identity.encounterId === timeline.identity.encounterId &&
        pull.identity.difficultyId === timeline.identity.difficultyId &&
        pull.identity.start < timeline.identity.start &&
        (pull.timeline.specId ?? pull.timeline.identity.specId) === specId,
    )
    .sort((a, b) => b.identity.start - a.identity.start);

  const matches: EarlierMatch[] = [];
  for (const previous of eligiblePrevious) {
    const match = earlierOccurrenceMatch(
      previous,
      lethalOccurrence,
      expiring.ability,
      {
        damage: kb.amount,
        hpBeforePct,
        occurrenceStartAt: lethalOccurrence.startAt,
      },
    );
    if (match) {
      matches.push(match);
    }
  }
  if (matches.length === 0) {
    return undefined;
  }
  matches.sort((a, b) => {
    if (a.samePhase !== b.samePhase) {
      return a.samePhase ? -1 : 1;
    }
    if (a.pull.identity.start !== b.pull.identity.start) {
      return b.pull.identity.start - a.pull.identity.start;
    }
    return b.occurrence.startAt - a.occurrence.startAt;
  });
  const best = matches[0];
  const earlierChronological = previousPulls
    .filter(
      (pull) =>
        pull.identity.playerGuid === timeline.identity.playerGuid &&
        pull.identity.encounterId === timeline.identity.encounterId &&
        pull.identity.difficultyId === timeline.identity.difficultyId &&
        pull.identity.start < timeline.identity.start,
    )
    .sort((a, b) => a.identity.start - b.identity.start);
  const earlierIndex = earlierChronological.findIndex(
    (pull) => pull.pullKey === best.pull.pullKey,
  );
  const earlierPullNumber = Math.max(1, earlierIndex + 1);
  const earlierPullsAgo =
    earlierIndex >= 0 ? earlierChronological.length - earlierIndex : undefined;

  const gapSec = expiring.gapMs / 1000;
  const shiftSec = Math.max(1, Math.ceil(gapSec + 0.5));
  const livedAgo =
    earlierPullsAgo === undefined
      ? 'earlier'
      : earlierPullsAgo === 1
        ? '1 pull ago'
        : `${earlierPullsAgo} pulls ago`;
  const ability = expiring.ability;
  const earlierAt = round1(best.occurrence.startAt);
  const earlierCoverage = coverageAroundHit(
    best.pull.timeline,
    ability,
    best.hitTs,
  );

  const evidence: CueTimingEvidence = {
    abilityId: ability.id,
    abilityName: ability.name,
    castAt: expiring.castAt,
    coverageEndAt: expiring.endAt,
    gapSec: round1(gapSec),
    coverageBasis: expiring.basis,
    earlierPullKey: best.pull.pullKey,
    earlierPullNumber,
    earlierPullsAgo,
    earlierPullStart: best.pull.identity.start,
    occurrenceStartAt: earlierAt,
    occurrenceEndAt: round1(best.occurrence.endAt),
    occurrenceDamage: best.occurrenceDamage,
    occurrenceHpBeforePct: best.occurrenceHpBeforePct,
    samePhase: best.samePhase,
    sameSpec: true,
    earlierCoverageBeforeHitSec: earlierCoverage?.beforeSec ?? 0,
    earlierCoverageAfterHitSec: earlierCoverage?.afterSec ?? 0,
    earlierCoverageCertainty: earlierCoverage?.certainty ?? 'estimated',
  };

  return {
    kind: 'delayDefensive',
    abilityId: ability.id,
    abilityName: ability.name,
    shiftSec,
    shortText: `${ability.name} +${shiftSec}s`,
    text: `You lived through this ${livedAgo}. What changed? Delay ${ability.name} by ${shiftSec}s, or ask for an external to cover ${kb.abilityName}.`,
    evidence,
  };
}
