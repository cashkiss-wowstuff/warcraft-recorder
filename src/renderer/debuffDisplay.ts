import type { DeathFacts, SpellInfo } from 'main/deaths/types';

export type DebuffDisplayState = 'active' | 'expired';

export type DebuffItem = {
  abilityId: number;
  abilityName: string;
  sourceName?: string;
  selfApplied?: boolean;
  appliedAt?: number;
  removedAt?: number;
};

export type DebuffTiming = {
  expired: boolean;
  appliedBefore?: number;
  endedBefore?: number;
  stateLabel: string;
  appliedLabel?: string;
};

export function debuffState(item: DebuffItem): DebuffDisplayState {
  return item.removedAt !== undefined ? 'expired' : 'active';
}

export function formatAgo(seconds: number): string {
  const s = Math.max(0, seconds);
  return s >= 10 ? `${Math.round(s)}s` : `${s.toFixed(1)}s`;
}

export function debuffTiming(
  item: DebuffItem,
  atTimestamp: number,
): DebuffTiming {
  const expired = debuffState(item) === 'expired';
  const appliedBefore =
    item.appliedAt !== undefined ? atTimestamp - item.appliedAt : undefined;
  const endedBefore = expired ? atTimestamp - item.removedAt! : undefined;
  return {
    expired,
    appliedBefore,
    endedBefore,
    stateLabel: expired
      ? `Ended ${formatAgo(endedBefore!)} before death`
      : 'Active at death',
    appliedLabel:
      appliedBefore !== undefined
        ? `Applied ${formatAgo(appliedBefore)} before death`
        : undefined,
  };
}

export function debuffAriaLabel(item: DebuffItem): string {
  return `${item.abilityName} debuff details`;
}

/**
 * Normalize a death's debuffs into display items, dropping spells known to
 * have no duration (e.g. permanent effects) while keeping unresolved spells.
 */
export function buildDeathDebuffs(
  death: DeathFacts,
  spellInfos: Record<string, SpellInfo>,
): DebuffItem[] {
  return death.debuffs
    .filter((aura) => spellInfos[String(aura.id)]?.hasDuration !== false)
    .map((aura) => ({
      abilityId: aura.id,
      abilityName: aura.name,
      sourceName: aura.sourceName,
      selfApplied: aura.selfApplied,
      appliedAt: aura.appliedAt,
      removedAt: aura.removedAt,
    }));
}
