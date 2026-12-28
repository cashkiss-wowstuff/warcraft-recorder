import {
  DEFAULT_CATALOG,
  buildCustomCatalog,
  createDefaultCatalog,
  makeCatalogAbility,
} from 'main/cues/kitCatalog';
import { buildSurvivalKit } from 'main/cues/survivalKit';
import {
  identity,
  makeTimeline,
  manualCast,
  syntheticTimeline,
} from 'testFixtures/cueFixtures';
const findAbility = (kit: ReturnType<typeof buildSurvivalKit>, id: number) =>
  kit.abilities.find((ability) => ability.id === id);

const makeTrinket = (validated = true) =>
  makeCatalogAbility(
    {
      id: 45439,
      name: 'Survival Trinket',
      cooldownSec: 120,
      source: 'trinket',
      sourceItemId: 777777,
      validated,
    },
    'trinket',
  );

describe('validated survival kit', () => {
  it('builds a complete kit with spec defensives, Dwarf racial, healthstone, and healing potion', () => {
    const kit = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'dwarf',
    });
    expect(kit).toMatchObject({ complete: true, race: 'Dwarf', specId: 62 });
    expect(kit.reason).toBeUndefined();
    expect(kit.abilities.every((ability) => ability.validated)).toBe(true);
    expect(findAbility(kit, 20594)).toMatchObject({
      name: 'Stoneform',
      cooldownSec: 120,
      durationSec: 8,
      source: 'racial',
      validated: true,
    });
    expect(findAbility(kit, 6262)).toMatchObject({
      name: 'Healthstone',
      source: 'healthstone',
    });
    expect(findAbility(kit, 301871)).toMatchObject({
      name: 'Healing Potion',
      source: 'healingPotion',
    });
    expect(
      kit.abilities.some(
        (ability) => ability.source === 'spec' && ability.id === 235450,
      ),
    ).toBe(true);
  });

  it('includes Dark Iron Dwarf Fireblood', () => {
    const kit = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'Dark Iron Dwarf',
    });
    expect(kit.complete).toBe(true);
    expect(findAbility(kit, 265221)).toMatchObject({
      name: 'Fireblood',
      cooldownSec: 120,
      durationSec: 8,
      source: 'racial',
    });
  });

  it.each([
    ['missing race', undefined, 'character race is not set'],
    [
      'unknown race',
      'Unknown Race',
      'race Unknown Race is not in the validated catalog',
    ],
  ])('fails closed for %s', (_name, race, reason) => {
    const kit = buildSurvivalKit({ timeline: syntheticTimeline(), race });
    expect(kit.complete).toBe(false);
    expect(kit.reason).toBe(reason);
  });

  it.each([
    ['missing spec', undefined, 'spec is unknown'],
    ['unknown spec', 999999, 'spec 999999 is not in the validated catalog'],
  ])('fails closed for %s', (_name, specId, reason) => {
    const kit = buildSurvivalKit({
      timeline: makeTimeline({
        identity: identity({ specId }),
        specId,
      }),
      race: 'Dwarf',
    });
    expect(kit.complete).toBe(false);
    expect(kit.reason).toBe(reason);
  });

  it('fails closed for an unvalidated spec and omits unvalidated abilities', () => {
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
    const kit = buildSurvivalKit({
      timeline: syntheticTimeline(),
      race: 'Dwarf',
      catalog: buildCustomCatalog({ specs }),
    });
    expect(kit.complete).toBe(false);
    expect(kit.reason).toBe('spec 62 is not validated');
    expect(kit.abilities.some((ability) => ability.id === 990001)).toBe(true);
    expect(kit.abilities.some((ability) => ability.id === 990002)).toBe(false);
  });

  it.each([
    [
      'unmapped',
      buildCustomCatalog({}),
      'equipped trinket 777777 is not in the validated catalog',
    ],
    [
      'unvalidated',
      buildCustomCatalog({
        trinkets: new Map([[777777, makeTrinket(false)]]),
      }),
      'equipped trinket 777777 is not validated',
    ],
  ])('fails closed for an %s trinket', (_name, catalog, reason) => {
    const kit = buildSurvivalKit({
      timeline: makeTimeline({ equippedItemIds: [777777] }),
      race: 'Dwarf',
      catalog,
    });
    expect(kit.complete).toBe(false);
    expect(kit.reason).toBe(reason);
    expect(kit.abilities.some((ability) => ability.id === 45439)).toBe(false);
  });

  it('includes a mapped validated trinket', () => {
    const kit = buildSurvivalKit({
      timeline: makeTimeline({ equippedItemIds: [777777] }),
      race: 'Dwarf',
      catalog: buildCustomCatalog({
        trinkets: new Map([[777777, makeTrinket()]]),
      }),
    });
    expect(kit.complete).toBe(true);
    expect(findAbility(kit, 45439)).toMatchObject({
      name: 'Survival Trinket',
      source: 'trinket',
      sourceItemId: 777777,
    });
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
    expect(unknownCast.reason).toBe(
      'personal survival cast Mystery Barrier (12345) is not in the validated catalog',
    );
    expect(unknownCast.abilities.some((ability) => ability.id === 12345)).toBe(
      false,
    );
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
    expect(findAbility(alias, 6262)?.source).toBe('healthstone');
  });
});
