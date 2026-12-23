import type { KillingBlow, Timeline } from './types';

export type OwnKillingBlow = {
  abilityId: number;
  abilityName: string;
  timestamp: number;
};

export type RepeatContext = {
  /** Own killing blows from the newest earlier retained pull in scope. */
  ownKillingBlows: OwnKillingBlow[];
};

export function ownKillingBlows(timeline: Timeline): OwnKillingBlow[] {
  return timeline.deaths
    .filter((d) => d.isOwn && d.killingBlow)
    .map((d) => ({
      abilityId: d.killingBlow!.abilityId,
      abilityName: d.killingBlow!.abilityName,
      timestamp: d.ts,
    }));
}

export function killingBlowsMatch(a: KillingBlow, b: OwnKillingBlow): boolean {
  if (a.abilityId > 0 && b.abilityId > 0) {
    return a.abilityId === b.abilityId;
  }
  return (
    a.abilityName.trim().toLowerCase() === b.abilityName.trim().toLowerCase()
  );
}

export function isRepeatKillingBlow(
  killingBlow: KillingBlow | undefined,
  previous: RepeatContext | undefined,
): boolean {
  if (!killingBlow || !previous || previous.ownKillingBlows.length === 0) {
    return false;
  }
  return previous.ownKillingBlows.some((p) =>
    killingBlowsMatch(killingBlow, p),
  );
}
