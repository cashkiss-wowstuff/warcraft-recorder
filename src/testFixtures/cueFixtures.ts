import { pullKeyFor } from 'main/cues/cueStore';
import { parseLogTimestamp } from 'main/deaths/logFile';
import { parseTimelineFromLines } from 'main/cues/timeline';
import type {
  CastEvent,
  CueCard,
  DamageHit,
  DeathEvent,
  PullIdentity,
  PullRecord,
  Timeline,
} from 'main/cues/types';

export const OWN = 'Player-1-12345678';
export const ALLY = 'Player-1-87654321';
export const BOSS = 'Creature-1-99999999';
export const START = Date.UTC(2026, 11, 22, 20, 0, 0);
export const SPELL_BIG_HIT = 900001;
export const SPELL_OTHER_HIT = 900002;
export const SPELL_STONEFORM = 20594;
export const SPELL_ICE_BLOCK = 45438;
export const SPELL_BARRIER = 235450;
export const SPELL_HEALTHSTONE = 6262;

export function identity(overrides: Partial<PullIdentity> = {}): PullIdentity {
  return {
    playerGuid: OWN,
    encounterId: 3421,
    difficultyId: 16,
    start: START,
    encounterName: 'Test Boss',
    playerName: 'Norm',
    specId: 62,
    characterName: 'Norm',
    ...overrides,
  };
}

export function stamp(startMs: number, sec: number, ms = 0): string {
  const d = new Date(startMs + sec * 1000 + ms);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${String(
    d.getUTCHours(),
  ).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(
    d.getUTCSeconds(),
  ).padStart(2, '0')}.${String(d.getUTCMilliseconds()).padStart(3, '0')}+0`;
}

export function line(
  sec: number,
  payload: string,
  ms = 0,
  base = START,
): string {
  return `${stamp(base, sec, ms)}  ${payload}`;
}

export function spellDamage(
  sec: number,
  srcGuid: string,
  abilityId: number,
  abilityName: string,
  amount: number,
  hpAfter: number,
  maxHp: number,
  overkill = 0,
  dest = OWN,
  ms = 0,
  base = START,
): string {
  const parts = new Array(36).fill('');
  parts[0] = 'SPELL_DAMAGE';
  parts[1] = srcGuid;
  parts[2] = srcGuid === OWN ? 'Norm' : srcGuid === BOSS ? 'Boss' : 'Ally';
  parts[5] = dest;
  parts[6] = dest === OWN ? 'Norm' : 'Ally';
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  parts[11] = '1';
  parts[14] = String(hpAfter);
  parts[15] = String(maxHp);
  parts[31] = String(amount);
  parts[33] = String(overkill);
  return line(sec, parts.join(','), ms, base);
}

export function auraLine(
  sec: number,
  event: 'SPELL_AURA_APPLIED' | 'SPELL_AURA_REMOVED',
  sourceGuid: string,
  spellId: number,
  abilityName: string,
  targetGuid = OWN,
  auraType = 'DEBUFF',
  ms = 0,
  sourceName = sourceGuid === OWN ? 'Norm' : 'Boss',
  base = START,
): string {
  const parts = new Array(15).fill('');
  parts[0] = event;
  parts[1] = sourceGuid;
  parts[2] = sourceName;
  parts[5] = targetGuid;
  parts[6] = targetGuid === OWN ? 'Norm' : 'Ally';
  parts[9] = String(spellId);
  parts[10] = abilityName;
  parts[12] = auraType;
  return line(sec, parts.join(','), ms, base);
}

export function healLine(
  sec: number,
  sourceGuid: string,
  targetGuid: string,
  abilityId: number,
  abilityName: string,
  amount: number,
  overheal: number,
  hpAfter: number,
  maxHp = 100,
  ms = 0,
  base = START,
): string {
  const parts = new Array(20).fill('');
  parts[0] = 'SPELL_HEAL';
  parts[1] = sourceGuid;
  parts[2] = sourceGuid === OWN ? 'Norm' : 'Healer';
  parts[5] = targetGuid;
  parts[6] = targetGuid === OWN ? 'Norm' : 'Ally';
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  parts[14] = String(hpAfter);
  parts[15] = String(maxHp);
  parts[16] = String(amount);
  parts[17] = String(overheal);
  return line(sec, parts.join(','), ms, base);
}

export function absorbLine(
  sec: number,
  sourceGuid: string,
  targetGuid: string,
  abilityId: number,
  abilityName: string,
  amount: number,
  hpAfter: number,
  maxHp = 100,
  ms = 0,
): string {
  const parts = new Array(18).fill('');
  parts[0] = 'SPELL_ABSORBED';
  parts[1] = sourceGuid;
  parts[2] = sourceGuid === OWN ? 'Norm' : 'Boss';
  parts[5] = targetGuid;
  parts[6] = targetGuid === OWN ? 'Norm' : 'Ally';
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  parts[12] = String(amount);
  parts[14] = String(hpAfter);
  parts[15] = String(maxHp);
  return line(sec, parts.join(','), ms);
}

export function missLine(
  sec: number,
  sourceGuid: string,
  targetGuid: string,
  abilityId: number,
  abilityName: string,
  missType = 'MISS',
  ms = 0,
): string {
  const parts = new Array(15).fill('');
  parts[0] = 'SPELL_MISSED';
  parts[1] = sourceGuid;
  parts[2] = sourceGuid === OWN ? 'Norm' : 'Boss';
  parts[5] = targetGuid;
  parts[6] = targetGuid === OWN ? 'Norm' : 'Ally';
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  parts[12] = missType;
  return line(sec, parts.join(','), ms);
}

export function castLine(
  sec: number,
  srcGuid: string,
  abilityId: number,
  abilityName: string,
  event = 'SPELL_CAST_SUCCESS',
  ms = 0,
  base = START,
): string {
  const parts = new Array(12).fill('');
  parts[0] = event;
  parts[1] = srcGuid;
  parts[2] = srcGuid === OWN ? 'Norm' : 'Boss';
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  return line(sec, parts.join(','), ms, base);
}

export function diedLine(
  sec: number,
  guid: string,
  name: string,
  arg9 = '0',
  ms = 50,
  base = START,
): string {
  const parts = new Array(11).fill('');
  parts[0] = 'UNIT_DIED';
  parts[5] = guid;
  parts[6] = name;
  parts[9] = arg9;
  return line(sec, parts.join(','), ms, base);
}

export function timelineFromLines(
  lines: string[],
  overrides: {
    id?: PullIdentity;
    ownGuid?: string;
    specId?: number;
    startMs?: number;
    endMs?: number;
  } = {},
): Timeline {
  const id = overrides.id ?? identity();
  const windowStartMs = overrides.startMs ?? id.start - 10_000;
  const windowEndMs = overrides.endMs ?? id.start + 40_000;
  return parseTimelineFromLines({
    identity: id,
    window: { windowStartMs, windowEndMs },
    ownGuid: overrides.ownGuid ?? id.playerGuid,
    ownName: 'Norm',
    specId: overrides.specId ?? id.specId,
    lines,
  });
}

export function syntheticLines(includeCast = true): string[] {
  const lines: string[] = [];
  if (includeCast) {
    lines.push(castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'));
  }
  lines.push(
    spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100, 0, OWN, 0),
  );
  lines.push(
    spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 20, OWN, 600),
  );
  lines.push(diedLine(5, OWN, 'Norm', '0', 700));
  return lines;
}

export function syntheticTimeline(includeCast = true): Timeline {
  return timelineFromLines(syntheticLines(includeCast));
}

export function makeTimeline(overrides: Partial<Timeline> = {}): Timeline {
  const id = overrides.identity ?? identity();
  return {
    identity: id,
    windowStartMs: id.start - 10_000,
    windowEndMs: id.start + 40_000,
    ownGuid: OWN,
    ownName: 'Norm',
    specId: 62,
    equippedItemIds: [],
    damage: [],
    heals: [],
    absorbs: [],
    misses: [],
    auras: [],
    casts: [],
    deaths: [],
    occurrences: [],
    ...overrides,
  };
}

export function makeRecord(
  timeline: Timeline,
  overrides: Partial<PullRecord> = {},
): PullRecord {
  const id = timeline.identity;
  return {
    version: 1,
    identity: id,
    pullKey: pullKeyFor(id),
    timeline,
    logStatus: 'complete',
    knownOwnDeaths: timeline.deaths
      .filter((d) => d.isOwn)
      .map((d) => ({ guid: d.guid, name: d.name, timestamp: d.at })),
    capturedAt: START,
    updatedAt: START,
    ...overrides,
  };
}

function defaultRecap(): NonNullable<CueCard['recap']> {
  return {
    lethal: {
      abilityId: SPELL_BIG_HIT,
      abilityName: 'Big Hit',
      timestamp: START + 5_600,
      at: 5.6,
      sourceName: 'Boss',
      amount: 60,
      overkill: 20,
      hpBeforePct: 40,
      hpAfterPct: 0,
      observed: true,
      text: 'Big Hit killed you at 0:06 · 60 damage, 20 overkill · HP 40% → 0%.',
    },
    leadUp: [],
    timeline: {
      windowSec: 10,
      startAt: -4.4,
      endAt: 5.6,
      damage: [],
      healing: [],
      defensives: [],
    },
    incoming: {
      windowSec: 6,
      hitCount: 2,
      totalAmount: 120,
      abilities: ['Big Hit'],
      text: 'Incoming in the 6s before death: 2 hits, 120 damage — Big Hit ×2.',
    },
    defensiveStates: [],
    debuffs: [],
    notes: [],
  };
}

export function makeCard(overrides: Partial<CueCard> = {}): CueCard {
  const guid = overrides.guid ?? OWN;
  const timestamp = overrides.timestamp ?? 5.7;
  const deathKey = overrides.deathKey ?? `${guid}-${timestamp}`;
  return {
    id: overrides.id ?? deathKey,
    deathKey,
    timestamp,
    guid,
    isOwn: true,
    primary:
      'Big Hit killed you at 0:06 · 60 damage, 20 overkill · HP 40% → 0%.',
    finding: 'recap',
    findingLabel: 'Death recap',
    repeat: false,
    killingBlowId: SPELL_BIG_HIT,
    killingBlowName: 'Big Hit',
    recap: defaultRecap(),
    fallback: false,
    watch: false,
    ...overrides,
  };
}

export function makeManualDeath(
  overrides: Partial<DeathEvent> = {},
): DeathEvent {
  const kbTs = START + 10_000;
  return {
    ts: kbTs,
    at: 10,
    guid: OWN,
    name: 'Norm',
    isOwn: true,
    killingBlow: {
      abilityId: SPELL_BIG_HIT,
      abilityName: 'Big Hit',
      amount: 100,
      overkill: 10,
      hpAfter: 0,
      maxHp: 100,
      sourceGuid: BOSS,
      sourceName: 'Boss',
      ts: kbTs,
      at: 10,
    },
    hpBefore: 80,
    maxHp: 100,
    ...overrides,
  };
}

export function manualHit(overrides: Partial<DamageHit> = {}): DamageHit {
  const ts = overrides.ts ?? START + 10_000;
  return {
    ts,
    at: overrides.at ?? (ts - START) / 1000,
    sourceGuid: BOSS,
    sourceName: 'Boss',
    abilityId: SPELL_BIG_HIT,
    abilityName: 'Big Hit',
    amount: 100,
    overkill: 10,
    hpAfter: 0,
    hpBefore: 80,
    maxHp: 100,
    targetGuid: OWN,
    targetName: 'Norm',
    isOwn: true,
    ...overrides,
  };
}

export function manualCast(overrides: Partial<CastEvent> = {}): CastEvent {
  const ts = overrides.ts ?? START + 1_000;
  return {
    ts,
    at: overrides.at ?? (ts - START) / 1000,
    abilityId: SPELL_ICE_BLOCK,
    abilityName: 'Ice Block',
    kind: 'success',
    own: true,
    sourceGuid: OWN,
    sourceName: 'Norm',
    ...overrides,
  };
}

export { parseLogTimestamp };
