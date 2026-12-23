/**
 * Convert a stored shared pull timeline into the existing deaths-panel
 * annotation shape. No legacy log parsing happens here; the same record feeds
 * both cue cards and the panel.
 */

import {
  defensiveAbilitiesForSpec,
  defensiveOptionsAt,
  isDefensiveSpell,
} from '../deaths/defensives';
import type {
  AuraFact,
  DeathFacts,
  KillingBlow as PanelKillingBlow,
  PullAnnotations,
} from './types';
import type { CueCard, PullRecord, Timeline } from '../cues/types';

function auraFactsAt(
  timeline: Timeline,
  atMs: number,
  ownGuid: string,
): {
  active: Map<number, AuraFact>;
  recentRemoved: AuraFact[];
} {
  const state = new Map<number, { applied: boolean; fact: AuraFact }>();
  for (const aura of timeline.auras) {
    if (aura.targetGuid !== ownGuid) {
      continue;
    }
    if (aura.ts > atMs) {
      break;
    }
    const existing = state.get(aura.spellId);
    const fact: AuraFact = existing?.fact ?? {
      id: aura.spellId,
      name: aura.abilityName,
      sourceName: aura.sourceName,
      selfApplied: aura.sourceGuid === ownGuid,
      appliedAt: aura.at,
    };
    if (aura.applied) {
      fact.appliedAt = aura.at;
      fact.removedAt = undefined;
      state.set(aura.spellId, { applied: true, fact });
    } else if (existing) {
      fact.removedAt = aura.at;
      state.set(aura.spellId, { applied: false, fact });
    }
  }
  const active = new Map<number, AuraFact>();
  const recentRemoved: AuraFact[] = [];
  for (const [spellId, item] of state) {
    if (item.applied) {
      active.set(spellId, item.fact);
    } else if (
      item.fact.removedAt !== undefined &&
      atMs - item.fact.appliedAt! * 1000 >= 0 &&
      item.fact.removedAt * 1000 >= atMs - 3000
    ) {
      recentRemoved.push(item.fact);
    }
  }
  return { active, recentRemoved };
}

function buildDeathFacts(
  timeline: Timeline,
  death: Timeline['deaths'][number],
  ownGuid: string,
): DeathFacts {
  const { active, recentRemoved } = auraFactsAt(timeline, death.ts, ownGuid);
  const defensiveIds = new Set<number>();
  for (const ability of defensiveAbilitiesForSpec(timeline.specId)) {
    defensiveIds.add(ability.id);
  }
  for (const [id] of active) {
    if (isDefensiveSpell(id)) {
      defensiveIds.add(id);
    }
  }

  const defensives: AuraFact[] = [];
  for (const [id, fact] of active) {
    if (defensiveIds.has(id) && fact.selfApplied) {
      defensives.push(fact);
    }
  }

  const debuffs: AuraFact[] = [];
  for (const [id, fact] of active) {
    if (!defensiveIds.has(id) && !fact.selfApplied) {
      debuffs.push(fact);
    }
  }
  for (const fact of recentRemoved) {
    if (!fact.selfApplied) {
      debuffs.push(fact);
    }
  }

  const ownCasts = timeline.casts.filter(
    (cast) => cast.own || cast.sourceGuid === ownGuid,
  );
  const defensiveCasts = ownCasts.filter(
    (cast) => cast.kind === 'success' && defensiveIds.has(cast.abilityId),
  );
  const lastDef = defensiveCasts
    .filter((cast) => cast.ts <= death.ts)
    .sort((a, b) => b.ts - a.ts)[0];

  const castsBySpell = new Map<number, { times: number[] }>();
  for (const cast of ownCasts) {
    if (cast.kind !== 'success') {
      continue;
    }
    const entry = castsBySpell.get(cast.abilityId) ?? { times: [] };
    entry.times.push(cast.ts);
    castsBySpell.set(cast.abilityId, entry);
  }
  const activeAuraIds = new Set<number>();
  for (const [id, fact] of active) {
    if (fact.selfApplied) {
      activeAuraIds.add(id);
    }
  }
  const defensiveOptions = defensiveOptionsAt(
    defensiveAbilitiesForSpec(timeline.specId),
    activeAuraIds,
    castsBySpell,
    timeline.identity.start,
    death.ts,
  );

  const nearbyDeaths = timeline.deaths
    .filter(
      (other) =>
        other !== death &&
        other.guid !== death.guid &&
        Math.abs(other.ts - death.ts) <= 3000,
    )
    .map((other) => ({ name: other.name, delta: (other.ts - death.ts) / 1000 }))
    .sort((a, b) => a.delta - b.delta);

  const castsLast15s = ownCasts
    .filter(
      (cast) =>
        cast.ts <= death.ts &&
        cast.ts >= death.ts - 15_000 &&
        cast.kind === 'success',
    )
    .map((cast) => ({ name: cast.abilityName, at: cast.at }));

  let killingBlow: PanelKillingBlow | undefined;
  if (death.killingBlow) {
    const kb = death.killingBlow;
    killingBlow = {
      abilityId: kb.abilityId,
      abilityName: kb.abilityName,
      amount: kb.amount,
      overkill: kb.overkill,
      hpAfter: kb.hpAfter,
      maxHp: kb.maxHp,
      sourceName: kb.sourceName,
      sourceGuid: kb.sourceGuid,
      at: kb.at,
    };
  }

  return {
    name: death.name,
    guid: death.guid,
    timestamp: death.at,
    isOwn: death.isOwn,
    killingBlow,
    hpBefore: death.hpBefore,
    maxHp: death.maxHp,
    defensives,
    lastDefensiveCast: lastDef
      ? {
          name: lastDef.abilityName,
          at: lastDef.at,
          beforeDeath: Math.max(0, (death.ts - lastDef.ts) / 1000),
        }
      : undefined,
    defensiveOptions,
    debuffs,
    nearbyDeaths,
    bossPercent: undefined,
    castsLast15s,
  };
}

export function buildAnnotationsFromRecord(
  record: PullRecord,
  cards: CueCard[],
): PullAnnotations {
  const base: PullAnnotations = {
    encounterId: record.identity.encounterId,
    encounterName: record.identity.encounterName,
    encounterStartMs: record.identity.start,
    logFile: record.logFile ?? '',
    deaths: [],
    cues: cards,
  };

  if (record.logStatus === 'unavailable') {
    base.error =
      record.timeline.error || 'Combat log unavailable for this pull.';
    base.deaths = record.knownOwnDeaths.map((death) => ({
      name: death.name ?? record.identity.playerName ?? '',
      guid: death.guid,
      timestamp: death.timestamp,
      isOwn: true,
      defensives: [],
      defensiveOptions: [],
      debuffs: [],
      nearbyDeaths: [],
      castsLast15s: [],
    }));
    return base;
  }

  base.deaths = record.timeline.deaths.map((death) =>
    buildDeathFacts(record.timeline, death, record.timeline.ownGuid),
  );
  return base;
}
