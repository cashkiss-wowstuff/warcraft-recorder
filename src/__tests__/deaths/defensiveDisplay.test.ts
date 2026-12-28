import type { DeathFacts } from 'main/deaths/types';
import {
  buildDeathDefensives,
  defensiveAriaLabel,
  defensiveStateLabel,
  formatCooldown,
  sortDefensives,
  type DefensiveItem,
} from 'renderer/defensiveDisplay';

const item = (overrides: Partial<DefensiveItem> = {}): DefensiveItem => ({
  abilityId: 1,
  abilityName: 'Shield Wall',
  state: 'ready',
  ...overrides,
});

const makeDeath = (overrides: Partial<DeathFacts> = {}): DeathFacts => ({
  name: 'Norm',
  guid: 'Player-1-Own',
  timestamp: 10,
  isOwn: true,
  defensives: [],
  defensiveOptions: [],
  debuffs: [],
  nearbyDeaths: [],
  castsLast15s: [],
  ...overrides,
});

describe('defensiveDisplay', () => {
  it('formats cooldowns across rounding and minute boundaries', () => {
    expect(formatCooldown(undefined)).toBe('0s');
    expect(formatCooldown(-4)).toBe('0s');
    expect(formatCooldown(42.4)).toBe('42s');
    expect(formatCooldown(59.6)).toBe('1m');
    expect(formatCooldown(60)).toBe('1m');
    expect(formatCooldown(120)).toBe('2m');
    expect(formatCooldown(231)).toBe('3m 51s');
  });

  it('builds state labels and accessible labels for both surfaces', () => {
    expect(defensiveStateLabel(item({ state: 'active' }))).toBe(
      'Active at death',
    );
    expect(
      defensiveStateLabel(item({ state: 'active', certainty: 'estimated' })),
    ).toBe('Active at death · est.');
    expect(defensiveStateLabel(item({ state: 'ready' }))).toBe(
      'Ready at death',
    );
    expect(
      defensiveStateLabel(item({ state: 'ready', cooldownSec: 120 })),
    ).toBe('Ready at death · 2m cooldown');
    expect(
      defensiveStateLabel(
        item({
          state: 'ready',
          cooldownSec: 45,
          certainty: 'estimated',
        }),
      ),
    ).toBe('Ready at death · 45s cooldown · est.');
    expect(
      defensiveStateLabel(item({ state: 'cooldown', remainingSec: 42 })),
    ).toBe('On cooldown · 42s');
    expect(
      defensiveStateLabel(
        item({
          state: 'cooldown',
          remainingSec: 231,
          certainty: 'estimated',
        }),
      ),
    ).toBe('On cooldown · 3m 51s · est.');
    expect(defensiveStateLabel(item({ state: 'unknown' }))).toBe(
      'State unknown',
    );
    expect(
      defensiveAriaLabel(
        item({ abilityName: 'Ice Block', state: 'cooldown', remainingSec: 42 }),
      ),
    ).toBe('Ice Block: On cooldown · 42s');
  });

  it('sorts by state while keeping unrelated fields and input stability', () => {
    const input = [
      { ...item({ abilityId: 3, state: 'unknown' }), extra: 'unknown' },
      { ...item({ abilityId: 2, state: 'cooldown' }), extra: 'cooldown' },
      { ...item({ abilityId: 4, state: 'ready' }), extra: 'ready-1' },
      { ...item({ abilityId: 1, state: 'active' }), extra: 'active' },
      {
        ...item({ abilityId: 5, state: 'ready', certainty: 'estimated' }),
        extra: 'ready-2',
      },
    ];

    expect(sortDefensives(input).map((entry) => entry.extra)).toEqual([
      'active',
      'ready-1',
      'ready-2',
      'cooldown',
      'unknown',
    ]);
    expect(input.map((entry) => entry.extra)).toEqual([
      'unknown',
      'cooldown',
      'ready-1',
      'active',
      'ready-2',
    ]);
  });

  it('normalizes death options and active auras into one ordered list', () => {
    const death = makeDeath({
      defensiveOptions: [
        {
          id: 3,
          name: 'Blur',
          cooldownSec: 60,
          state: 'cooldown',
          remainingSec: 42,
        },
        {
          id: 1,
          name: 'Shield Wall',
          cooldownSec: 120,
          state: 'available',
        },
        {
          id: 1,
          name: 'Duplicate Shield Wall',
          cooldownSec: 120,
          state: 'available',
        },
        {
          id: 2,
          name: 'Fortification',
          cooldownSec: 90,
          state: 'active',
        },
      ],
      defensives: [
        {
          id: 2,
          name: 'Fortification',
          sourceName: 'Orcish Ally',
          selfApplied: false,
        },
        {
          id: 2,
          name: 'Duplicate Fortification',
          sourceName: 'Second Source',
          selfApplied: false,
        },
        {
          id: 4,
          name: 'Aura Only',
          sourceName: 'Self',
          selfApplied: true,
        },
      ],
    });

    expect(buildDeathDefensives(death)).toEqual([
      {
        abilityId: 2,
        abilityName: 'Fortification',
        state: 'active',
        cooldownSec: 90,
        remainingSec: undefined,
        sourceName: 'Orcish Ally',
        selfApplied: false,
      },
      {
        abilityId: 4,
        abilityName: 'Aura Only',
        state: 'active',
        sourceName: 'Self',
        selfApplied: true,
      },
      {
        abilityId: 1,
        abilityName: 'Shield Wall',
        state: 'ready',
        cooldownSec: 120,
        remainingSec: undefined,
        sourceName: undefined,
        selfApplied: undefined,
      },
      {
        abilityId: 3,
        abilityName: 'Blur',
        state: 'cooldown',
        cooldownSec: 60,
        remainingSec: 42,
        sourceName: undefined,
        selfApplied: undefined,
      },
    ]);
  });
});
