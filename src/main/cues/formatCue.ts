import type { CueButton, DamageSequenceKey, FindingKey } from './types';

export function formatCueTime(atSec: number): string {
  const total = Math.max(0, Math.round(atSec));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function findingLabel(finding: FindingKey | 'watch'): string {
  switch (finding) {
    case 'missedCover':
      return 'Missed cover';
    case 'cooldownSpentTooEarly':
      return 'Cooldown spent too early';
    case 'insufficientCover':
      return 'Insufficient cover';
    case 'repeatTiming':
      return 'Repeat timing';
    case 'damageSequence':
      return 'Damage sequence';
    default:
      return 'Watch for';
  }
}

export type PrimaryCueArgs = {
  finding: FindingKey | 'watch';
  eventName?: string;
  timeSec?: number;
  defaultButton?: CueButton;
  /** Used by cooldownSpentTooEarly. */
  wastedButtonName?: string;
  /** Used by plan-only No cover. */
  noCover?: boolean;
  /** Damage sequence selection detail. */
  fallbackKey?: DamageSequenceKey;
  priorHitName?: string;
  gapSec?: number;
  debuffName?: string;
  castName?: string;
};

export function formatPrimaryCue(args: PrimaryCueArgs): string {
  const event = args.eventName?.trim() || 'the hit';
  if (args.noCover) {
    return `No cover for ${event}`;
  }
  if (args.finding === 'missedCover') {
    return args.defaultButton
      ? `If ${event} hits again, press ${args.defaultButton.name} for every hit.`
      : `If ${event} hits again, have a defensive ready for it.`;
  }
  if (args.finding === 'insufficientCover') {
    return args.defaultButton
      ? `If ${event} hits again, keep a defensive up for every hit — start with ${args.defaultButton.name}.`
      : `If ${event} hits again, keep a defensive up for every hit.`;
  }
  if (args.finding === 'cooldownSpentTooEarly') {
    const wasted = args.wastedButtonName?.trim();
    return wasted
      ? `If ${event} is coming, hold ${wasted} for it instead of spending it early.`
      : `If ${event} is coming, hold that defensive for it instead of spending it early.`;
  }
  if (args.finding === 'repeatTiming') {
    return `If ${event} hits again at ~${formatCueTime(args.timeSec ?? 0)}, have your answer ready before it.`;
  }
  if (args.finding === 'damageSequence') {
    if (args.fallbackKey === 'setupHit') {
      const prior = args.priorHitName?.trim() || 'the first hit';
      const gap =
        args.gapSec !== undefined
          ? ` about ${Math.max(1, Math.round(args.gapSec))}s later`
          : '';
      return `If ${prior} lands first again, cover or recover before ${event} finishes it${gap}.`;
    }
    if (args.fallbackKey === 'lowHp') {
      return `If you are low again before ${event}, recover before it lands.`;
    }
    if (args.fallbackKey === 'debuff') {
      return `If ${args.debuffName || 'the debuff'} is still on you when ${event} hits, clear or avoid it first.`;
    }
    if (args.fallbackKey === 'castLock') {
      return `If you are casting ${args.castName || 'a spell'} when ${event} lands, move or cancel sooner.`;
    }
    if (args.timeSec !== undefined) {
      return `Watch ${event} at ~${formatCueTime(args.timeSec)} — have an answer ready before it.`;
    }
    return `Watch ${event} — have an answer ready before it.`;
  }
  if (args.timeSec !== undefined) {
    return `Watch ${event} at ~${formatCueTime(args.timeSec)} — have an answer ready before it.`;
  }
  return `Watch ${event} — have an answer ready before it.`;
}

export function formatRepeatCallout(
  abilityName: string,
  atSec: number,
): string {
  return `Same killing blow as the last pull: ${abilityName} at ~${formatCueTime(atSec)}.`;
}

export type PlanGapDetail = {
  eventName: string;
  reason:
    | 'assigned-earlier-spend'
    | 'priority-collision'
    | 'nsrt-cooldown-collision'
    | 'single-button-burst';
  abilityName?: string;
  otherEventName?: string;
};

export function formatPlanGapLine(detail: PlanGapDetail): string {
  switch (detail.reason) {
    case 'assigned-earlier-spend':
      return `Plan gap: the plan spends ${detail.abilityName ?? 'a defensive'} earlier, leaving ${detail.eventName} uncovered.`;
    case 'priority-collision':
      return `Plan gap: ${detail.eventName} and ${detail.otherEventName ?? 'the other priority'} collide for the same response.`;
    case 'nsrt-cooldown-collision':
      return `Plan gap: the NSRT plan needs ${detail.abilityName ?? 'that cooldown'} for ${detail.eventName} before it returns.`;
    case 'single-button-burst':
      return `Plan gap: one button cannot cover every hit of ${detail.eventName}.`;
  }
}

export function buttonNames(card: {
  defaultButton?: CueButton;
  backupButton?: CueButton;
}): string {
  return [card.defaultButton?.name, card.backupButton?.name]
    .filter(Boolean)
    .join(' / ');
}
