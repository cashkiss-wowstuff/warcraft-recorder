import { formatCueTime, formatRepeatCallout, findingLabel } from './formatCue';
import { buildRecap, ownDeaths } from './recap';
import { isRepeatKillingBlow, ownKillingBlows } from './repeat';
import { selectTimingAction } from './timingCue';
import type {
  CueCard,
  CueCardFinding,
  KnownOwnDeath,
  PullRecord,
  SurvivalKit,
  Timeline,
} from './types';

export type EvaluatePullArgs = {
  timeline: Timeline;
  kit: SurvivalKit;
  /** Earlier retained pulls for the same scope, newest first (optional). */
  previousPulls?: PullRecord[];
};

/**
 * Build one compact recap card per own death. The recap always works from the
 * parsed timeline; a timing suggestion is attached only when retained local
 * evidence supports it. Saved encounter plans are never read or accepted.
 */
export function evaluatePull(args: EvaluatePullArgs): CueCard[] {
  const { timeline, kit } = args;
  const previousPulls = [...(args.previousPulls ?? [])].sort(
    (a, b) => b.identity.start - a.identity.start,
  );
  const previous = previousPulls[0];
  const previousKillingBlows = previous
    ? ownKillingBlows(previous.timeline)
    : [];

  const cards: CueCard[] = [];
  for (const death of ownDeaths(timeline)) {
    const kb = death.killingBlow;
    const deathKey = `${death.guid}-${death.ts}`;
    const recap = buildRecap(timeline, kit, death);
    const action = selectTimingAction({
      timeline,
      kitAbilities: kit.abilities,
      death,
      previousPulls,
    });
    if (action) {
      recap.nextAction = action;
    }
    const finding: CueCardFinding = action ? 'timingCue' : 'recap';
    const repeat =
      kb !== undefined &&
      isRepeatKillingBlow(kb, { ownKillingBlows: previousKillingBlows });
    const repeatCallout =
      repeat && kb ? formatRepeatCallout(kb.abilityName, kb.at) : undefined;
    const primary = action
      ? `${recap.lethal.text} Next pull: use ${action.abilityName} about ${action.shiftSec}s later.`
      : recap.lethal.text;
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
      killingBlowId: kb?.abilityId,
      killingBlowName: kb?.abilityName,
      recap,
      fallback: false,
      watch: false,
    });
  }
  return cards.sort(
    (a, b) => a.timestamp - b.timestamp || a.guid.localeCompare(b.guid),
  );
}

export function unavailableFallbackCards(known: KnownOwnDeath[]): CueCard[] {
  return [...known]
    .filter((death) => death.guid)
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
        primary: `Log unavailable — an own death was observed at ~${formatCueTime(
          seconds,
        )}. Review when the combat log is readable.`,
        finding: 'watch' as const,
        findingLabel: findingLabel('watch'),
        repeat: false,
        fallback: true,
        watch: true,
      };
    });
}
