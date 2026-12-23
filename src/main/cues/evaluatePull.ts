import {
  abilityStateAt,
  classifyPresses,
  evaluateOccurrences,
  type BurstCoverage,
} from './coverage';
import {
  formatCueTime,
  formatPlanGapLine,
  formatPrimaryCue,
  formatRepeatCallout,
  findingLabel,
  type PlanGapDetail,
} from './formatCue';
import { priorityMatchesAbility, resolvePriorityEntries } from './planInputs';
import { DEFAULT_SETTINGS, resolveSettings } from './precedence';
import { isRepeatKillingBlow, type RepeatContext } from './repeat';
import type {
  AuraEvent,
  CueButton,
  CueCard,
  CueFeedbackPattern,
  CueSettings,
  DamageSequenceKey,
  DeathEvent,
  FindingKey,
  KnownOwnDeath,
  PlanInputs,
  SurvivalAbility,
  SurvivalKit,
  Timeline,
} from './types';

export type EvaluatePullArgs = {
  timeline: Timeline;
  kit: SurvivalKit;
  plan?: PlanInputs;
  settings?: CueSettings;
  previous?: RepeatContext;
  rejectedPatterns?: CueFeedbackPattern[];
};

type FallbackSelection = {
  key: DamageSequenceKey;
  eventName: string;
  timeSec: number;
  priorHitName?: string;
  gapSec?: number;
  debuffName?: string;
  castName?: string;
};

type GapWithTime = PlanGapDetail & { ts?: number };

function toButton(ability: SurvivalAbility): CueButton {
  return {
    id: ability.id,
    name: ability.name,
    cooldownSec: ability.cooldownSec,
  };
}

function availableDefensivesAt(
  timeline: Timeline,
  kit: SurvivalKit,
  atTs: number,
): CueButton[] {
  return kit.abilities
    .filter(
      (ability) =>
        ability.coverCapable &&
        ability.validated &&
        abilityStateAt(timeline, ability, atTs).state === 'available',
    )
    .sort((a, b) => {
      const effA = a.cooldownSec / Math.max(1, a.charges ?? 1);
      const effB = b.cooldownSec / Math.max(1, b.charges ?? 1);
      return effA - effB || a.id - b.id;
    })
    .map(toButton);
}

function feedbackMatches(
  pattern: CueFeedbackPattern,
  death: DeathEvent,
  finding: FindingKey | 'watch',
): boolean {
  if (pattern.finding !== finding) {
    return false;
  }
  const kb = death.killingBlow;
  if (!kb) {
    return false;
  }
  if (pattern.killingBlowId > 0 && kb.abilityId > 0) {
    return pattern.killingBlowId === kb.abilityId;
  }
  return (
    pattern.killingBlowName.trim().toLowerCase() ===
    kb.abilityName.trim().toLowerCase()
  );
}

function killEventName(death: DeathEvent, fallback: string): string {
  return death.killingBlow?.abilityName || fallback;
}

function findDeathReport(
  reports: BurstCoverage[],
  death: DeathEvent,
): BurstCoverage | undefined {
  const kbTs = death.killingBlow?.ts ?? death.ts;
  const exact = reports.find((r) =>
    r.ownTicks.some((t) => t.ts === kbTs || t.ts === death.ts),
  );
  if (exact) {
    return exact;
  }
  const overlapping = reports
    .filter((r) => r.lethal && r.ownTicks.length > 0)
    .filter((r) => {
      const first = r.ownTicks[0].ts;
      const last = r.ownTicks[r.ownTicks.length - 1].ts;
      return first <= death.ts + 1000 && death.ts <= last + 2500;
    })
    .sort((a, b) => {
      const aLast = a.ownTicks[a.ownTicks.length - 1].ts;
      const bLast = b.ownTicks[b.ownTicks.length - 1].ts;
      return Math.abs(death.ts - aLast) - Math.abs(death.ts - bLast);
    });
  return overlapping[0];
}

function activeHostileDebuffs(timeline: Timeline, atTs: number): AuraEvent[] {
  const active = new Map<number, AuraEvent>();
  const events = timeline.auras
    .filter(
      (a) =>
        a.targetGuid === timeline.ownGuid &&
        a.auraType.toUpperCase() === 'DEBUFF' &&
        a.ts <= atTs,
    )
    .sort((a, b) => a.ts - b.ts);
  for (const event of events) {
    if (event.applied) {
      active.set(event.spellId, event);
    } else {
      active.delete(event.spellId);
    }
  }
  return [...active.values()]
    .filter(
      (a) =>
        a.sourceGuid !== timeline.ownGuid &&
        !a.sourceGuid.startsWith('Player-') &&
        a.spellId > 0,
    )
    .sort((a, b) => b.ts - a.ts || a.spellId - b.spellId);
}

function priorOwnDamageBefore(timeline: Timeline, atTs: number) {
  return timeline.damage
    .filter(
      (d) =>
        d.isOwn &&
        d.ts < atTs &&
        d.sourceGuid !== timeline.ownGuid &&
        !d.sourceGuid.startsWith('Player-'),
    )
    .sort((a, b) => a.ts - b.ts || a.abilityId - b.abilityId);
}

function recoveredAboveForty(
  timeline: Timeline,
  afterTs: number,
  beforeTs: number,
): boolean {
  return timeline.heals.some(
    (h) =>
      h.isOwn &&
      h.ts > afterTs &&
      h.ts < beforeTs &&
      h.maxHp > 0 &&
      h.hpAfter / h.maxHp > 0.4,
  );
}

function findSetupHit(
  timeline: Timeline,
  death: DeathEvent,
): FallbackSelection | undefined {
  const kb = death.killingBlow;
  if (!kb) {
    return undefined;
  }
  const hits = priorOwnDamageBefore(timeline, kb.ts)
    .filter((d) => d.ts >= kb.ts - 8000)
    .filter((d) => {
      const maxHp = d.maxHp || kb.maxHp;
      if (maxHp <= 0) {
        return false;
      }
      const bigHit = d.amount >= maxHp * 0.25;
      const leftLow =
        d.hpAfter / maxHp < 0.4 && !recoveredAboveForty(timeline, d.ts, kb.ts);
      return bigHit || leftLow;
    })
    .sort((a, b) => b.ts - a.ts || a.abilityId - b.abilityId);
  const setup = hits[0];
  if (!setup) {
    return undefined;
  }
  return {
    key: 'setupHit',
    eventName: kb.abilityName,
    timeSec: kb.at,
    priorHitName: setup.abilityName,
    gapSec: Math.max(0, (kb.ts - setup.ts) / 1000),
  };
}

function findLowHp(
  timeline: Timeline,
  death: DeathEvent,
): FallbackSelection | undefined {
  const kb = death.killingBlow;
  if (!kb || kb.maxHp <= 0) {
    return undefined;
  }
  let hpBefore = death.hpBefore ?? kb.hpAfter + kb.amount;
  if (death.hpBefore === undefined) {
    const prior = priorOwnDamageBefore(timeline, kb.ts).pop();
    if (prior) {
      hpBefore = prior.hpAfter;
    }
  }
  if (hpBefore >= kb.maxHp * 0.35) {
    return undefined;
  }
  return { key: 'lowHp', eventName: kb.abilityName, timeSec: kb.at };
}

function findHostileDebuff(
  timeline: Timeline,
  death: DeathEvent,
): FallbackSelection | undefined {
  const kb = death.killingBlow;
  if (!kb) {
    return undefined;
  }
  const debuff = activeHostileDebuffs(timeline, kb.ts)[0];
  if (!debuff) {
    return undefined;
  }
  return {
    key: 'debuff',
    eventName: kb.abilityName,
    timeSec: kb.at,
    debuffName: debuff.abilityName,
  };
}

function findUnfinishedCast(
  timeline: Timeline,
  death: DeathEvent,
): FallbackSelection | undefined {
  const kb = death.killingBlow;
  if (!kb) {
    return undefined;
  }
  const casts = timeline.casts
    .filter((c) => c.own && c.ts <= kb.ts)
    .sort((a, b) => a.ts - b.ts || a.abilityId - b.abilityId);
  const starts = casts
    .filter((c) => c.kind === 'start' || c.kind === 'channel')
    .filter((c) => kb.ts - c.ts <= 6000)
    .filter((c) => {
      const finished = casts.some(
        (later) =>
          later.ts > c.ts &&
          later.ts <= kb.ts &&
          later.abilityId === c.abilityId &&
          (later.kind === 'success' || later.kind === 'interrupt'),
      );
      return !finished;
    })
    .sort((a, b) => b.ts - a.ts || a.abilityId - b.abilityId);
  const unfinished = starts[0];
  if (!unfinished) {
    return undefined;
  }
  return {
    key: 'castLock',
    eventName: kb.abilityName,
    timeSec: kb.at,
    castName: unfinished.abilityName,
  };
}

function findDamageFallback(
  timeline: Timeline,
  death: DeathEvent,
  order: DamageSequenceKey[],
): FallbackSelection | undefined {
  const candidates: Record<DamageSequenceKey, FallbackSelection | undefined> = {
    setupHit: findSetupHit(timeline, death),
    lowHp: findLowHp(timeline, death),
    debuff: findHostileDebuff(timeline, death),
    castLock: findUnfinishedCast(timeline, death),
  };
  for (const key of order) {
    if (candidates[key]) {
      return candidates[key];
    }
  }
  return undefined;
}

function reminderTimeMs(timeline: Timeline, timeSec: number): number {
  return timeline.identity.start + timeSec * 1000;
}

function pickRecommendation(
  timeline: Timeline,
  kit: SurvivalKit,
  plan: PlanInputs | undefined,
  report: BurstCoverage | undefined,
): { defaultButton?: CueButton; backupButton?: CueButton } {
  if (!report || report.ownTicks.length === 0) {
    return {};
  }
  const atTs = report.ownTicks[0].ts;
  const sorted = [...report.readyAtFirstTick]
    .filter((a) => a.coverCapable && a.validated)
    .sort((a, b) => {
      const effA = a.cooldownSec / Math.max(1, a.charges ?? 1);
      const effB = b.cooldownSec / Math.max(1, b.charges ?? 1);
      return effA - effB || a.id - b.id;
    });
  const preferred = plan?.reminders
    .filter((r) => r.spellId !== undefined)
    .filter((r) => {
      const reminderAt = reminderTimeMs(timeline, r.timeSec);
      return Math.abs(reminderAt - atTs) <= 5000;
    })
    .sort(
      (a, b) => a.timeSec - b.timeSec || (a.spellId ?? 0) - (b.spellId ?? 0),
    )
    .map((r) => kit.abilities.find((a) => a.id === r.spellId))
    .find(
      (a): a is SurvivalAbility =>
        Boolean(a) &&
        a!.coverCapable &&
        a!.validated &&
        abilityStateAt(timeline, a!, atTs).state === 'available',
    );

  const ordered: SurvivalAbility[] = [];
  if (preferred) {
    ordered.push(preferred);
  }
  for (const ability of sorted) {
    if (!ordered.some((a) => a.id === ability.id)) {
      ordered.push(ability);
    }
  }
  if (ordered.length === 0) {
    return {};
  }
  return {
    defaultButton: toButton(ordered[0]),
    backupButton: ordered[1] ? toButton(ordered[1]) : undefined,
  };
}

function isReminderAssignedPress(
  timeline: Timeline,
  plan: PlanInputs | undefined,
  abilityId: number,
  castTs: number,
): boolean {
  if (!plan) {
    return false;
  }
  return plan.reminders.some(
    (r) =>
      r.spellId === abilityId &&
      Math.abs(reminderTimeMs(timeline, r.timeSec) - castTs) <= 5000,
  );
}

type ConfidentFinding = {
  key: 'missedCover' | 'insufficientCover' | 'cooldownSpentTooEarly';
  report?: BurstCoverage;
  eventName: string;
  wastedButtonName?: string;
  ts: number;
};

function collectConfidentFindings(
  timeline: Timeline,
  kit: SurvivalKit,
  plan: PlanInputs | undefined,
  death: DeathEvent,
  reports: BurstCoverage[],
): ConfidentFinding[] {
  const findings: ConfidentFinding[] = [];
  const deathReport = findDeathReport(reports, death);
  if (deathReport?.missedCover) {
    findings.push({
      key: 'missedCover',
      report: deathReport,
      eventName: deathReport.occurrence.abilityName,
      ts: deathReport.ownTicks[0].ts,
    });
  }
  if (deathReport?.insufficientCover) {
    findings.push({
      key: 'insufficientCover',
      report: deathReport,
      eventName: deathReport.occurrence.abilityName,
      ts: deathReport.ownTicks[0].ts,
    });
  }

  const presses = classifyPresses(timeline, kit);
  for (const press of presses) {
    if (!press.wasted) {
      continue;
    }
    if (
      isReminderAssignedPress(timeline, plan, press.ability.id, press.castTs)
    ) {
      continue;
    }
    const laterLethal = reports
      .filter((r) => r.lethal && r.ownTicks.length > 0)
      .filter((r) => r.ownTicks[0].ts > press.castTs)
      .filter((r) => !r.covered)
      .filter((r) => {
        const state = abilityStateAt(timeline, press.ability, r.ownTicks[0].ts);
        return state.state === 'cooldown' || state.state === 'active';
      })
      .sort((a, b) => a.ownTicks[0].ts - b.ownTicks[0].ts);
    const later = laterLethal[0];
    if (!later) {
      continue;
    }
    findings.push({
      key: 'cooldownSpentTooEarly',
      report: later,
      eventName: later.occurrence.abilityName,
      wastedButtonName: press.ability.name,
      ts: later.ownTicks[0].ts,
    });
  }
  return findings;
}

function pushGap(gaps: GapWithTime[], gap: GapWithTime): void {
  const key = `${gap.reason}|${gap.eventName}|${gap.otherEventName ?? ''}|${gap.abilityName ?? ''}|${gap.ts ?? ''}`;
  if (
    !gaps.some(
      (g) =>
        `${g.reason}|${g.eventName}|${g.otherEventName ?? ''}|${g.abilityName ?? ''}|${g.ts ?? ''}` ===
        key,
    )
  ) {
    gaps.push(gap);
  }
}

function collectPlanGaps(
  timeline: Timeline,
  kit: SurvivalKit,
  plan: PlanInputs | undefined,
  reports: BurstCoverage[],
): GapWithTime[] {
  const gaps: GapWithTime[] = [];
  if (!plan) {
    return gaps;
  }
  if (plan.reminders.length > 0) {
    for (const reminder of plan.reminders) {
      if (reminder.spellId === undefined) {
        continue;
      }
      const ability = kit.abilities.find((a) => a.id === reminder.spellId);
      if (!ability || !ability.coverCapable || ability.cooldownSec <= 0) {
        continue;
      }
      const reminderAt = reminderTimeMs(timeline, reminder.timeSec);
      const returnAt = reminderAt + ability.cooldownSec * 1000;
      const laterReports = reports
        .filter((r) => r.lethal && r.ownTicks.length > 0 && !r.covered)
        .filter((r) => {
          const first = r.ownTicks[0].ts;
          return first > reminderAt && first < returnAt;
        });
      for (const report of laterReports) {
        pushGap(gaps, {
          eventName: report.occurrence.abilityName,
          reason: 'assigned-earlier-spend',
          abilityName: ability.name,
          ts: report.ownTicks[0].ts,
        });
      }
    }
  }

  const resolvedPriority = resolvePriorityEntries(plan.priority, timeline);
  const matchedPriority = resolvedPriority.filter(
    (r) => r.matched && r.matchedSpellIds.length > 0,
  );

  // Two must-cover priority abilities whose bursts overlap collide.
  for (let i = 0; i < matchedPriority.length; i += 1) {
    for (let j = i + 1; j < matchedPriority.length; j += 1) {
      const a = matchedPriority[i];
      const b = matchedPriority[j];
      const aOccs = timeline.occurrences.filter(
        (o) =>
          o.burst &&
          !o.background &&
          priorityMatchesAbility(a.entry, o.spellId, o.abilityName),
      );
      const bOccs = timeline.occurrences.filter(
        (o) =>
          o.burst &&
          !o.background &&
          priorityMatchesAbility(b.entry, o.spellId, o.abilityName),
      );
      for (const oa of aOccs) {
        for (const ob of bOccs) {
          const aFirst = oa.ticks[0]?.ts;
          const bFirst = ob.ticks[0]?.ts;
          if (aFirst === undefined || bFirst === undefined) {
            continue;
          }
          if (Math.abs(aFirst - bFirst) <= 1000) {
            pushGap(gaps, {
              eventName: oa.abilityName,
              otherEventName: ob.abilityName,
              reason: 'priority-collision',
              ts: Math.min(aFirst, bFirst),
            });
          }
        }
      }
    }
  }

  // A plan reminder's cooldown overlaps a must-cover priority occurrence.
  for (const reminder of plan.reminders) {
    if (reminder.spellId === undefined) {
      continue;
    }
    const reminderAt = reminderTimeMs(timeline, reminder.timeSec);
    const ability = kit.abilities.find((a) => a.id === reminder.spellId);
    if (!ability || !ability.coverCapable || ability.cooldownSec <= 0) {
      continue;
    }
    const returnAt = reminderAt + ability.cooldownSec * 1000;
    for (const resolved of matchedPriority) {
      const occurrences = timeline.occurrences.filter(
        (o) =>
          o.burst &&
          !o.background &&
          priorityMatchesAbility(resolved.entry, o.spellId, o.abilityName),
      );
      for (const occ of occurrences) {
        const first = occ.ticks[0]?.ts;
        if (first === undefined || first <= reminderAt || first >= returnAt) {
          continue;
        }
        const report = reports.find((r) => r.occurrence.key === occ.key);
        if (report && report.covered) {
          continue;
        }
        pushGap(gaps, {
          eventName: occ.abilityName,
          reason: 'nsrt-cooldown-collision',
          abilityName: ability.name,
          ts: first,
        });
      }
    }
  }

  // No single survival button covers every tick of a must-cover priority burst.
  for (const resolved of matchedPriority) {
    const occurrences = timeline.occurrences.filter(
      (o) =>
        o.burst &&
        !o.background &&
        priorityMatchesAbility(resolved.entry, o.spellId, o.abilityName),
    );
    for (const occ of occurrences) {
      const report = reports.find((r) => r.occurrence.key === occ.key);
      if (!report || report.tickCoverage.length <= 1) {
        continue;
      }
      const firstSet = new Set(
        report.tickCoverage[0].covering.map((a) => a.id),
      );
      const common = [...firstSet].filter((id) =>
        report.tickCoverage.every((tc) => tc.covering.some((a) => a.id === id)),
      );
      if (common.length === 0) {
        pushGap(gaps, {
          eventName: occ.abilityName,
          reason: 'single-button-burst',
          ts: report.ownTicks[0].ts,
        });
      }
    }
  }

  return gaps;
}

function selectGapsForDeath(
  gaps: GapWithTime[],
  death: DeathEvent,
  primaryEventName?: string,
): GapWithTime[] {
  if (gaps.length <= 1) {
    return gaps;
  }
  const near = gaps.filter(
    (g) =>
      g.ts !== undefined &&
      Math.abs(g.ts - (death.killingBlow?.ts ?? death.ts)) <= 8000,
  );
  const named = near.filter(
    (g) => primaryEventName && g.eventName === primaryEventName,
  );
  if (named.length > 0) {
    return named;
  }
  if (near.length > 0) {
    return near;
  }
  return gaps;
}

export function evaluatePull(args: EvaluatePullArgs): CueCard[] {
  const { timeline, kit, plan, previous } = args;
  const rejectedPatterns = args.rejectedPatterns ?? [];
  const settings = args.settings
    ? resolveSettings(args.settings).settings
    : DEFAULT_SETTINGS;
  const reports = evaluateOccurrences(timeline, kit);
  const allGaps = kit.complete
    ? collectPlanGaps(timeline, kit, plan, reports)
    : [];
  const ownDeaths = timeline.deaths
    .filter((d) => d.isOwn)
    .sort((a, b) => a.ts - b.ts || a.guid.localeCompare(b.guid));

  const cards: CueCard[] = [];
  for (const death of ownDeaths) {
    const kb = death.killingBlow;
    const gatePassed = kit.complete;
    const repeat = isRepeatKillingBlow(kb, previous);
    const repeatAbility = kb?.abilityName ?? 'the same hit';
    const repeatCallout = repeat
      ? formatRepeatCallout(repeatAbility, kb?.at ?? death.at)
      : undefined;

    const eventName = killEventName(death, 'the hit');
    const fallback = gatePassed
      ? findDamageFallback(timeline, death, settings.damageSequence)
      : undefined;
    const confidentFindings = gatePassed
      ? collectConfidentFindings(timeline, kit, plan, death, reports)
      : [];
    const confidentByKey = new Map<FindingKey, ConfidentFinding>();
    for (const f of confidentFindings) {
      if (!confidentByKey.has(f.key)) {
        confidentByKey.set(f.key, f);
      }
    }

    const present = new Set<FindingKey>();
    for (const key of confidentByKey.keys()) {
      present.add(key);
    }
    if (repeat) {
      present.add('repeatTiming');
    }
    if (gatePassed) {
      present.add('damageSequence');
    }

    const rejected = (finding: FindingKey | 'watch') =>
      rejectedPatterns.some((pattern) =>
        feedbackMatches(pattern, death, finding),
      );
    const initialGaps = gatePassed
      ? selectGapsForDeath(allGaps, death, fallback?.eventName ?? eventName)
      : [];

    const candidateKeys: FindingKey[] = gatePassed
      ? settings.precedence.filter((key) => present.has(key))
      : repeat
        ? ['repeatTiming']
        : [];
    let chosen: FindingKey | undefined;
    for (const key of candidateKeys) {
      if (rejected(key)) {
        continue;
      }
      if (
        gatePassed &&
        key === 'damageSequence' &&
        !fallback &&
        initialGaps.length > 0 &&
        rejected('missedCover')
      ) {
        continue;
      }
      chosen = key;
      break;
    }

    const deathGaps = gatePassed
      ? selectGapsForDeath(
          allGaps,
          death,
          chosen && confidentByKey.get(chosen)
            ? confidentByKey.get(chosen)!.eventName
            : (fallback?.eventName ?? eventName),
        )
      : [];
    const availableDefensives = availableDefensivesAt(
      timeline,
      kit,
      kb?.ts ?? death.ts,
    );

    let finding: FindingKey | 'watch' = 'watch';
    let primary = '';
    let defaultButton: CueButton | undefined;
    let backupButton: CueButton | undefined;
    let planGap: string | undefined;
    let isFallback = false;
    let isWatch = false;

    if (chosen === 'repeatTiming') {
      finding = 'repeatTiming';
      primary = formatPrimaryCue({
        finding: 'repeatTiming',
        eventName,
        timeSec: kb?.at ?? death.at,
      });
      isFallback = true;
    } else if (chosen === 'damageSequence') {
      if (!fallback && deathGaps.length > 0) {
        // The plan alone is at fault: No cover for [event] is primary and the
        // plan-gap line explains it.
        const gap = deathGaps[0];
        finding = 'missedCover';
        primary = formatPrimaryCue({
          finding: 'missedCover',
          eventName: gap.eventName,
          noCover: true,
        });
        planGap = formatPlanGapLine(gap);
        for (const extra of deathGaps.slice(1)) {
          planGap += ` ${formatPlanGapLine(extra)}`;
        }
      } else if (fallback) {
        finding = 'damageSequence';
        primary = formatPrimaryCue({
          finding: 'damageSequence',
          fallbackKey: fallback.key,
          eventName: fallback.eventName,
          timeSec: fallback.timeSec,
          priorHitName: fallback.priorHitName,
          gapSec: fallback.gapSec,
          debuffName: fallback.debuffName,
          castName: fallback.castName,
        });
        isFallback = true;
        if (deathGaps.length > 0) {
          planGap = deathGaps.map(formatPlanGapLine).join(' ');
        }
      } else {
        finding = 'watch';
        primary = formatPrimaryCue({
          finding: 'watch',
          eventName,
          timeSec: kb?.at ?? death.at,
        });
        isFallback = true;
        isWatch = true;
        if (deathGaps.length > 0) {
          planGap = deathGaps.map(formatPlanGapLine).join(' ');
        }
      }
    } else if (chosen) {
      finding = chosen;
      const confident = confidentByKey.get(chosen)!;
      const rec = pickRecommendation(timeline, kit, plan, confident.report);
      defaultButton = rec.defaultButton;
      backupButton = rec.backupButton;
      primary = formatPrimaryCue({
        finding: chosen,
        eventName: confident.eventName,
        timeSec: confident.ts / 1000,
        defaultButton,
        wastedButtonName: confident.wastedButtonName,
      });
      if (deathGaps.length > 0) {
        planGap = deathGaps.map(formatPlanGapLine).join(' ');
      }
    } else {
      finding = 'watch';
      primary = formatPrimaryCue({
        finding: 'watch',
        eventName,
        timeSec: kb?.at ?? death.at,
      });
      isFallback = true;
      isWatch = true;
    }

    const deathKey = `${death.guid}-${death.ts}`;
    cards.push({
      id: deathKey,
      deathKey,
      timestamp: kb?.at ?? death.at,
      guid: death.guid,
      isOwn: true,
      primary,
      finding,
      findingLabel: findingLabel(finding),
      repeat,
      repeatCallout,
      planGap,
      killingBlowId: kb?.abilityId,
      killingBlowName: kb?.abilityName,
      availableDefensives,
      defaultButton,
      backupButton,
      fallback: !gatePassed || isFallback,
      watch: isWatch,
    });
  }
  return cards;
}

export function unavailableFallbackCards(known: KnownOwnDeath[]): CueCard[] {
  return [...known]
    .filter((d) => d.guid)
    .sort((a, b) => a.timestamp - b.timestamp || a.guid.localeCompare(b.guid))
    .map((death) => {
      const deathKey = `${death.guid}-${death.timestamp}`;
      const seconds = Math.max(0, death.timestamp);
      return {
        id: deathKey,
        deathKey,
        timestamp: seconds,
        guid: death.guid,
        isOwn: true as const,
        primary: `Log unavailable — an own death was observed at ~${formatCueTime(seconds)}. Review when the combat log is readable.`,
        finding: 'watch' as const,
        findingLabel: findingLabel('watch'),
        repeat: false,
        availableDefensives: [],
        fallback: true,
        watch: true,
      };
    });
}
