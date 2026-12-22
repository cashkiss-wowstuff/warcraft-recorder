/**
 * Defensive cooldown spell IDs.
 *
 * Starter table covering self/ally defensive cooldowns that matter for death
 * attribution. Extend per spec as the panel is used; unknown IDs simply don't
 * classify as a defensive.
 */
export const DEFENSIVE_SPELL_IDS: ReadonlySet<number> = new Set<number>([
  // Hunter
  109304, // Exhilaration
  264735, // Survival of the Fittest
  186265, // Aspect of the Turtle
  53480, // Roar of Sacrifice
  5384, // Feign Death
  385540, // Rejuvenating Wind
  // Warrior
  118038, // Die by the Sword
  12975, // Last Stand
  871, // Shield Wall
  23920, // Spell Reflection
  184364, // Enraged Regeneration
  97462, // Rallying Cry
  382481, // Bitter Immunity (dwarf racial)
  // Priest
  33206, // Pain Suppression
  47788, // Guardian Spirit
  19236, // Desperate Prayer
  81782, // Power Word: Barrier
  47585, // Dispersion
  // Generic self-survival
  374250, // Renewing Blaze (evoker)
  363916, // Obsidian Scales (evoker)
  642, // Divine Shield (paladin)
  633, // Lay on Hands (paladin)
  498, // Divine Protection (paladin)
  48707, // Anti-Magic Shell (death knight)
  48792, // Icebound Fortitude (death knight)
  55233, // Vampiric Blood (death knight)
  61336, // Survival Instincts (druid)
  22812, // Barkskin (druid)
  5277, // Evasion (rogue)
  31224, // Cloak of Shadows (rogue)
  1966, // Feint (rogue)
  11426, // Ice Barrier (mage)
  45438, // Ice Block (mage)
  342245, // Alter Time (mage)
  104773, // Unending Resolve (warlock)
  108416, // Dark Pact (warlock)
  108271, // Astral Shift (shaman)
  30884, // Nature's Guardian (shaman) - passive
]);

/** Return true if the spell ID is a known defensive cooldown. */
export function isDefensiveSpell(spellId: number): boolean {
  return DEFENSIVE_SPELL_IDS.has(spellId);
}
