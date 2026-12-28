import type { DeathFacts } from 'main/deaths/types';

export type DefensiveDisplayState = 'active' | 'ready' | 'cooldown' | 'unknown';

export type DefensiveCertainty = 'observed' | 'estimated' | 'unknown';

export type DefensiveItem = {
  abilityId: number;
  abilityName: string;
  state: DefensiveDisplayState;
  certainty?: DefensiveCertainty;
  cooldownSec?: number;
  remainingSec?: number;
  sourceName?: string;
  selfApplied?: boolean;
};

export const DEFENSIVE_STATE_ORDER: Record<DefensiveDisplayState, number> = {
  active: 0,
  ready: 1,
  cooldown: 2,
  unknown: 3,
};

export function formatCooldown(seconds: number | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  if (s < 60) {
    return `${s}s`;
  }
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}m` : `${m}m ${r}s`;
}

export function defensiveStateLabel(item: DefensiveItem): string {
  const estimated = item.certainty === 'estimated' ? ' · est.' : '';
  switch (item.state) {
    case 'active':
      return `Active at death${estimated}`;
    case 'ready':
      return `Ready at death${
        item.cooldownSec
          ? ` · ${formatCooldown(item.cooldownSec)} cooldown`
          : ''
      }${estimated}`;
    case 'cooldown':
      return `On cooldown · ${formatCooldown(item.remainingSec)}${estimated}`;
    default:
      return 'State unknown';
  }
}

export function defensiveAriaLabel(item: DefensiveItem): string {
  return `${item.abilityName}: ${defensiveStateLabel(item)}`;
}

export function sortDefensives<T extends DefensiveItem>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) => DEFENSIVE_STATE_ORDER[a.state] - DEFENSIVE_STATE_ORDER[b.state],
  );
}

/**
 * Normalize a death's defensive options and active auras into one ordered,
 * deduplicated display list. Options take precedence over active auras.
 */
export function buildDeathDefensives(death: DeathFacts): DefensiveItem[] {
  const activeById = new Map<number, DeathFacts['defensives'][number]>();
  for (const aura of death.defensives) {
    if (!activeById.has(aura.id)) {
      activeById.set(aura.id, aura);
    }
  }

  const seen = new Set<number>();
  const items: DefensiveItem[] = [];
  for (const option of death.defensiveOptions ?? []) {
    if (seen.has(option.id)) {
      continue;
    }
    seen.add(option.id);
    const aura = activeById.get(option.id);
    items.push({
      abilityId: option.id,
      abilityName: option.name,
      state: option.state === 'available' ? 'ready' : option.state,
      cooldownSec: option.cooldownSec,
      remainingSec: option.remainingSec,
      sourceName: aura?.sourceName,
      selfApplied: aura?.selfApplied,
    });
  }

  for (const aura of death.defensives) {
    if (seen.has(aura.id)) {
      continue;
    }
    seen.add(aura.id);
    items.push({
      abilityId: aura.id,
      abilityName: aura.name,
      state: 'active',
      sourceName: aura.sourceName,
      selfApplied: aura.selfApplied,
    });
  }

  return sortDefensives(items);
}
