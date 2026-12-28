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
    expect(formatCooldown(0)).toBe('0s');
    expect(formatCooldown(42.4)).toBe('42s');
    expect(formatCooldown(59.4)).toBe('59s');
    expect(formatCooldown(59.5)).toBe('1m');
    expect(formatCooldown(59.6)).toBe('1m');
    expect(formatCooldown(60)).toBe('1m');
    expect(formatCooldown(120)).toBe('2m');
    expect(formatCooldown(231)).toBe('3m 51s');
    expect(formatCooldown(3599)).toBe('59m 59s');
    expect(formatCooldown(3600)).toBe('60m');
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
      defensiveStateLabel(item({ state: 'active', certainty: 'observed' })),
    ).toBe('Active at death');
    expect(
      defensiveStateLabel(item({ state: 'active', certainty: 'unknown' })),
    ).toBe('Active at death');
    expect(defensiveStateLabel(item({ state: 'ready', cooldownSec: 0 }))).toBe(
      'Ready at death',
    );
    expect(defensiveStateLabel(item({ state: 'cooldown' }))).toBe(
      'On cooldown · 0s',
    );
    expect(
      defensiveStateLabel(item({ state: 'cooldown', certainty: 'observed' })),
    ).toBe('On cooldown · 0s');
    expect(
      defensiveAriaLabel(
        item({ abilityName: 'Ice Block', state: 'cooldown', remainingSec: 42 }),
      ),
    ).toBe('Ice Block: On cooldown · 42s');
    expect(
      defensiveAriaLabel(item({ abilityName: 'Shield Wall', state: 'active' })),
    ).toBe('Shield Wall: Active at death');
    expect(
      defensiveAriaLabel(
        item({ abilityName: 'Shield Wall', state: 'ready', cooldownSec: 120 }),
      ),
    ).toBe('Shield Wall: Ready at death · 2m cooldown');
    expect(
      defensiveAriaLabel(
        item({ abilityName: 'Shield Wall', state: 'unknown' }),
      ),
    ).toBe('Shield Wall: State unknown');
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

    const sorted = sortDefensives(input);
    const expectedOrder = [input[3], input[2], input[4], input[1], input[0]];
    expect(sorted.map((entry) => entry.extra)).toEqual([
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
    expect(sorted).toStrictEqual(expectedOrder);
    expect(sorted[0]).toBe(input[3]);
    expect(sorted[1]).toBe(input[2]);
    expect(sorted[2]).toBe(input[4]);
    expect(sorted[3]).toBe(input[1]);
    expect(sorted[4]).toBe(input[0]);

    expect(sortDefensives([])).toStrictEqual([]);
    const single = item({
      abilityId: 9,
      abilityName: 'Ice Block',
      state: 'unknown',
      certainty: 'observed',
      cooldownSec: 0,
      remainingSec: 0,
      sourceName: 'Self',
      selfApplied: true,
    });
    const singleInput = [single];
    const sortedSingle = sortDefensives(singleInput);
    expect(sortedSingle).toStrictEqual([single]);
    expect(sortedSingle).not.toBe(singleInput);
    expect(sortedSingle[0]).toBe(single);
  });

  it('normalizes options and auras into one ordered list, keeping first duplicates and preferring options', () => {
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
        {
          id: 5,
          name: 'Conflicting Option',
          cooldownSec: 75,
          state: 'cooldown',
          remainingSec: 12,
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
        {
          id: 5,
          name: 'Conflicting Aura',
          sourceName: 'Aura Source',
          selfApplied: false,
        },
      ],
    });
    const optionsSnapshot = death.defensiveOptions.map((option) => ({
      ...option,
    }));
    const aurasSnapshot = death.defensives.map((aura) => ({ ...aura }));

    expect(buildDeathDefensives(death)).toStrictEqual([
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
      {
        abilityId: 5,
        abilityName: 'Conflicting Option',
        state: 'cooldown',
        cooldownSec: 75,
        remainingSec: 12,
        sourceName: 'Aura Source',
        selfApplied: false,
      },
    ]);
    expect(death.defensiveOptions).toStrictEqual(optionsSnapshot);
    expect(death.defensives).toStrictEqual(aurasSnapshot);
  });

  it('keeps the first duplicate option and ignores later duplicates', () => {
    const death = makeDeath({
      defensiveOptions: [
        {
          id: 10,
          name: 'First Option',
          cooldownSec: 120,
          state: 'available',
        },
        {
          id: 11,
          name: 'Other Option',
          cooldownSec: 30,
          state: 'available',
        },
        {
          id: 10,
          name: 'Second Option',
          cooldownSec: 60,
          state: 'cooldown',
          remainingSec: 9,
        },
      ],
    });

    expect(buildDeathDefensives(death)).toStrictEqual([
      {
        abilityId: 10,
        abilityName: 'First Option',
        state: 'ready',
        cooldownSec: 120,
        remainingSec: undefined,
        sourceName: undefined,
        selfApplied: undefined,
      },
      {
        abilityId: 11,
        abilityName: 'Other Option',
        state: 'ready',
        cooldownSec: 30,
        remainingSec: undefined,
        sourceName: undefined,
        selfApplied: undefined,
      },
    ]);
  });

  it('keeps the first aura-only duplicate and its source', () => {
    const death = makeDeath({
      defensives: [
        {
          id: 7,
          name: 'Aura Duplicate',
          sourceName: 'First Buffer',
          selfApplied: false,
        },
        {
          id: 7,
          name: 'Second Aura Duplicate',
          sourceName: 'Second Buffer',
          selfApplied: true,
        },
      ],
    });

    expect(buildDeathDefensives(death)).toStrictEqual([
      {
        abilityId: 7,
        abilityName: 'Aura Duplicate',
        state: 'active',
        sourceName: 'First Buffer',
        selfApplied: false,
      },
    ]);
  });

  it('falls back when defensive options are missing and handles an empty death', () => {
    expect(buildDeathDefensives(makeDeath())).toStrictEqual([]);
    expect(
      buildDeathDefensives(
        makeDeath({
          defensiveOptions: undefined,
          defensives: [
            {
              id: 8,
              name: 'Aura Without Options',
              sourceName: 'Self',
              selfApplied: true,
            },
          ],
        }),
      ),
    ).toStrictEqual([
      {
        abilityId: 8,
        abilityName: 'Aura Without Options',
        state: 'active',
        sourceName: 'Self',
        selfApplied: true,
      },
    ]);
  });
});
