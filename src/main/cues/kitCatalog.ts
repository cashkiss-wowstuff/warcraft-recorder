/**
 * Versioned, validated survival-kit catalog. This is hand-maintained game
 * data: an unvalidated spec, unknown race, or unmapped survival item leaves
 * the kit incomplete so the evaluator falls back instead of guessing.
 */

import { defensiveAbilitiesForSpec } from '../deaths/defensives';
import type {
  RaceDefinition,
  SurvivalAbility,
  SurvivalAbilityKind,
  SurvivalSource,
} from './types';

export type KitCatalog = {
  version: number;
  specs: Map<number, { validated: boolean; abilities: SurvivalAbility[] }>;
  races: Map<string, RaceDefinition>;
  trinkets: Map<number, SurvivalAbility>;
  alwaysAbilities: SurvivalAbility[];
  healthstone: SurvivalAbility;
  healingPotion: SurvivalAbility;
  consumableSpellIds: Map<number, SurvivalAbility>;
  consumableNamePattern: RegExp;
};

export const KNOWN_SPEC_IDS = [
  250, 251, 252, 577, 581, 1480, 102, 103, 104, 105, 1467, 1468, 1473, 253, 254,
  255, 62, 63, 64, 268, 269, 270, 65, 66, 70, 256, 257, 258, 259, 260, 261, 262,
  263, 264, 265, 266, 267, 71, 72, 73,
];

/** Group/utility cooldowns that are not a personal survival button. */
const EXTERNAL_IDS = new Set<number>([
  196718, 33206, 47788, 98008, 102342, 15286, 6262,
]);

const HEAL_IDS = new Set<number>([
  108238, 109304, 185311, 22842, 202168, 633, 19236, 6789,
]);
const IMMUNITY_IDS = new Set<number>([642, 31224, 45438]);
const ABSORB_IDS = new Set<number>([48707, 235450, 235313, 11426, 108416]);

const DURATION_BY_ID: Record<number, number> = {
  48707: 5,
  48792: 8,
  194679: 3,
  198589: 10,
  22812: 12,
  363916: 12,
  264735: 6,
  186265: 8,
  45438: 8,
  342245: 10,
  55342: 10,
  115203: 15,
  122278: 10,
  122783: 6,
  498: 8,
  642: 8,
  633: 0,
  5277: 10,
  31224: 5,
  1966: 5,
  185311: 0,
  108271: 8,
  104773: 8,
  108416: 20,
  6789: 0,
  6262: 0,
  118038: 8,
  23920: 5,
  202168: 0,
  55233: 10,
  49028: 8,
  204021: 10,
  1241937: 6,
  22842: 0,
  61336: 6,
  235450: 60,
  235313: 60,
  11426: 60,
  122470: 10,
  31850: 8,
  86659: 8,
  205191: 10,
  47585: 6,
  184364: 8,
  12975: 15,
};

function abilityFromDefensive(
  raw: { id: number; name: string; cooldownSec: number; charges?: number },
  source: SurvivalSource,
): SurvivalAbility {
  const kind: SurvivalAbilityKind = IMMUNITY_IDS.has(raw.id)
    ? 'immunity'
    : ABSORB_IDS.has(raw.id)
      ? 'absorb'
      : HEAL_IDS.has(raw.id)
        ? 'selfHeal'
        : 'defensive';
  return {
    id: raw.id,
    name: raw.name,
    cooldownSec: raw.cooldownSec,
    charges: raw.charges,
    durationSec: DURATION_BY_ID[raw.id] ?? (kind === 'selfHeal' ? 0 : 8),
    kind,
    source,
    validated: true,
    coverCapable: true,
  };
}

export function validateAbility(
  ability: Partial<SurvivalAbility> | undefined,
): ability is SurvivalAbility {
  if (!ability) {
    return false;
  }
  return (
    typeof ability.id === 'number' &&
    ability.id > 0 &&
    typeof ability.name === 'string' &&
    ability.name.length > 0 &&
    typeof ability.cooldownSec === 'number' &&
    ability.cooldownSec > 0 &&
    typeof ability.durationSec === 'number' &&
    ability.durationSec >= 0 &&
    ability.validated === true &&
    (ability.charges === undefined ||
      (typeof ability.charges === 'number' && ability.charges > 0))
  );
}

function buildSpecs(): Map<
  number,
  { validated: boolean; abilities: SurvivalAbility[] }
> {
  const specs = new Map<
    number,
    { validated: boolean; abilities: SurvivalAbility[] }
  >();
  for (const specId of KNOWN_SPEC_IDS) {
    const raw = defensiveAbilitiesForSpec(specId).filter(
      (a) => !EXTERNAL_IDS.has(a.id),
    );
    const abilities = raw.map((a) => abilityFromDefensive(a, 'spec'));
    const validated = abilities.length > 0 && abilities.every(validateAbility);
    specs.set(specId, { validated, abilities });
  }
  return specs;
}

const RACE_NAMES = [
  'Human',
  'Dwarf',
  'Night Elf',
  'Gnome',
  'Draenei',
  'Worgen',
  'Pandaren',
  'Void Elf',
  'Lightforged Draenei',
  'Dark Iron Dwarf',
  'Kul Tiran',
  'Mechagnome',
  'Orc',
  'Undead',
  'Tauren',
  'Troll',
  'Blood Elf',
  'Goblin',
  'Highmountain Tauren',
  'Nightborne',
  "Mag'har Orc",
  'Zandalari Troll',
  'Vulpera',
  'Dracthyr',
  'Earthen',
  'Harronir',
];

const RACIAL_ABILITIES: Record<string, SurvivalAbility[]> = {
  Dwarf: [
    {
      id: 20594,
      name: 'Stoneform',
      cooldownSec: 120,
      durationSec: 8,
      kind: 'defensive',
      source: 'racial',
      validated: true,
      coverCapable: true,
    },
  ],
  'Dark Iron Dwarf': [
    {
      id: 265221,
      name: 'Fireblood',
      cooldownSec: 120,
      durationSec: 8,
      kind: 'defensive',
      source: 'racial',
      validated: true,
      coverCapable: true,
    },
  ],
};

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .replace(/[’']/g, '');
}

function buildRaces(): Map<string, RaceDefinition> {
  const races = new Map<string, RaceDefinition>();
  for (const name of RACE_NAMES) {
    races.set(normalizeKey(name), {
      name,
      abilities: (RACIAL_ABILITIES[name] ?? []).filter(validateAbility),
    });
  }
  return races;
}

const HEALTHSTONE: SurvivalAbility = {
  id: 6262,
  name: 'Healthstone',
  cooldownSec: 60,
  durationSec: 0,
  kind: 'selfHeal',
  source: 'healthstone',
  validated: true,
  coverCapable: true,
};

const HEALING_POTION: SurvivalAbility = {
  id: 301871,
  name: 'Healing Potion',
  cooldownSec: 60,
  durationSec: 0,
  kind: 'selfHeal',
  source: 'healingPotion',
  validated: true,
  coverCapable: true,
};

/** Known trinket item IDs. Extend with validated survival trinkets as added. */
const TRINKET_ITEM_IDS: Record<
  number,
  {
    id: number;
    name: string;
    cooldownSec: number;
    durationSec: number;
    kind: SurvivalAbilityKind;
  }
> = {};

function buildTrinkets(): Map<number, SurvivalAbility> {
  const map = new Map<number, SurvivalAbility>();
  for (const [itemId, data] of Object.entries(TRINKET_ITEM_IDS)) {
    map.set(Number(itemId), {
      id: data.id,
      name: data.name,
      cooldownSec: data.cooldownSec,
      durationSec: data.durationSec,
      kind: data.kind,
      source: 'trinket',
      validated: true,
      coverCapable: true,
      sourceItemId: Number(itemId),
    });
  }
  return map;
}

export function createDefaultCatalog(): KitCatalog {
  const consumables = new Map<number, SurvivalAbility>();
  consumables.set(HEALTHSTONE.id, HEALTHSTONE);
  consumables.set(HEALING_POTION.id, HEALING_POTION);
  // Common aliases for healthstone/healing potion spell IDs observed in logs.
  for (const id of [5512, 301871, 6262, 431416]) {
    if (!consumables.has(id)) {
      consumables.set(
        id,
        id === 6262 || id === 5512 ? HEALTHSTONE : HEALING_POTION,
      );
    }
  }
  return {
    version: 1,
    specs: buildSpecs(),
    races: buildRaces(),
    trinkets: buildTrinkets(),
    alwaysAbilities: [HEALTHSTONE, HEALING_POTION],
    healthstone: HEALTHSTONE,
    healingPotion: HEALING_POTION,
    consumableSpellIds: consumables,
    consumableNamePattern: /healthstone|health stone|healing potion/i,
  };
}

export const DEFAULT_CATALOG: KitCatalog = createDefaultCatalog();

export function normalizeRaceName(race: string): string {
  return normalizeKey(race);
}

export function getCatalogRace(
  catalog: KitCatalog,
  race: string | undefined,
): RaceDefinition | undefined {
  if (!race) {
    return undefined;
  }
  return catalog.races.get(normalizeRaceName(race));
}

export function resolveTrinket(
  catalog: KitCatalog,
  itemId: number,
): SurvivalAbility | undefined {
  return catalog.trinkets.get(itemId);
}

export function buildCustomCatalog(overrides: Partial<KitCatalog>): KitCatalog {
  return {
    ...DEFAULT_CATALOG,
    ...overrides,
    specs: overrides.specs ?? DEFAULT_CATALOG.specs,
    races: overrides.races ?? DEFAULT_CATALOG.races,
    trinkets: overrides.trinkets ?? DEFAULT_CATALOG.trinkets,
    consumableSpellIds:
      overrides.consumableSpellIds ?? DEFAULT_CATALOG.consumableSpellIds,
  };
}

export function makeCatalogAbility(
  ability: Partial<SurvivalAbility> & {
    id: number;
    name: string;
    cooldownSec: number;
  },
  source: SurvivalSource = 'spec',
): SurvivalAbility {
  return {
    durationSec: 8,
    kind: 'defensive',
    source,
    validated: true,
    coverCapable: true,
    ...ability,
  };
}
