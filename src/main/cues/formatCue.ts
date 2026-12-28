import type { CueCard, CueCardFinding, CueRecapLethal } from './types';

export function formatCueTime(atSec: number): string {
  const total = Math.max(0, Math.round(atSec));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Format a short duration with one decimal only when needed. */
export function formatShortSeconds(seconds: number): string {
  const rounded = Math.round(Math.max(0, seconds) * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}s` : `${rounded.toFixed(1)}s`;
}

/** Short values for tight card and timeline UI: 780000 -> 780k. */
export function formatCompactAmount(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${Math.round((abs / 1_000_000) * 10) / 10}m`;
  }
  if (abs >= 1_000) {
    return `${Math.round(abs / 1_000)}k`;
  }
  return String(Math.round(abs));
}

/** Short summary for the card header and rail; detailed evidence stays in the recap. */
export function compactLethalSummary(lethal: CueRecapLethal): string {
  if (!lethal.observed) {
    return `No lethal hit matched · death at ${formatCueTime(lethal.at)}`;
  }
  const parts = [lethal.abilityName];
  if (lethal.amount !== undefined) {
    parts.push(`-${formatCompactAmount(lethal.amount)}`);
  }
  return parts.join(' ');
}

/** Title shown at the top of a cue card. */
export function cueTitle(card: CueCard): string {
  const lethal = card.recap?.lethal;
  if (!lethal) {
    return card.primary;
  }
  if (lethal.observed) {
    const amount =
      lethal.amount !== undefined
        ? ` (-${formatCompactAmount(lethal.amount)})`
        : '';
    return `You were killed by ${lethal.abilityName}${amount}`;
  }
  return `You died at ${formatCueTime(lethal.at)}`;
}

export function findingLabel(finding: CueCardFinding): string {
  switch (finding) {
    case 'timingCue':
      return 'Timing cue';
    case 'recap':
      return 'Death recap';
    default:
      return 'Watch for';
  }
}

export function formatRepeatCallout(
  abilityName: string,
  atSec: number,
): string {
  return `Same killing blow as the last pull: ${abilityName} at ~${formatCueTime(atSec)}.`;
}
