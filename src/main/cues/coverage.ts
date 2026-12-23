import type {
  DamageHit,
  Occurrence,
  SurvivalAbility,
  SurvivalKit,
  Timeline,
} from './types';

export type AbilityState = {
  state: 'active' | 'available' | 'cooldown';
  remainingSec?: number;
};

export type TickCoverage = {
  tick: DamageHit;
  covering: SurvivalAbility[];
  covered: boolean;
};

export type BurstCoverage = {
  occurrence: Occurrence;
  ownTicks: DamageHit[];
  lethal: boolean;
  tickCoverage: TickCoverage[];
  covered: boolean;
  partiallyCovered: boolean;
  missedCover: boolean;
  insufficientCover: boolean;
  readyAtFirstTick: SurvivalAbility[];
};

export type PressEvidence =
  | 'absorbed'
  | 'immunized'
  | 'stopped-hit'
  | 'healed'
  | 'none'
  | 'legacy-internal';

export type PressOutcome = {
  ability: SurvivalAbility;
  castTs: number;
  didJob: boolean;
  wasted: boolean;
  evidence: PressEvidence;
  legacyInternal: boolean;
};

function castSuccesses(timeline: Timeline, abilityId: number): number[] {
  return timeline.casts
    .filter((c) => c.own && c.kind === 'success' && c.abilityId === abilityId)
    .map((c) => c.ts)
    .sort((a, b) => a - b);
}

function auraActiveState(
  timeline: Timeline,
  abilityId: number,
  atMs: number,
): boolean | undefined {
  const events = timeline.auras
    .filter((a) => a.targetGuid === timeline.ownGuid && a.spellId === abilityId)
    .sort((a, b) => a.ts - b.ts);
  if (events.length === 0) {
    return undefined;
  }
  let active = false;
  let seen = false;
  for (const event of events) {
    if (event.ts > atMs) {
      break;
    }
    seen = true;
    active = event.applied;
  }
  return seen ? active : undefined;
}

export function isAbilityActiveAt(
  timeline: Timeline,
  ability: SurvivalAbility,
  atMs: number,
): boolean {
  if (ability.durationSec <= 0 || !ability.coverCapable) {
    return false;
  }
  const byAura = auraActiveState(timeline, ability.id, atMs);
  if (byAura !== undefined) {
    return byAura;
  }
  const casts = castSuccesses(timeline, ability.id);
  const durationMs = ability.durationSec * 1000;
  return casts.some((ts) => ts <= atMs && atMs <= ts + durationMs);
}

/** Charge and cooldown state of a personal survival ability at `atMs`. */
export function abilityStateAt(
  timeline: Timeline,
  ability: SurvivalAbility,
  atMs: number,
): AbilityState {
  if (isAbilityActiveAt(timeline, ability, atMs)) {
    return { state: 'active' };
  }
  const maxCharges = Math.max(1, ability.charges ?? 1);
  const cooldownMs = ability.cooldownSec * 1000;
  let available = maxCharges;
  let nextRecoverAt: number | undefined;
  const casts = castSuccesses(timeline, ability.id).filter((ts) => ts <= atMs);

  const advance = (toMs: number) => {
    while (nextRecoverAt !== undefined && nextRecoverAt <= toMs) {
      if (available < maxCharges) {
        available += 1;
        if (available < maxCharges) {
          nextRecoverAt += cooldownMs;
        } else {
          nextRecoverAt = undefined;
        }
      } else {
        nextRecoverAt = undefined;
      }
    }
  };

  advance(timeline.windowStartMs);
  for (const ts of casts) {
    advance(ts);
    if (available > 0) {
      available -= 1;
      if (nextRecoverAt === undefined) {
        nextRecoverAt = ts + cooldownMs;
      }
    } else {
      // The log cannot cast an unavailable charge; advance recovery so a
      // malformed/edge sequence still converges deterministically.
      nextRecoverAt = (nextRecoverAt ?? ts) + cooldownMs;
    }
  }
  advance(atMs);

  if (available > 0) {
    return { state: 'available' };
  }
  return {
    state: 'cooldown',
    remainingSec: Math.max(
      0,
      Math.ceil(((nextRecoverAt ?? atMs) - atMs) / 1000),
    ),
  };
}

function instantHealCovers(
  timeline: Timeline,
  ability: SurvivalAbility,
  tick: DamageHit,
): boolean {
  if (ability.kind !== 'selfHeal' || ability.durationSec > 0) {
    return false;
  }
  const ownDamageBefore = timeline.damage
    .filter((d) => d.isOwn && d.ts < tick.ts)
    .sort((a, b) => a.ts - b.ts);
  const lastDamageTs = ownDamageBefore.length
    ? ownDamageBefore[ownDamageBefore.length - 1].ts
    : undefined;

  const heals = timeline.heals
    .filter(
      (h) =>
        h.isOwn &&
        h.abilityId === ability.id &&
        h.ts <= tick.ts &&
        (lastDamageTs === undefined || h.ts > lastDamageTs),
    )
    .sort((a, b) => a.ts - b.ts);
  const heal = heals[heals.length - 1];
  if (heal && heal.hpAfter > 0 && heal.amount - heal.overheal > 0) {
    return true;
  }

  const casts = castSuccesses(timeline, ability.id).filter(
    (ts) => ts <= tick.ts && (lastDamageTs === undefined || ts > lastDamageTs),
  );
  if (casts.length === 0) {
    return false;
  }
  const hpPresent =
    tick.hpBefore !== undefined
      ? tick.hpBefore > 0
      : tick.hpAfter > 0 || tick.amount > 0;
  return hpPresent;
}

export function coveringAbilitiesAtTick(
  timeline: Timeline,
  kit: SurvivalKit,
  tick: DamageHit,
): SurvivalAbility[] {
  if (!tick.isOwn) {
    return [];
  }
  const covering: SurvivalAbility[] = [];
  for (const ability of kit.abilities) {
    if (!ability.coverCapable) {
      continue;
    }
    if (ability.kind === 'selfHeal' && ability.durationSec <= 0) {
      if (instantHealCovers(timeline, ability, tick)) {
        covering.push(ability);
      }
    } else if (isAbilityActiveAt(timeline, ability, tick.ts)) {
      covering.push(ability);
    }
  }
  return covering;
}

function hpBeforeOccurrence(
  timeline: Timeline,
  occurrence: Occurrence,
  firstOwn: DamageHit,
): number | undefined {
  if (firstOwn.hpBefore !== undefined) {
    return firstOwn.hpBefore;
  }
  const priorDamage = timeline.damage
    .filter((d) => d.isOwn && d.ts < firstOwn.ts)
    .sort((a, b) => a.ts - b.ts);
  if (priorDamage.length) {
    return priorDamage[priorDamage.length - 1].hpAfter;
  }
  const priorHeals = timeline.heals
    .filter((h) => h.isOwn && h.ts <= firstOwn.ts)
    .sort((a, b) => a.ts - b.ts);
  if (priorHeals.length) {
    return priorHeals[priorHeals.length - 1].hpAfter;
  }
  // Do not fabricate a lethal verdict from an unobserved pre-hit HP.
  return undefined;
}

export function evaluateOccurrences(
  timeline: Timeline,
  kit: SurvivalKit,
): BurstCoverage[] {
  const reports: BurstCoverage[] = [];
  for (const occurrence of timeline.occurrences) {
    if (!occurrence.burst || occurrence.background) {
      continue;
    }
    const ownTicks = occurrence.ticks
      .filter((t) => t.isOwn)
      .sort((a, b) => a.ts - b.ts);
    if (ownTicks.length === 0) {
      continue;
    }
    const first = ownTicks[0];
    const hpBefore = hpBeforeOccurrence(timeline, occurrence, first);
    const totalDamage = ownTicks.reduce((sum, t) => sum + t.amount, 0);
    const lethal =
      ownTicks.some((t) => t.overkill > 0 || t.hpAfter === 0) ||
      (hpBefore !== undefined && totalDamage >= hpBefore);

    const tickCoverage: TickCoverage[] = ownTicks.map((tick) => {
      const covering = coveringAbilitiesAtTick(timeline, kit, tick);
      return { tick, covering, covered: covering.length > 0 };
    });
    const covered = tickCoverage.every((t) => t.covered);
    const anyCovered = tickCoverage.some((t) => t.covered);
    const partiallyCovered = anyCovered && !covered;
    const readyAtFirstTick = kit.abilities.filter(
      (a) =>
        a.coverCapable &&
        abilityStateAt(timeline, a, first.ts).state === 'available',
    );
    const missedCover = lethal && !anyCovered && readyAtFirstTick.length > 0;
    const insufficientCover = lethal && partiallyCovered;

    reports.push({
      occurrence,
      ownTicks,
      lethal,
      tickCoverage,
      covered,
      partiallyCovered,
      missedCover,
      insufficientCover,
      readyAtFirstTick,
    });
  }
  return reports;
}

function effectiveWindowMs(ability: SurvivalAbility): number {
  if (ability.durationSec > 0) {
    return ability.durationSec * 1000;
  }
  return ability.kind === 'selfHeal' ? 500 : 1000;
}

export function classifyPresses(
  timeline: Timeline,
  kit: SurvivalKit,
): PressOutcome[] {
  const outcomes: PressOutcome[] = [];
  for (const ability of kit.abilities) {
    const casts = castSuccesses(timeline, ability.id);
    for (const castTs of casts) {
      const windowEnd = castTs + effectiveWindowMs(ability);
      const ownHitsInWindow = timeline.damage.filter(
        (d) => d.isOwn && d.ts >= castTs && d.ts <= windowEnd,
      );

      let didJob = false;
      let evidence: PressEvidence = 'none';
      let legacyInternal = false;

      if (ability.kind === 'selfHeal') {
        const healed = timeline.heals.some(
          (h) =>
            h.isOwn &&
            h.abilityId === ability.id &&
            h.ts >= castTs &&
            h.ts <= windowEnd &&
            h.amount - h.overheal > 0,
        );
        if (healed) {
          didJob = true;
          evidence = 'healed';
        }
      }

      if (!didJob && ability.kind !== 'selfHeal') {
        const absorbed = timeline.absorbs.some(
          (a) => a.isOwn && a.ts >= castTs && a.ts <= windowEnd && a.amount > 0,
        );
        const stopped = ownHitsInWindow.some((d) => d.amount <= 0);
        if (absorbed) {
          didJob = true;
          evidence = 'absorbed';
        } else if (ability.kind === 'immunity' && ownHitsInWindow.length > 0) {
          didJob = true;
          evidence = 'immunized';
        } else if (stopped) {
          didJob = true;
          evidence = 'stopped-hit';
        }
      }

      if (!didJob) {
        const maxHp =
          ownHitsInWindow[0]?.maxHp ??
          timeline.heals.find((h) => h.isOwn)?.maxHp ??
          0;
        const anyBigHit =
          maxHp > 0 && ownHitsInWindow.some((d) => d.amount >= maxHp * 0.15);
        const hpDroppedLow = ownHitsInWindow.some(
          (d) => d.maxHp > 0 && d.hpAfter / d.maxHp <= 0.7,
        );
        if (ability.kind !== 'selfHeal' && (anyBigHit || hpDroppedLow)) {
          didJob = true;
          evidence = 'legacy-internal';
          legacyInternal = true;
        }
      }

      outcomes.push({
        ability,
        castTs,
        didJob,
        wasted: !didJob,
        evidence,
        legacyInternal,
      });
    }
  }
  outcomes.sort((a, b) => a.castTs - b.castTs);
  return outcomes;
}

export function getPressOutcomeSummary(outcomes: PressOutcome[]): {
  didJob: number;
  wasted: number;
  legacyInternalCount: number;
} {
  return {
    didJob: outcomes.filter((o) => o.didJob).length,
    wasted: outcomes.filter((o) => o.wasted).length,
    legacyInternalCount: outcomes.filter((o) => o.legacyInternal).length,
  };
}
