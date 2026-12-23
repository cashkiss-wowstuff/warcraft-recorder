/**
 * Pure death-analysis engine for one Warcraft Recorder pull.
 *
 * Reads the WoW advanced combat log file covering the pull, tracks player HP,
 * auras and casts through the encounter, and snapshots every player death into
 * facts: killing blow, HP, active defensives / debuffs, nearby deaths, boss HP
 * and recent casts.
 *
 * No Electron imports so it can be unit-tested and reused by a CLI.
 */

import {
  defensiveAbilitiesForSpec,
  defensiveOptionsAt,
  isDefensiveSpell,
} from './defensives';
import {
  findOffsetAtOrAfter,
  parseLogTimestamp,
  streamLogLines,
  stripLogTimestamp,
} from './logFile';
import type {
  AuraFact,
  DeathFacts,
  KillingBlow,
  PullAnnotations,
} from './types';

export type AnalyzePullArgs = {
  logFile: string;
  /** WCR pull start epoch ms. */
  pullStartMs: number;
  pullDurationSec: number;
  encounterId?: number;
  encounterName?: string;
  ownPlayerName?: string;
  ownPlayerGuid?: string;
  /** Spec ID per player GUID (from WCR's combatant list). */
  specByGuid?: Record<string, number>;
  /** WCR JSON deaths, used only as a fallback when the log has none. */
  deaths?: { name: string; timestamp: number }[];
};

type DamageEvent = {
  ts: number;
  srcGuid: string;
  srcName: string;
  dstGuid: string;
  dstName: string;
  abilityId: number;
  abilityName: string;
  amount: number;
  overkill: number;
  currentHP: number;
  maxHp: number;
};

type AuraState = {
  id: number;
  name: string;
  sourceGuid: string;
  sourceName: string;
  auraType: string;
  appliedAt: number;
  removedAt?: number;
};

type CastState = { id: number; name: string; ts: number };

type PlayerState = {
  guid: string;
  name: string;
  lastHp?: number;
  maxHp?: number;
  auras: Map<string, AuraState>;
  /** Debuffs that were removed during the pull, kept for a lookback window. */
  recentDebuffs: Map<string, AuraState>;
  casts: CastState[];
  /** Defensive casts kept for the whole pull, keyed by spell ID. */
  defCasts: Map<number, { name: string; times: number[] }>;
  recentDamage: DamageEvent[];
};

type DeathSnapshot = {
  guid: string;
  name: string;
  tsMs: number;
  killingBlow?: DamageEvent;
  hpBefore?: number;
  maxHp?: number;
  auras: AuraState[];
  recentDebuffs: AuraState[];
  casts: CastState[];
  defCasts: Map<number, { name: string; times: number[] }>;
  bossPercent?: number;
  selfResurrection?: 'restitution' | 'reincarnation';
};

type BossState = { guid: string; name: string; lastHp: number; maxHp: number };

const DAMAGE_EVENTS = new Set([
  'SWING_DAMAGE',
  'SPELL_DAMAGE',
  'SPELL_PERIODIC_DAMAGE',
  'RANGE_DAMAGE',
  'ENVIRONMENTAL_DAMAGE',
]);

const AURA_APPLY_EVENTS = new Set([
  'SPELL_AURA_APPLIED',
  'SPELL_AURA_REFRESH',
  'SPELL_AURA_APPLIED_DOSE',
]);
const AURA_REMOVE_EVENTS = new Set([
  'SPELL_AURA_REMOVED',
  'SPELL_AURA_REMOVED_DOSE',
]);

const MAX_CASTS_KEPT = 80;
const MAX_DAMAGE_KEPT = 16;
/**
 * Server-side aura clears around a death can be logged just before the
 * UNIT_DIED event. Debuffs removed inside this window were still on the
 * player when the killing blow landed, so show them as active at death.
 */
const DEATH_AURA_CLEAR_WINDOW_MS = 100;

function num(s: string | undefined): number {
  if (!s) {
    return 0;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function unq(s: string | undefined): string {
  if (!s) {
    return '';
  }
  return s.replace(/^"|"$/g, '');
}

/** Short player name ("Normpabo-EmeraldDream-US" -> "Normpabo"). */
function shortName(full: string, guid: string): string {
  if (guid.startsWith('Player-')) {
    const idx = full.indexOf('-');
    return idx > 0 ? full.slice(0, idx) : full;
  }
  return full;
}

function parseDamageEvent(
  ts: number,
  parts: string[],
): DamageEvent | undefined {
  const ev = parts[0];
  if (!DAMAGE_EVENTS.has(ev)) {
    return undefined;
  }
  const base = {
    ts,
    srcGuid: parts[1] ?? '',
    srcName: unq(parts[2]),
    dstGuid: parts[5] ?? '',
    dstName: unq(parts[6]),
  };
  if (ev === 'SWING_DAMAGE') {
    return {
      ...base,
      abilityId: 0,
      abilityName: 'Melee',
      currentHP: num(parts[11]),
      maxHp: num(parts[12]),
      amount: num(parts[28]),
      overkill: num(parts[30]),
    };
  }
  if (ev === 'ENVIRONMENTAL_DAMAGE') {
    return {
      ...base,
      abilityId: 0,
      abilityName: unq(parts[28]) || 'Environmental',
      currentHP: num(parts[11]),
      maxHp: num(parts[12]),
      amount: num(parts[29]),
      overkill: num(parts[31]),
    };
  }
  return {
    ...base,
    abilityId: num(parts[9]),
    abilityName: unq(parts[10]),
    currentHP: num(parts[14]),
    maxHp: num(parts[15]),
    amount: num(parts[31]),
    overkill: num(parts[33]),
  };
}

/** Analyze one pull. Reads the log file lazily (pull window only). */
export async function analyzePull(
  args: AnalyzePullArgs,
): Promise<PullAnnotations> {
  const {
    logFile,
    pullStartMs,
    pullDurationSec,
    encounterId,
    ownPlayerName,
    ownPlayerGuid,
  } = args;

  const windowStartMs = pullStartMs - 10_000;
  const windowEndMs = pullStartMs + (pullDurationSec + 25) * 1000;

  const startOffset = findOffsetAtOrAfter(logFile, windowStartMs);

  let encStartMs: number | undefined;
  let encEndMs: number | undefined;
  let encId: number | undefined = encounterId;
  let encName: string | undefined = args.encounterName;

  const players = new Map<string, PlayerState>();
  const snapshots: DeathSnapshot[] = [];
  let boss: BossState | undefined;

  const getPlayer = (guid: string, fullName: string): PlayerState => {
    let p = players.get(guid);
    if (!p) {
      p = {
        guid,
        name: shortName(fullName, guid),
        auras: new Map(),
        recentDebuffs: new Map(),
        casts: [],
        defCasts: new Map(),
        recentDamage: [],
      };
      players.set(guid, p);
    }
    return p;
  };

  /** Snapshot a player death at `ts`, deduped within 2 seconds. */
  const recordDeath = (
    ts: number,
    dstGuid: string,
    fullName: string,
    selfResurrection?: 'restitution' | 'reincarnation',
  ) => {
    const dup = snapshots.find(
      (s) => s.guid === dstGuid && Math.abs(s.tsMs - ts) < 2000,
    );
    if (dup) {
      if (selfResurrection && !dup.selfResurrection) {
        dup.selfResurrection = selfResurrection;
      }
      return;
    }
    const p = getPlayer(dstGuid, fullName);
    const kb = [...p.recentDamage].reverse().find((d) => d.ts <= ts + 120);
    let hpBefore: number | undefined;
    if (kb) {
      const idx = p.recentDamage.indexOf(kb);
      for (let i = idx - 1; i >= 0; i--) {
        const prev = p.recentDamage[i];
        if (prev.currentHP > 0) {
          hpBefore = prev.currentHP;
          break;
        }
      }
    }
    snapshots.push({
      guid: dstGuid,
      name: p.name,
      tsMs: ts,
      killingBlow: kb,
      hpBefore,
      maxHp: p.maxHp,
      auras: [...p.auras.values()],
      recentDebuffs: [...p.recentDebuffs.values()],
      casts: [...p.casts],
      defCasts: new Map(
        [...p.defCasts].map(([id, v]) => [
          id,
          { name: v.name, times: [...v.times] },
        ]),
      ),
      bossPercent:
        boss && boss.maxHp > 0 ? (boss.lastHp / boss.maxHp) * 100 : undefined,
      ...(selfResurrection ? { selfResurrection } : {}),
    });
  };

  for await (const line of streamLogLines(logFile, startOffset, windowEndMs)) {
    const ts = parseLogTimestamp(line);
    if (ts === undefined) {
      continue;
    }
    if (ts < windowStartMs) {
      continue;
    }
    if (encEndMs !== undefined && ts > encEndMs + 3000) {
      break;
    }
    const payload = stripLogTimestamp(line);
    const parts = payload.split(',');
    const ev = parts[0];

    if (ev === 'ENCOUNTER_START') {
      const id = num(parts[1]);
      const name = unq(parts[2]);
      const idOk = encounterId === undefined || id === encounterId;
      const nearOk = Math.abs(ts - pullStartMs) <= 15_000;
      if (
        idOk &&
        nearOk &&
        (encStartMs === undefined ||
          Math.abs(ts - pullStartMs) < Math.abs(encStartMs - pullStartMs))
      ) {
        encStartMs = ts;
        encId = id;
        encName = name;
      }
      continue;
    }
    if (ev === 'ENCOUNTER_END') {
      if (
        encStartMs !== undefined &&
        encEndMs === undefined &&
        (encId === undefined || num(parts[1]) === encId)
      ) {
        encEndMs = ts;
      }
      continue;
    }

    if (DAMAGE_EVENTS.has(ev)) {
      const d = parseDamageEvent(ts, parts);
      if (!d) {
        continue;
      }
      if (d.dstGuid.startsWith('Player-')) {
        const p = getPlayer(d.dstGuid, d.dstName);
        p.lastHp = d.currentHP;
        p.maxHp = d.maxHp;
        p.recentDamage.push(d);
        if (p.recentDamage.length > MAX_DAMAGE_KEPT) {
          p.recentDamage.shift();
        }
      } else if (d.dstGuid.startsWith('Creature-') && d.maxHp > 0) {
        if (!boss || d.maxHp > boss.maxHp || d.dstGuid === boss.guid) {
          boss = {
            guid: d.dstGuid,
            name: d.dstName,
            lastHp: d.currentHP,
            maxHp: d.maxHp,
          };
        }
      }
      continue;
    }

    if (AURA_APPLY_EVENTS.has(ev) || AURA_REMOVE_EVENTS.has(ev)) {
      const dstGuid = parts[5] ?? '';
      if (!dstGuid.startsWith('Player-')) {
        continue;
      }
      const p = getPlayer(dstGuid, unq(parts[6]));
      const spellId = num(parts[9]);
      const auraType = parts[12] ?? '';
      const key = `${spellId}:${auraType}`;
      if (AURA_APPLY_EVENTS.has(ev)) {
        const existing = p.auras.get(key);
        p.recentDebuffs.delete(key);
        if (!existing) {
          p.auras.set(key, {
            id: spellId,
            name: unq(parts[10]),
            sourceGuid: parts[1] ?? '',
            sourceName: unq(parts[2]),
            auraType,
            appliedAt: ts,
          });
        } else if (ev !== 'SPELL_AURA_REFRESH') {
          p.auras.set(key, {
            ...existing,
            name: unq(parts[10]),
            sourceGuid: parts[1] ?? '',
            sourceName: unq(parts[2]),
            auraType,
          });
        }
        // Holy priest "Restitution" (211319) fires in place of UNIT_DIED;
        // WCR treats it as a death, so the engine must too.
        if (spellId === 211319) {
          recordDeath(ts, dstGuid, unq(parts[6]), 'restitution');
        }
      } else {
        const existing = p.auras.get(key);
        p.auras.delete(key);
        if (existing && existing.auraType === 'DEBUFF') {
          p.recentDebuffs.set(key, { ...existing, removedAt: ts });
        }
      }
      continue;
    }

    if (ev === 'SPELL_CAST_SUCCESS') {
      const srcGuid = parts[1] ?? '';
      if (!srcGuid.startsWith('Player-')) {
        continue;
      }
      const p = getPlayer(srcGuid, unq(parts[2]));
      const spellId = num(parts[9]);
      const spellName = unq(parts[10]);
      p.casts.push({ id: spellId, name: spellName, ts });
      if (p.casts.length > MAX_CASTS_KEPT) {
        p.casts.shift();
      }
      if (isDefensiveSpell(spellId)) {
        const existing = p.defCasts.get(spellId);
        if (existing) {
          existing.times.push(ts);
        } else {
          p.defCasts.set(spellId, { name: spellName, times: [ts] });
        }
      }
      // Shaman Reincarnation (21169) is only treated as a self-resurrection
      // when there is positive evidence: the shaman actually used it shortly
      // after a recorded death.
      if (spellId === 21169) {
        const death = [...snapshots]
          .reverse()
          .find(
            (s) =>
              s.guid === srcGuid &&
              s.tsMs <= ts + 1000 &&
              ts - s.tsMs <= 15_000,
          );
        if (death && !death.selfResurrection) {
          death.selfResurrection = 'reincarnation';
        }
      }
      continue;
    }

    if (ev === 'UNIT_DIED') {
      const dstGuid = parts[5] ?? '';
      if (!dstGuid.startsWith('Player-')) {
        continue;
      }
      // Match WCR: ignore "unconscious at death" units (e.g. Spirit of
      // Redemption) since they are not counted as deaths in the UI.
      if (num(parts[9]) !== 0) {
        continue;
      }
      recordDeath(ts, dstGuid, unq(parts[6]));
    }
  }

  const startMs = encStartMs ?? pullStartMs;

  const secFromStart = (ts: number) =>
    Math.round(((ts - startMs) / 1000) * 100) / 100;

  const toAuraFacts = (auras: AuraState[]): AuraFact[] =>
    auras.map((a) => ({
      id: a.id,
      name: a.name,
      sourceName: a.sourceName,
      selfApplied: a.sourceGuid.startsWith('Player-'),
      appliedAt: secFromStart(a.appliedAt),
      removedAt:
        a.removedAt !== undefined ? secFromStart(a.removedAt) : undefined,
    }));

  const ordered = [...snapshots].sort((a, b) => a.tsMs - b.tsMs);

  const facts: DeathFacts[] = ordered.map((s) => {
    const timestamp = Math.round(((s.tsMs - startMs) / 1000) * 100) / 100;
    const isOwn =
      (ownPlayerGuid !== undefined && s.guid === ownPlayerGuid) ||
      (ownPlayerName !== undefined &&
        s.name.toLowerCase() === ownPlayerName.toLowerCase());

    let killingBlow: KillingBlow | undefined;
    if (s.killingBlow) {
      killingBlow = {
        abilityId: s.killingBlow.abilityId,
        abilityName: s.killingBlow.abilityName,
        amount: s.killingBlow.amount,
        overkill: s.killingBlow.overkill,
        hpAfter: s.killingBlow.currentHP,
        maxHp: s.killingBlow.maxHp,
        sourceName: s.killingBlow.srcName,
        sourceGuid: s.killingBlow.srcGuid,
        at: Math.round(((s.killingBlow.ts - startMs) / 1000) * 100) / 100,
      };
    }

    let lastDef: { name: string; ts: number } | undefined;
    for (const entry of s.defCasts.values()) {
      for (const t of entry.times) {
        if (t < startMs || t > s.tsMs) {
          continue;
        }
        if (!lastDef || t > lastDef.ts) {
          lastDef = { name: entry.name, ts: t };
        }
      }
    }

    const activeAuraIds = new Set(
      s.auras.filter((a) => isDefensiveSpell(a.id)).map((a) => a.id),
    );
    const defensiveOptions = defensiveOptionsAt(
      defensiveAbilitiesForSpec(args.specByGuid?.[s.guid]),
      activeAuraIds,
      s.defCasts,
      startMs,
      s.tsMs,
    );

    const castsLast15s = s.casts
      .filter((c) => c.ts >= s.tsMs - 15_000)
      .map((c) => ({
        name: c.name,
        at: Math.round(((c.ts - startMs) / 1000) * 100) / 100,
      }));

    const isExternalDebuff = (a: AuraState) =>
      a.auraType === 'DEBUFF' && !a.sourceGuid.startsWith('Player-');
    const activeDebuffs = s.auras.filter(isExternalDebuff);
    const recentlyRemoved = s.recentDebuffs.filter(
      (a) =>
        isExternalDebuff(a) &&
        a.removedAt !== undefined &&
        a.removedAt <= s.tsMs,
    );
    // Aura clears logged milliseconds before UNIT_DIED are death cleanup, not
    // an expired debuff: treat them as active when the player died.
    const clearedAtDeath = recentlyRemoved.filter(
      (a) => a.removedAt! >= s.tsMs - DEATH_AURA_CLEAR_WINDOW_MS,
    );
    const recentDebuffs = recentlyRemoved
      .filter(
        (a) =>
          a.removedAt! >= s.tsMs - 3000 &&
          a.removedAt! < s.tsMs - DEATH_AURA_CLEAR_WINDOW_MS,
      )
      .sort((a, b) => (b.removedAt ?? 0) - (a.removedAt ?? 0));

    return {
      name: s.name,
      guid: s.guid,
      timestamp,
      isOwn,
      killingBlow,
      hpBefore: s.hpBefore,
      maxHp: s.maxHp,
      defensives: toAuraFacts(s.auras.filter((a) => isDefensiveSpell(a.id))),
      lastDefensiveCast: lastDef
        ? {
            name: lastDef.name,
            at: Math.round(((lastDef.ts - startMs) / 1000) * 100) / 100,
            beforeDeath: Math.round(((s.tsMs - lastDef.ts) / 1000) * 100) / 100,
          }
        : undefined,
      defensiveOptions,
      debuffs: toAuraFacts([
        ...activeDebuffs,
        ...clearedAtDeath.map((a) => ({ ...a, removedAt: undefined })),
        ...recentDebuffs,
      ]),
      nearbyDeaths: ordered
        .filter((o) => o.guid !== s.guid && Math.abs(o.tsMs - s.tsMs) <= 3000)
        .map((o) => ({
          name: o.name,
          delta: Math.round(((o.tsMs - s.tsMs) / 1000) * 100) / 100,
        })),
      bossPercent:
        s.bossPercent !== undefined
          ? Math.round(s.bossPercent * 10) / 10
          : undefined,
      castsLast15s,
      ...(s.selfResurrection ? { selfResurrection: s.selfResurrection } : {}),
    };
  });

  return {
    encounterId: encId,
    encounterName: encName,
    encounterStartMs: startMs,
    encounterEndMs: encEndMs,
    logFile,
    deaths: facts,
  };
}
