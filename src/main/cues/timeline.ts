/**
 * Pure timeline extraction for the log-first pull cue. The parser streams only
 * the bounded pull window; it never imports Electron and stores no verdicts.
 */

import { parseLogTimestamp, stripLogTimestamp } from '../deaths/logFile';
import {
  getPullWindow,
  readPullWindowLines,
  type PullLogWindow,
} from './logWindow';
import type {
  AbsorbEvent,
  AuraEvent,
  CastEvent,
  DamageHit,
  DeathEvent,
  HealHit,
  KillingBlow,
  MissEvent,
  Occurrence,
  PullIdentity,
  Timeline,
} from './types';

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
const HEAL_EVENTS = new Set(['SPELL_HEAL', 'SPELL_PERIODIC_HEAL']);
const ABSORB_EVENTS = new Set(['SPELL_ABSORBED']);
const MISS_EVENTS = new Set(['SWING_MISSED', 'SPELL_MISSED', 'RANGE_MISSED']);
const BURST_WINDOW_MS = 5_000;
const ANCHOR_FALLBACK_MS = 1_000;

type Anchor = {
  ts: number;
  kind: 'cast' | 'aura';
};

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

function parseDamage(
  ts: number,
  parts: string[],
):
  | (Omit<DamageHit, 'at' | 'isOwn' | 'targetGuid' | 'targetName'> & {
      targetGuid: string;
      targetName: string;
    })
  | undefined {
  const ev = parts[0];
  if (!DAMAGE_EVENTS.has(ev)) {
    return undefined;
  }
  const base = {
    ts,
    sourceGuid: parts[1] ?? '',
    sourceName: unq(parts[2]),
    targetGuid: parts[5] ?? '',
    targetName: unq(parts[6]),
  };
  if (ev === 'SWING_DAMAGE') {
    return {
      ...base,
      abilityId: 0,
      abilityName: 'Melee',
      hpAfter: num(parts[11]),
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
      hpAfter: num(parts[11]),
      maxHp: num(parts[12]),
      amount: num(parts[29]),
      overkill: num(parts[31]),
    };
  }
  return {
    ...base,
    abilityId: num(parts[9]),
    abilityName: unq(parts[10]),
    hpAfter: num(parts[14]),
    maxHp: num(parts[15]),
    amount: num(parts[31]),
    overkill: num(parts[33]),
  };
}

function parseHeal(
  ts: number,
  parts: string[],
  ownGuid: string,
): HealHit | undefined {
  const ev = parts[0];
  if (!HEAL_EVENTS.has(ev)) {
    return undefined;
  }
  // TWW/Midnight SPELL_HEAL carries currentHP at 14 and maxHP at 15;
  // amount/overheal/absorbed follow at 16/17/18.
  return {
    ts,
    at: 0,
    sourceGuid: parts[1] ?? '',
    sourceName: unq(parts[2]),
    targetGuid: parts[5] ?? '',
    abilityId: num(parts[9]),
    abilityName: unq(parts[10]),
    amount: num(parts[16]),
    overheal: num(parts[17]),
    hpAfter: num(parts[14]),
    maxHp: num(parts[15]),
    isOwn: (parts[5] ?? '') === ownGuid,
  };
}

function parseAbsorb(
  ts: number,
  parts: string[],
  ownGuid: string,
): AbsorbEvent | undefined {
  if (!ABSORB_EVENTS.has(parts[0])) {
    return undefined;
  }
  const targetGuid = parts[5] ?? '';
  return {
    ts,
    at: 0,
    sourceGuid: parts[1] ?? '',
    sourceName: unq(parts[2]),
    abilityId: num(parts[9]),
    abilityName: unq(parts[10]) || unq(parts[12]),
    amount: num(parts[12]),
    hpAfter: num(parts[14]),
    maxHp: num(parts[15]),
    isOwn: targetGuid === ownGuid || targetGuid === '',
  };
}

function parseMiss(
  ts: number,
  parts: string[],
  ownGuid: string,
): MissEvent | undefined {
  if (!MISS_EVENTS.has(parts[0])) {
    return undefined;
  }
  const isSwing = parts[0] === 'SWING_MISSED';
  const targetGuid = isSwing ? (parts[1] ?? '') : (parts[5] ?? '');
  return {
    ts,
    at: 0,
    sourceGuid: isSwing ? '' : (parts[1] ?? ''),
    sourceName: isSwing ? '' : unq(parts[2]),
    abilityId: isSwing ? 0 : num(parts[9]),
    abilityName: isSwing ? 'Melee' : unq(parts[10]),
    missType: isSwing ? (parts[5] ?? '') : (parts[12] ?? ''),
    targetGuid,
    isOwn: targetGuid === ownGuid,
  };
}

function isEnemySource(guid: string, ownGuid: string): boolean {
  return Boolean(guid) && guid !== ownGuid && !guid.startsWith('Player-');
}

function buildOccurrences(
  damage: DamageHit[],
  casts: CastEvent[],
  auras: AuraEvent[],
  ownGuid: string,
): Occurrence[] {
  const groups = new Map<string, DamageHit[]>();
  for (const tick of damage) {
    if (!isEnemySource(tick.sourceGuid, ownGuid)) {
      continue;
    }
    const key = `${tick.sourceGuid}|${tick.abilityId}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(tick);
    } else {
      groups.set(key, [tick]);
    }
  }

  const anchorsByGroup = new Map<string, Anchor[]>();
  const addAnchor = (key: string, anchor: Anchor) => {
    const list = anchorsByGroup.get(key);
    if (list) {
      list.push(anchor);
    } else {
      anchorsByGroup.set(key, [anchor]);
    }
  };
  for (const cast of casts) {
    if (
      cast.kind === 'success' &&
      !cast.own &&
      cast.abilityId > 0 &&
      isEnemySource(cast.sourceGuid, ownGuid)
    ) {
      addAnchor(`${cast.sourceGuid}|${cast.abilityId}`, {
        ts: cast.ts,
        kind: 'cast',
      });
    }
  }
  for (const aura of auras) {
    if (
      aura.applied &&
      aura.spellId > 0 &&
      isEnemySource(aura.sourceGuid, ownGuid)
    ) {
      addAnchor(`${aura.sourceGuid}|${aura.spellId}`, {
        ts: aura.ts,
        kind: 'aura',
      });
    }
  }

  const occurrences: Occurrence[] = [];
  for (const [key, rawTicks] of groups) {
    const ticks = [...rawTicks].sort((a, b) => a.ts - b.ts);
    const anchors = (anchorsByGroup.get(key) ?? []).sort((a, b) => a.ts - b.ts);
    const assigned = new Set<number>();

    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      const nextAnchor = anchors[i + 1]?.ts;
      const within = ticks.filter(
        (t) =>
          !assigned.has(t.ts) &&
          t.ts >= anchor.ts - 100 &&
          t.ts <= anchor.ts + BURST_WINDOW_MS,
      );
      if (within.length === 0) {
        continue;
      }
      const later = ticks.find(
        (t) =>
          t.ts > anchor.ts + BURST_WINDOW_MS &&
          (nextAnchor === undefined || t.ts < nextAnchor),
      );
      if (later) {
        // A same-spell tick continuing beyond 5 seconds means a long periodic
        // effect; keep it as background and out of burst evaluation.
        const all = ticks.filter(
          (t) =>
            !assigned.has(t.ts) &&
            t.ts >= anchor.ts - 100 &&
            (nextAnchor === undefined || t.ts < nextAnchor),
        );
        for (const t of all) {
          assigned.add(t.ts);
        }
        occurrences.push({
          key: `background:${key}:${anchor.ts}`,
          spellId: ticks[0].abilityId,
          abilityName: ticks[0].abilityName,
          sourceGuid: ticks[0].sourceGuid,
          sourceName: ticks[0].sourceName,
          startAt: all[0]?.at ?? 0,
          endAt: all[all.length - 1]?.at ?? 0,
          ticks: all,
          burst: false,
          background: true,
        });
      } else {
        for (const t of within) {
          assigned.add(t.ts);
        }
        occurrences.push({
          key: `burst:${key}:${anchor.ts}`,
          spellId: ticks[0].abilityId,
          abilityName: ticks[0].abilityName,
          sourceGuid: ticks[0].sourceGuid,
          sourceName: ticks[0].sourceName,
          startAt: within[0]?.at ?? 0,
          endAt: within[within.length - 1]?.at ?? 0,
          ticks: within,
          burst: true,
          background: false,
        });
      }
    }

    const rest = ticks.filter((t) => !assigned.has(t.ts));
    let cluster: DamageHit[] = [];
    const flush = () => {
      if (cluster.length === 0) {
        return;
      }
      occurrences.push({
        key: `fallback:${key}:${cluster[0].ts}`,
        spellId: cluster[0].abilityId,
        abilityName: cluster[0].abilityName,
        sourceGuid: cluster[0].sourceGuid,
        sourceName: cluster[0].sourceName,
        startAt: cluster[0].at,
        endAt: cluster[cluster.length - 1].at,
        ticks: cluster,
        burst: true,
        background: false,
      });
      cluster = [];
    };
    for (const tick of rest) {
      if (cluster.length && tick.ts - cluster[0].ts > ANCHOR_FALLBACK_MS) {
        flush();
      }
      cluster.push(tick);
    }
    flush();
  }

  occurrences.sort((a, b) => a.startAt - b.startAt || a.spellId - b.spellId);
  return occurrences;
}

export type ParseTimelineOptions = {
  identity: PullIdentity;
  window: PullLogWindow;
  ownGuid: string;
  ownName?: string;
  specId?: number;
  equippedItemIds?: number[];
  lines: Iterable<string>;
};

/** Parse log lines (already limited to the window) into one timeline. */
export function parseTimelineFromLines(
  options: ParseTimelineOptions,
): Timeline {
  const { identity, window, ownGuid, lines } = options;
  const timeline: Timeline = {
    identity,
    windowStartMs: window.windowStartMs,
    windowEndMs: window.windowEndMs,
    ownGuid,
    ownName: options.ownName,
    specId: options.specId ?? identity.specId,
    equippedItemIds: options.equippedItemIds ?? [],
    damage: [],
    heals: [],
    absorbs: [],
    misses: [],
    auras: [],
    casts: [],
    deaths: [],
    occurrences: [],
  };

  let ownHp: number | undefined;
  let ownMaxHp: number | undefined;
  const pendingDeaths: { ts: number; guid: string; name: string }[] = [];

  const recordDeath = (ts: number, guid: string, name: string) => {
    if (
      pendingDeaths.some((d) => d.guid === guid && Math.abs(d.ts - ts) < 2000)
    ) {
      return;
    }
    pendingDeaths.push({ ts, guid, name });
  };

  const atOf = (ts: number) => Math.round((ts - identity.start) / 10) / 100;

  for (const line of lines) {
    const ts = parseLogTimestamp(line);
    if (
      ts === undefined ||
      ts < window.windowStartMs ||
      ts > window.windowEndMs
    ) {
      continue;
    }
    const payload = stripLogTimestamp(line);
    const parts = payload.split(',');
    const ev = parts[0];

    if (ev === 'COMBATANT_INFO') {
      if (
        (parts[1] ?? '') === ownGuid &&
        timeline.equippedItemIds.length === 0
      ) {
        const gearMatches = [...payload.matchAll(/\((\d+),(\d+),/g)].map(
          (m) => ({
            itemId: Number(m[1]),
          }),
        );
        // WCR logs emit 19 equipped gear slots at the end of COMBATANT_INFO;
        // slots 13 and 14 (0-based 12/13) are the two trinkets.
        const gear = gearMatches.slice(-19);
        if (gear.length === 19) {
          timeline.equippedItemIds = [gear[12].itemId, gear[13].itemId].filter(
            (id) => id > 0,
          );
        }
      }
      continue;
    }

    if (DAMAGE_EVENTS.has(ev)) {
      const d = parseDamage(ts, parts);
      if (!d) {
        continue;
      }
      const dstGuid = d.targetGuid;
      const targetIsOwn = dstGuid === ownGuid;
      const hit: DamageHit = {
        ...d,
        at: atOf(ts),
        isOwn: targetIsOwn,
        hpBefore: targetIsOwn ? ownHp : undefined,
      };
      timeline.damage.push(hit);
      if (targetIsOwn) {
        ownHp = d.hpAfter;
        ownMaxHp = d.maxHp;
      }
      continue;
    }

    if (HEAL_EVENTS.has(ev)) {
      const h = parseHeal(ts, parts, ownGuid);
      if (!h) {
        continue;
      }
      h.at = atOf(ts);
      timeline.heals.push(h);
      if (h.isOwn && h.maxHp > 0) {
        ownHp = h.hpAfter;
        ownMaxHp = h.maxHp;
      }
      continue;
    }

    if (ABSORB_EVENTS.has(ev)) {
      const a = parseAbsorb(ts, parts, ownGuid);
      if (!a) {
        continue;
      }
      a.at = atOf(ts);
      timeline.absorbs.push(a);
      if (a.isOwn && a.maxHp > 0) {
        ownHp = a.hpAfter;
        ownMaxHp = a.maxHp;
      }
      continue;
    }

    if (MISS_EVENTS.has(ev)) {
      const m = parseMiss(ts, parts, ownGuid);
      if (!m) {
        continue;
      }
      m.at = atOf(ts);
      timeline.misses.push(m);
      continue;
    }

    if (AURA_APPLY_EVENTS.has(ev) || AURA_REMOVE_EVENTS.has(ev)) {
      const applied = AURA_APPLY_EVENTS.has(ev);
      const targetGuid = parts[5] ?? '';
      const aura: AuraEvent = {
        ts,
        at: atOf(ts),
        spellId: num(parts[9]),
        abilityName: unq(parts[10]),
        auraType: parts[12] ?? '',
        applied,
        sourceGuid: parts[1] ?? '',
        sourceName: unq(parts[2]),
        targetGuid,
        targetName: unq(parts[6]),
        amount: num(parts[11]) || undefined,
      };
      timeline.auras.push(aura);
      // Restitution (211319) is WCR's death substitute for some priests.
      if (applied && aura.spellId === 211319 && targetGuid === ownGuid) {
        recordDeath(ts, targetGuid, aura.targetName);
      }
      continue;
    }

    if (
      ev === 'SPELL_CAST_START' ||
      ev === 'SPELL_CAST_SUCCESS' ||
      ev === 'SPELL_CAST_FAILED' ||
      ev === 'SPELL_CHANNEL_START' ||
      ev === 'SPELL_INTERRUPT'
    ) {
      const sourceGuid = parts[1] ?? '';
      const own = sourceGuid === ownGuid;
      let kind: CastEvent['kind'] = 'success';
      if (ev === 'SPELL_CAST_START') kind = 'start';
      else if (ev === 'SPELL_CHANNEL_START') kind = 'channel';
      else if (ev === 'SPELL_CAST_FAILED' || ev === 'SPELL_INTERRUPT')
        kind = 'interrupt';
      const cast: CastEvent = {
        ts,
        at: atOf(ts),
        abilityId: num(parts[9]),
        abilityName: unq(parts[10]),
        kind,
        own,
        sourceGuid,
        sourceName: unq(parts[2]),
      };
      timeline.casts.push(cast);
      continue;
    }

    if (ev === 'UNIT_DIED') {
      const guid = parts[5] ?? '';
      if (!guid.startsWith('Player-')) {
        continue;
      }
      // WCR ignores unconscious-at-death units (arg 9 != 0).
      if ((parts[9] ?? '0') !== '0') {
        continue;
      }
      recordDeath(ts, guid, unq(parts[6]));
    }
  }

  for (const pending of pendingDeaths) {
    const isOwn = pending.guid === ownGuid;
    const latestOwn = [...timeline.damage]
      .reverse()
      .find(
        (d) => d.isOwn && d.ts <= pending.ts + 120 && d.ts >= pending.ts - 5000,
      );
    let kb: KillingBlow | undefined;
    if (latestOwn) {
      kb = {
        abilityId: latestOwn.abilityId,
        abilityName: latestOwn.abilityName,
        amount: latestOwn.amount,
        overkill: latestOwn.overkill,
        hpAfter: latestOwn.hpAfter,
        maxHp: latestOwn.maxHp,
        sourceGuid: latestOwn.sourceGuid,
        sourceName: latestOwn.sourceName,
        ts: latestOwn.ts,
        at: latestOwn.at,
      };
    }
    const death: DeathEvent = {
      ts: pending.ts,
      at: atOf(pending.ts),
      guid: pending.guid,
      name: pending.name,
      isOwn,
      killingBlow: isOwn ? kb : undefined,
      hpBefore: isOwn ? (latestOwn?.hpBefore ?? latestOwn?.hpAfter) : undefined,
      maxHp: isOwn ? (ownMaxHp ?? latestOwn?.maxHp) : undefined,
    };
    timeline.deaths.push(death);
  }
  timeline.deaths.sort((a, b) => a.ts - b.ts);

  timeline.occurrences = buildOccurrences(
    timeline.damage,
    timeline.casts,
    timeline.auras,
    ownGuid,
  );
  return timeline;
}

export type AnalyzeTimelineFileArgs = {
  logFile: string;
  identity: PullIdentity;
  window: PullLogWindow;
  ownGuid: string;
  ownName?: string;
  specId?: number;
  equippedItemIds?: number[];
};

export async function analyzeTimelineLogFile(
  args: AnalyzeTimelineFileArgs,
): Promise<Timeline> {
  try {
    const lines = await readPullWindowLines(args.logFile, args.window);
    const timeline = parseTimelineFromLines({
      identity: args.identity,
      window: args.window,
      ownGuid: args.ownGuid,
      ownName: args.ownName,
      specId: args.specId,
      equippedItemIds: args.equippedItemIds,
      lines,
    });
    if (lines.length === 0) {
      timeline.error = 'Pull window has no combat log lines.';
    }
    return timeline;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      identity: args.identity,
      windowStartMs: args.window.windowStartMs,
      windowEndMs: args.window.windowEndMs,
      ownGuid: args.ownGuid,
      ownName: args.ownName,
      specId: args.specId ?? args.identity.specId,
      equippedItemIds: args.equippedItemIds ?? [],
      damage: [],
      heals: [],
      absorbs: [],
      misses: [],
      auras: [],
      casts: [],
      deaths: [],
      occurrences: [],
      error: message,
    };
  }
}

export function computePullWindow(
  startMs: number,
  endMs: number,
): PullLogWindow {
  return getPullWindow(startMs, endMs);
}
