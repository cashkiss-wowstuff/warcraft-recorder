import {
  getCatalogRace,
  resolveTrinket,
  DEFAULT_CATALOG,
  type KitCatalog,
} from './kitCatalog';
import type { SurvivalAbility, SurvivalKit, Timeline } from './types';

export type BuildSurvivalKitArgs = {
  timeline: Timeline;
  /** Required local character race profile; unknown or missing fails closed. */
  race?: string;
  catalog?: KitCatalog;
};

const SURVIVAL_NAME_HINT =
  /healthstone|health stone|healing potion|defensive|survival|immun|invulner|absorb|barrier|block|cloak|evasion|blur|dampen|dispersion|instinct|fortitude|scales|karm|regenerat|exhilaration|renewal|desperate prayer|lay on hands|crimson vial|anti-magic shell/i;

/**
 * Resolve the complete personal survival kit for a pull. Any unknown source
 * category or unknown visible personal survival cast leaves it incomplete.
 */
export function buildSurvivalKit(args: BuildSurvivalKitArgs): SurvivalKit {
  const catalog = args.catalog ?? DEFAULT_CATALOG;
  const { timeline } = args;
  const reasons: string[] = [];
  const abilities: SurvivalAbility[] = [];

  const specId = timeline.specId ?? timeline.identity.specId;
  if (specId === undefined) {
    reasons.push('spec is unknown');
  } else {
    const spec = catalog.specs.get(specId);
    if (!spec) {
      reasons.push(`spec ${specId} is not in the validated catalog`);
    } else {
      if (!spec.validated) {
        reasons.push(`spec ${specId} is not validated`);
      }
      abilities.push(...spec.abilities.filter((a) => a.validated));
    }
  }

  const race = getCatalogRace(catalog, args.race);
  if (!args.race) {
    reasons.push('character race is not set');
  } else if (!race) {
    reasons.push(`race ${args.race} is not in the validated catalog`);
  } else {
    abilities.push(...race.abilities.filter((a) => a.validated));
  }

  for (const itemId of timeline.equippedItemIds) {
    if (!itemId) {
      continue;
    }
    const trinket = resolveTrinket(catalog, itemId);
    if (!trinket) {
      reasons.push(
        `equipped trinket ${itemId} is not in the validated catalog`,
      );
    } else if (!trinket.validated) {
      reasons.push(`equipped trinket ${itemId} is not validated`);
    } else {
      abilities.push(trinket);
    }
  }

  // Healthstone and healing potion are personal survival consumables in the kit.
  abilities.push(...catalog.alwaysAbilities.filter((a) => a.validated));

  const knownIds = new Set(abilities.map((a) => a.id));
  for (const cast of timeline.casts) {
    if (!cast.own || cast.kind === 'interrupt') {
      continue;
    }
    if (knownIds.has(cast.abilityId)) {
      continue;
    }
    const mappedConsumable = catalog.consumableSpellIds.get(cast.abilityId);
    if (mappedConsumable) {
      abilities.push(mappedConsumable);
      knownIds.add(mappedConsumable.id);
      continue;
    }
    if (catalog.consumableNamePattern.test(cast.abilityName)) {
      reasons.push(
        `personal survival consumable ${cast.abilityName} is not in the validated catalog`,
      );
      continue;
    }
    if (SURVIVAL_NAME_HINT.test(cast.abilityName)) {
      // Unknown personal survival-looking cast: keep the gate closed rather
      // than treating an unmapped cooldown as available.
      const inSpec = catalog.specs
        .get(specId ?? -1)
        ?.abilities.some((a) => a.id === cast.abilityId);
      if (!inSpec) {
        reasons.push(
          `personal survival cast ${cast.abilityName} (${cast.abilityId}) is not in the validated catalog`,
        );
      }
    }
  }

  const byId = new Map<number, SurvivalAbility>();
  for (const ability of abilities) {
    if (!byId.has(ability.id)) {
      byId.set(ability.id, ability);
    }
  }

  return {
    specId,
    race: race?.name ?? args.race,
    abilities: [...byId.values()],
    complete: reasons.length === 0,
    reason: reasons.length > 0 ? [...new Set(reasons)].join('; ') : undefined,
  };
}
