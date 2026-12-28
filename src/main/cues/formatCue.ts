import type { CueCardFinding } from './types';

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
