import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CueService, type TimelineParser } from './cueService';
import type { CueSelfTestResult, PullIdentity } from './types';

export type CueSelfTestOptions = {
  /** Override only for tests; production uses the dedicated worker. */
  parseTimeline?: TimelineParser;
  /** Parent directory for the temporary log and cue store. */
  tmpRoot?: string;
};

const TEST_GUID = 'Player-1-CUETEST';
const TEST_NAME = 'Testmage';
const BOSS_GUID = 'Creature-1-CUETEST';
const TEST_ABILITY_ID = 900001;
const TEST_ABILITY_NAME = 'Test Hit';
const TEST_START = new Date(2026, 11, 22, 20, 0, 0).getTime();
const TEST_END = TEST_START + 60_000;

const pad = (value: number, size = 2): string =>
  String(value).padStart(size, '0');

function stamp(startMs: number, sec: number, ms = 0): string {
  const d = new Date(startMs + sec * 1000 + ms);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${pad(
    d.getUTCHours(),
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(
    d.getUTCMilliseconds(),
    3,
  )}+0`;
}

function line(startMs: number, sec: number, payload: string, ms = 0): string {
  return `${stamp(startMs, sec, ms)}  ${payload}`;
}

function spellDamage(
  sec: number,
  abilityId: number,
  abilityName: string,
  amount: number,
  hpAfter: number,
  maxHp: number,
  overkill: number,
  ms = 0,
): string {
  const parts = new Array(36).fill('');
  parts[0] = 'SPELL_DAMAGE';
  parts[1] = BOSS_GUID;
  parts[2] = 'Test Boss';
  parts[5] = TEST_GUID;
  parts[6] = TEST_NAME;
  parts[9] = String(abilityId);
  parts[10] = abilityName;
  parts[11] = '1';
  parts[14] = String(hpAfter);
  parts[15] = String(maxHp);
  parts[31] = String(amount);
  parts[33] = String(overkill);
  return line(TEST_START, sec, parts.join(','), ms);
}

function castLine(sec: number): string {
  const parts = new Array(12).fill('');
  parts[0] = 'SPELL_CAST_SUCCESS';
  parts[1] = BOSS_GUID;
  parts[2] = 'Test Boss';
  parts[9] = String(TEST_ABILITY_ID);
  parts[10] = TEST_ABILITY_NAME;
  return line(TEST_START, sec, parts.join(','));
}

function diedLine(sec: number, ms = 700): string {
  const parts = new Array(11).fill('');
  parts[0] = 'UNIT_DIED';
  parts[5] = TEST_GUID;
  parts[6] = TEST_NAME;
  parts[9] = '0';
  return line(TEST_START, sec, parts.join(','), ms);
}

function testLogName(startMs: number): string {
  const d = new Date(startMs);
  return `WoWCombatLog-${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(
    d.getFullYear() % 100,
  )}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.txt`;
}

function testIdentity(): PullIdentity {
  return {
    playerGuid: TEST_GUID,
    encounterId: 3421,
    difficultyId: 16,
    start: TEST_START,
    encounterName: 'Cue Test Dummy',
    playerName: TEST_NAME,
    specId: 62,
    characterName: TEST_NAME,
  };
}

function testLogLines(): string[] {
  return [
    castLine(4),
    spellDamage(5, TEST_ABILITY_ID, TEST_ABILITY_NAME, 60, 40, 100, 0),
    spellDamage(5.6, TEST_ABILITY_ID, TEST_ABILITY_NAME, 60, 0, 100, 20, 600),
    diedLine(5, 700),
  ];
}

/**
 * Exercise the real capture path with a generated WCR-shaped combat log:
 * write log -> discover file -> read bounded window -> parse timeline -> store
 * -> save race profile -> evaluate cards. Runs in a temporary directory and
 * leaves the real pull store untouched.
 */
export async function runCueSelfTest(
  options: CueSelfTestOptions = {},
): Promise<CueSelfTestResult> {
  const tempRoot = fs.mkdtempSync(
    path.join(options.tmpRoot ?? os.tmpdir(), 'wcr-cue-self-test-'),
  );
  const logsDir = path.join(tempRoot, 'logs');
  const cuesDir = path.join(tempRoot, 'cues');
  fs.mkdirSync(logsDir, { recursive: true });

  try {
    const logFile = path.join(logsDir, testLogName(TEST_START));
    fs.writeFileSync(logFile, `${testLogLines().join('\n')}\n`, 'utf8');

    const identity = testIdentity();
    const service = new CueService({
      baseDir: cuesDir,
      settleMs: 0,
      parseTimeline: options.parseTimeline,
    });

    const record = await service.capturePull({
      identity,
      endMs: TEST_END,
      ownGuid: TEST_GUID,
      ownName: TEST_NAME,
      specId: 62,
      logsDir,
      knownOwnDeaths: [{ guid: TEST_GUID, name: TEST_NAME, timestamp: 5.7 }],
    });

    if (!record || record.logStatus !== 'complete') {
      return {
        ok: false,
        message: `Test log was pushed but capture failed: ${
          record?.timeline.error ?? 'record unavailable'
        }`,
        cards: [],
      };
    }

    const profileResult = service.saveProfile(TEST_GUID, 'Dwarf', TEST_NAME);
    if (!profileResult.ok) {
      return {
        ok: false,
        message: `Test log was captured but the test race profile failed: ${
          profileResult.error ?? 'unknown error'
        }`,
        cards: [],
      };
    }

    const latest = await service.getLatestPull();
    const card = latest.cards[0];
    if (
      latest.cards.length !== 1 ||
      card.finding !== 'recap' ||
      !card.recap ||
      card.recap.lethal.observed !== true ||
      card.recap.nextAction
    ) {
      return {
        ok: false,
        message: `Test log was captured but the expected death-recap card was not produced (got ${
          card ? card.finding : 'no cards'
        }).`,
        cards: latest.cards,
      };
    }

    return {
      ok: true,
      message:
        'Test log captured. Passed: death recap card produced from the recorded lethal hit.',
      cards: latest.cards,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Test log failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
      cards: [],
    };
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}
