/**
 * Defensive cooldown tables used to annotate player deaths.
 *
 * Values are the base (talent-agnostic) cooldowns for active self-defensives
 * in the current Midnight season. They are a best-effort reference so the
 * panel can say which defensive abilities were ready at the moment of death
 * versus still recharging; unknown specs simply produce no availability data.
 */

export type DefensiveClass =
  | 'DEATHKNIGHT'
  | 'DEMONHUNTER'
  | 'DRUID'
  | 'EVOKER'
  | 'HUNTER'
  | 'MAGE'
  | 'MONK'
  | 'PALADIN'
  | 'PRIEST'
  | 'ROGUE'
  | 'SHAMAN'
  | 'WARLOCK'
  | 'WARRIOR';

export type DefensiveAbility = {
  id: number;
  name: string;
  /** Base cooldown in seconds. */
  cooldownSec: number;
  /** Number of charges (default 1). */
  charges?: number;
};

/** Retail specialization ID -> class. Mirrors main/constants.ts. */
const SPEC_CLASS: Record<number, DefensiveClass> = {
  250: 'DEATHKNIGHT',
  251: 'DEATHKNIGHT',
  252: 'DEATHKNIGHT',
  577: 'DEMONHUNTER',
  581: 'DEMONHUNTER',
  1480: 'DEMONHUNTER',
  102: 'DRUID',
  103: 'DRUID',
  104: 'DRUID',
  105: 'DRUID',
  1467: 'EVOKER',
  1468: 'EVOKER',
  1473: 'EVOKER',
  253: 'HUNTER',
  254: 'HUNTER',
  255: 'HUNTER',
  62: 'MAGE',
  63: 'MAGE',
  64: 'MAGE',
  268: 'MONK',
  269: 'MONK',
  270: 'MONK',
  65: 'PALADIN',
  66: 'PALADIN',
  70: 'PALADIN',
  256: 'PRIEST',
  257: 'PRIEST',
  258: 'PRIEST',
  259: 'ROGUE',
  260: 'ROGUE',
  261: 'ROGUE',
  262: 'SHAMAN',
  263: 'SHAMAN',
  264: 'SHAMAN',
  265: 'WARLOCK',
  266: 'WARLOCK',
  267: 'WARLOCK',
  71: 'WARRIOR',
  72: 'WARRIOR',
  73: 'WARRIOR',
};

/** Self-use defensive cooldowns available to every spec of the class. */
const CLASS_DEFENSIVES: Record<DefensiveClass, DefensiveAbility[]> = {
  DEATHKNIGHT: [
    { id: 48707, name: 'Anti-Magic Shell', cooldownSec: 60 },
    { id: 48792, name: 'Icebound Fortitude', cooldownSec: 120 },
    { id: 194679, name: 'Rune Tap', cooldownSec: 25, charges: 2 },
  ],
  DEMONHUNTER: [
    { id: 198589, name: 'Blur', cooldownSec: 60 },
    { id: 196718, name: 'Darkness', cooldownSec: 300 },
  ],
  DRUID: [
    { id: 22812, name: 'Barkskin', cooldownSec: 60 },
    { id: 108238, name: 'Renewal', cooldownSec: 90 },
  ],
  EVOKER: [{ id: 363916, name: 'Obsidian Scales', cooldownSec: 90 }],
  HUNTER: [
    {
      id: 264735,
      name: 'Survival of the Fittest',
      cooldownSec: 90,
      charges: 2,
    },
    { id: 186265, name: 'Aspect of the Turtle', cooldownSec: 180 },
    { id: 109304, name: 'Exhilaration', cooldownSec: 120 },
  ],
  MAGE: [
    { id: 45438, name: 'Ice Block', cooldownSec: 240 },
    { id: 342245, name: 'Alter Time', cooldownSec: 60 },
    { id: 55342, name: 'Mirror Image', cooldownSec: 120 },
  ],
  MONK: [
    { id: 115203, name: 'Fortifying Brew', cooldownSec: 360 },
    { id: 122278, name: 'Dampen Harm', cooldownSec: 120 },
    { id: 122783, name: 'Diffuse Magic', cooldownSec: 90 },
  ],
  PALADIN: [
    { id: 498, name: 'Divine Protection', cooldownSec: 60 },
    { id: 642, name: 'Divine Shield', cooldownSec: 300 },
    { id: 633, name: 'Lay on Hands', cooldownSec: 600 },
  ],
  PRIEST: [{ id: 19236, name: 'Desperate Prayer', cooldownSec: 90 }],
  ROGUE: [
    { id: 5277, name: 'Evasion', cooldownSec: 120 },
    { id: 31224, name: 'Cloak of Shadows', cooldownSec: 120 },
    { id: 1966, name: 'Feint', cooldownSec: 15 },
    { id: 185311, name: 'Crimson Vial', cooldownSec: 30 },
  ],
  SHAMAN: [{ id: 108271, name: 'Astral Shift', cooldownSec: 120 }],
  WARLOCK: [
    { id: 104773, name: 'Unending Resolve', cooldownSec: 180 },
    { id: 108416, name: 'Dark Pact', cooldownSec: 60 },
    { id: 6789, name: 'Mortal Coil', cooldownSec: 45 },
    { id: 6262, name: 'Healthstone', cooldownSec: 60 },
  ],
  WARRIOR: [
    { id: 118038, name: 'Die by the Sword', cooldownSec: 120 },
    { id: 23920, name: 'Spell Reflection', cooldownSec: 25 },
    { id: 202168, name: 'Impending Victory', cooldownSec: 25 },
  ],
};

/**
 * Extra or overriding abilities for a specific specialization. An entry with
 * the same spell ID as a class ability replaces it (e.g. extra charges).
 */
const SPEC_DEFENSIVES: Record<number, DefensiveAbility[]> = {
  // Death Knight
  250: [
    { id: 55233, name: 'Vampiric Blood', cooldownSec: 90 },
    { id: 49028, name: 'Dancing Rune Weapon', cooldownSec: 120 },
  ],
  // Demon Hunter
  577: [{ id: 198589, name: 'Blur', cooldownSec: 60, charges: 2 }],
  581: [{ id: 204021, name: 'Fiery Brand', cooldownSec: 60 }],
  1480: [{ id: 1241937, name: 'Soul Immolation', cooldownSec: 60 }],
  // Druid
  102: [{ id: 22842, name: 'Frenzied Regeneration', cooldownSec: 36 }],
  103: [
    { id: 61336, name: 'Survival Instincts', cooldownSec: 180 },
    { id: 22842, name: 'Frenzied Regeneration', cooldownSec: 36 },
  ],
  104: [
    { id: 61336, name: 'Survival Instincts', cooldownSec: 180 },
    { id: 22842, name: 'Frenzied Regeneration', cooldownSec: 36 },
  ],
  105: [{ id: 102342, name: 'Ironbark', cooldownSec: 90 }],
  // Evoker
  1468: [{ id: 363916, name: 'Obsidian Scales', cooldownSec: 90, charges: 2 }],
  // Mage
  62: [{ id: 235450, name: 'Prismatic Barrier', cooldownSec: 30 }],
  63: [{ id: 235313, name: 'Blazing Barrier', cooldownSec: 30, charges: 2 }],
  64: [{ id: 11426, name: 'Ice Barrier', cooldownSec: 25 }],
  // Monk
  269: [{ id: 122470, name: 'Touch of Karma', cooldownSec: 90 }],
  // Paladin
  66: [
    { id: 31850, name: 'Ardent Defender', cooldownSec: 90 },
    { id: 86659, name: 'Guardian of Ancient Kings', cooldownSec: 180 },
  ],
  70: [{ id: 205191, name: 'Eye for an Eye', cooldownSec: 60 }],
  // Priest
  256: [{ id: 33206, name: 'Pain Suppression', cooldownSec: 180 }],
  257: [{ id: 47788, name: 'Guardian Spirit', cooldownSec: 180 }],
  258: [
    { id: 47585, name: 'Dispersion', cooldownSec: 120 },
    { id: 15286, name: 'Vampiric Embrace', cooldownSec: 120 },
  ],
  // Shaman
  264: [{ id: 98008, name: 'Spirit Link Totem', cooldownSec: 180 }],
  // Warrior
  72: [{ id: 184364, name: 'Enraged Regeneration', cooldownSec: 120 }],
  73: [
    { id: 12975, name: 'Last Stand', cooldownSec: 180 },
    { id: 871, name: 'Shield Wall', cooldownSec: 180 },
  ],
};
/** Every known defensive spell ID, used to spot defensive auras and casts. */
export const DEFENSIVE_SPELL_IDS: ReadonlySet<number> = new Set<number>([
  ...Object.values(CLASS_DEFENSIVES).flatMap((list) => list.map((a) => a.id)),
  ...Object.values(SPEC_DEFENSIVES).flatMap((list) => list.map((a) => a.id)),
]);

export function isDefensiveSpell(spellId: number): boolean {
  return DEFENSIVE_SPELL_IDS.has(spellId);
}

/**
 * Defensive abilities for a specialization: class kit plus spec additions,
 * with spec entries overriding a class entry of the same spell ID.
 */
export function defensiveAbilitiesForSpec(
  specId: number | undefined,
): DefensiveAbility[] {
  if (specId === undefined) {
    return [];
  }
  const cls = SPEC_CLASS[specId];
  if (!cls) {
    return [];
  }
  const byId = new Map<number, DefensiveAbility>();
  for (const ability of CLASS_DEFENSIVES[cls]) {
    byId.set(ability.id, ability);
  }
  for (const ability of SPEC_DEFENSIVES[specId] ?? []) {
    byId.set(ability.id, ability);
  }
  return [...byId.values()];
}

export type DefensiveState = 'active' | 'available' | 'cooldown';

export type DefensiveOption = {
  id: number;
  name: string;
  cooldownSec: number;
  state: DefensiveState;
  /** Whole seconds until a charge returns; only when state is 'cooldown'. */
  remainingSec?: number;
};

/**
 * Work out the state of each defensive ability at `atMs`, given the auras
 * active on the player and every defensive cast timestamp seen in the pull.
 */
export function defensiveOptionsAt(
  abilities: DefensiveAbility[],
  activeAuraIds: ReadonlySet<number>,
  castsBySpell: ReadonlyMap<number, { times: number[] }>,
  pullStartMs: number,
  atMs: number,
): DefensiveOption[] {
  return abilities.map((ability) => {
    if (activeAuraIds.has(ability.id)) {
      return {
        id: ability.id,
        name: ability.name,
        cooldownSec: ability.cooldownSec,
        state: 'active',
      };
    }

    const maxCharges = ability.charges ?? 1;
    const casts = (castsBySpell.get(ability.id)?.times ?? []).filter(
      (t) => t >= pullStartMs && t <= atMs,
    );
    let charges = maxCharges;
    // Recharge completion timestamps, in order (one per used charge).
    const rechargeEnds: number[] = [];

    for (const t of casts) {
      while (rechargeEnds.length > 0 && rechargeEnds[0] <= t) {
        rechargeEnds.shift();
        charges = Math.min(maxCharges, charges + 1);
      }
      if (charges <= 0) {
        continue;
      }
      charges -= 1;
      const lastEnd =
        rechargeEnds.length > 0 ? rechargeEnds[rechargeEnds.length - 1] : t;
      rechargeEnds.push(Math.max(lastEnd, t) + ability.cooldownSec * 1000);
    }

    while (rechargeEnds.length > 0 && rechargeEnds[0] <= atMs) {
      rechargeEnds.shift();
      charges = Math.min(maxCharges, charges + 1);
    }

    if (charges > 0) {
      return {
        id: ability.id,
        name: ability.name,
        cooldownSec: ability.cooldownSec,
        state: 'available',
      };
    }

    return {
      id: ability.id,
      name: ability.name,
      cooldownSec: ability.cooldownSec,
      state: 'cooldown',
      remainingSec: Math.max(1, Math.ceil((rechargeEnds[0] - atMs) / 1000)),
    };
  });
}
