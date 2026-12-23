import {
  DEFAULT_CATALOG,
  buildCustomCatalog,
  createDefaultCatalog,
  makeCatalogAbility,
} from 'main/cues/kitCatalog';
import { buildSurvivalKit } from 'main/cues/survivalKit';
import {
  makeTimeline,
  manualCast,
  syntheticTimeline,
} from 'testFixtures/cueFixtures';
import { identity } from 'testFixtures/cueFixtures';

describe('validated survival kit', () => {
  it('builds a complete kit with spec defensives, Dwarf racial, healthstone, and healing potion', () => {
    const kit = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'dwarf',
    });
    expect(kit.complete).toBe(true);
    expect(kit.reason).toBeUndefined();
    expect(kit.race).toBe('Dwarf');
    expect(kit.abilities.every((a) => a.validated)).toBe(true);

    const stoneform = kit.abilities.find((a) => a.id === 20594);
    expect(stoneform).toMatchObject({
      name: 'Stoneform',
      cooldownSec: 120,
      durationSec: 8,
      source: 'racial',
      validated: true,
    });
    expect(kit.abilities.find((a) => a.id === 6262)).toMatchObject({
      name: 'Healthstone',
      source: 'healthstone',
    });
    expect(kit.abilities.find((a) => a.id === 301871)).toMatchObject({
      name: 'Healing Potion',
      source: 'healingPotion',
    });
    expect(
      kit.abilities.some((a) => a.source === 'spec' && a.id === 235450),
    ).toBe(true);
  });

  it('includes Dark Iron Dwarf Fireblood and fails closed for missing or unknown race', () => {
    const darkIron = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'Dark Iron Dwarf',
    });
    expect(darkIron.complete).toBe(true);
    expect(darkIron.abilities.find((a) => a.id === 265221)).toMatchObject({
      name: 'Fireblood',
      cooldownSec: 120,
      durationSec: 8,
      source: 'racial',
    });

    const missing = buildSurvivalKit({ timeline: syntheticTimeline() });
    expect(missing.complete).toBe(false);
    expect(missing.reason).toMatch(/race is not set/i);

    const unknown = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'Unknown Race',
    });
    expect(unknown.complete).toBe(false);
    expect(unknown.reason).toMatch(
      /race Unknown Race is not in the validated catalog/i,
    );
  });

  it('fails closed for unknown or unvalidated specs and omits unvalidated abilities', () => {
    const missingSpec = buildSurvivalKit({
      timeline: makeTimeline({
        identity: identity({ specId: undefined }),
        specId: undefined,
      }),
      race: 'Dwarf',
    });
    expect(missingSpec.complete).toBe(false);
    expect(missingSpec.reason).toMatch(/spec is unknown/i);

    const unknownSpec = buildSurvivalKit({
      timeline: makeTimeline({
        identity: identity({ specId: 999999 }),
        specId: 999999,
      }),
      race: 'Dwarf',
    });
    expect(unknownSpec.complete).toBe(false);
    expect(unknownSpec.reason).toMatch(
      /999999 is not in the validated catalog/i,
    );

    const specs = new Map(DEFAULT_CATALOG.specs);
    specs.set(62, {
      validated: false,
      abilities: [
        makeCatalogAbility(
          { id: 990001, name: 'Known Defensive', cooldownSec: 60 },
          'spec',
        ),
        makeCatalogAbility(
          {
            id: 990002,
            name: 'Unvalidated Defensive',
            cooldownSec: 60,
            validated: false,
          },
          'spec',
        ),
      ],
    });
    const unvalidated = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'Dwarf',
      catalog: buildCustomCatalog({ specs }),
    });
    expect(unvalidated.complete).toBe(false);
    expect(unvalidated.reason).toMatch(/spec 62 is not validated/i);
    expect(unvalidated.abilities.some((a) => a.id === 990001)).toBe(true);
    expect(unvalidated.abilities.some((a) => a.id === 990002)).toBe(false);
  });

  it('fails closed for unmapped or unvalidated trinkets and validates mapped trinkets', () => {
    const unmapped = buildSurvivalKit({
      timeline: makeTimeline({ equippedItemIds: [777777] }),
      race: 'Dwarf',
    });
    expect(unmapped.complete).toBe(false);
    expect(unmapped.reason).toContain('equipped trinket 777777');

    const trinketAbility = makeCatalogAbility(
      {
        id: 45439,
        name: 'Survival Trinket',
        cooldownSec: 120,
        source: 'trinket',
        sourceItemId: 777777,
      },
      'trinket',
    );
    const trinkets = new Map(DEFAULT_CATALOG.trinkets);
    trinkets.set(777777, trinketAbility);
    const mapped = buildSurvivalKit({
      timeline: makeTimeline({ equippedItemIds: [777777] }),
      race: 'Dwarf',
      catalog: buildCustomCatalog({ trinkets }),
    });
    expect(mapped.complete).toBe(true);
    expect(mapped.abilities.find((a) => a.id === 45439)).toMatchObject({
      name: 'Survival Trinket',
      source: 'trinket',
      sourceItemId: 777777,
    });

    trinkets.set(777777, { ...trinketAbility, validated: false });
    const invalid = buildSurvivalKit({
      timeline: makeTimeline({ equippedItemIds: [777777] }),
      race: 'Dwarf',
      catalog: buildCustomCatalog({ trinkets }),
    });
    expect(invalid.complete).toBe(false);
    expect(invalid.reason).toContain(
      'equipped trinket 777777 is not validated',
    );
    expect(invalid.abilities.some((a) => a.id === 45439)).toBe(false);
  });

  it('tracks visible survival consumables and unknown survival casts without guessing', () => {
    const unknownCast = buildSurvivalKit({
      timeline: makeTimeline({
        casts: [
          manualCast({
            abilityId: 12345,
            abilityName: 'Mystery Barrier',
            kind: 'success',
          }),
        ],
      }),
      race: 'Dwarf',
    });
    expect(unknownCast.complete).toBe(false);
    expect(unknownCast.reason).toContain(
      'personal survival cast Mystery Barrier (12345)',
    );
    expect(unknownCast.abilities.some((a) => a.id === 12345)).toBe(false);

    const ordinaryCast = buildSurvivalKit({
      timeline: makeTimeline({
        casts: [
          manualCast({
            abilityId: 116,
            abilityName: 'Frostbolt',
            kind: 'success',
          }),
        ],
      }),
      race: 'Dwarf',
    });
    expect(ordinaryCast.complete).toBe(true);

    const catalog = createDefaultCatalog();
    catalog.alwaysAbilities = [];
    catalog.consumableSpellIds = new Map([[5512, catalog.healthstone]]);
    const alias = buildSurvivalKit({
      timeline: makeTimeline({
        casts: [
          manualCast({
            abilityId: 5512,
            abilityName: 'Minor Healthstone',
            kind: 'success',
          }),
        ],
      }),
      race: 'Dwarf',
      catalog,
    });
    expect(alias.complete).toBe(true);
    expect(alias.abilities.find((a) => a.id === 6262)?.source).toBe(
      'healthstone',
    );
  });
});
