import fs from 'fs';
import os from 'os';
import path from 'path';
import { runCueSelfTest } from 'main/cues/cueSelfTest';
import { readPullWindowLines } from 'main/cues/logWindow';
import { parseTimelineFromLines } from 'main/cues/timeline';
import type { TimelineParser } from 'main/cues/cueService';
import type { CueParseRequest } from 'main/cues/types';

const TEST_START = new Date(2026, 11, 22, 20, 0, 0).getTime();
const SENTINEL = 'unrelated-sentinel.txt';
const REAL_WRITE_FILE = fs.writeFileSync;
const capturedRequests: Array<{
  request: CueParseRequest;
  logExisted: boolean;
}> = [];
const tempRoots: string[] = [];

const injectedParser: TimelineParser = async (request) => {
  capturedRequests.push({
    request,
    logExisted: fs.existsSync(request.logFile),
  });
  const lines = await readPullWindowLines(request.logFile, request.window);
  return parseTimelineFromLines({
    identity: request.identity,
    window: request.window,
    ownGuid: request.ownGuid,
    ownName: request.ownName,
    specId: request.specId,
    equippedItemIds: request.equippedItemIds,
    lines,
  });
};

function makeTempRoot(): string {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-self-test-'));
  fs.writeFileSync(path.join(tmpRoot, SENTINEL), 'keep me', 'utf8');
  tempRoots.push(tmpRoot);
  return tmpRoot;
}

function expectCleanTempRoot(tmpRoot: string): void {
  expect(fs.readdirSync(tmpRoot)).toEqual([SENTINEL]);
  expect(fs.readFileSync(path.join(tmpRoot, SENTINEL), 'utf8')).toBe('keep me');
}

function failWriteUnder(fragment: string, message: string): void {
  jest.spyOn(fs, 'writeFileSync').mockImplementation((file, data, options) => {
    if (String(file).includes(fragment)) {
      throw new Error(message);
    }
    REAL_WRITE_FILE(file, data, options);
  });
}

beforeEach(() => {
  capturedRequests.length = 0;
});

afterEach(() => {
  jest.restoreAllMocks();
  for (const tmpRoot of tempRoots.splice(0)) {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
  capturedRequests.length = 0;
});

describe('cue self-test', () => {
  it('captures a generated test log through the real path and returns a death recap card', async () => {
    const tmpRoot = makeTempRoot();
    const result = await runCueSelfTest({
      parseTimeline: injectedParser,
      tmpRoot,
    });

    expect(result.ok).toBe(true);
    expect(result.message).toBe(
      'Test log captured. Passed: death recap card produced from the recorded lethal hit.',
    );
    expect(capturedRequests).toHaveLength(1);
    const [{ request, logExisted }] = capturedRequests;
    expect(logExisted).toBe(true);
    expect(path.basename(request.logFile)).toBe(
      'WoWCombatLog-122226_200000.txt',
    );
    const requestLogsDir = path.dirname(request.logFile);
    expect(path.basename(requestLogsDir)).toBe('logs');
    expect(path.basename(path.dirname(requestLogsDir))).toMatch(
      /^wcr-cue-self-test-/,
    );
    expect(path.dirname(path.dirname(requestLogsDir))).toBe(tmpRoot);
    expect(request.identity).toEqual({
      playerGuid: 'Player-1-CUETEST',
      encounterId: 3421,
      difficultyId: 16,
      start: TEST_START,
      encounterName: 'Cue Test Dummy',
      playerName: 'Testmage',
      specId: 62,
      characterName: 'Testmage',
    });
    expect(request.window).toEqual({
      windowStartMs: TEST_START - 10_000,
      windowEndMs: TEST_START + 63_000,
    });
    expect(request.ownGuid).toBe('Player-1-CUETEST');
    expect(request.ownName).toBe('Testmage');
    expect(request.specId).toBe(62);

    expect(result.cards).toHaveLength(1);
    const [card] = result.cards;
    expect(card.isOwn).toBe(true);
    expect(card.guid).toBe('Player-1-CUETEST');
    // The fixture's lethal line is stamped at 6.2s (5.6s plus 600ms), so the 5.7s death matches the 5s hit.
    expect(card.timestamp).toBe(5);
    expect(card.killingBlowId).toBe(900001);
    expect(card.finding).toBe('recap');
    expect(card.findingLabel).toBe('Death recap');
    expect(card.repeat).toBe(false);
    expect(card.recap?.lethal.observed).toBe(true);
    expect(card.recap?.lethal.abilityId).toBe(900001);
    expect(card.recap?.lethal.abilityName).toBe('Test Hit');
    expect(card.recap?.lethal.amount).toBe(60);
    expect(card.recap?.nextAction).toBeUndefined();
    expect(card.recap?.defensiveStates).toContainEqual({
      abilityId: 20594,
      abilityName: 'Stoneform',
      cooldownSec: 120,
      state: 'unknown',
      certainty: 'unknown',
      basis: 'none',
      text: 'Stoneform: unknown (no cast or aura logged in the window).',
    });
    expect(card.recap?.notes).toEqual([]);
    expect(card.primary).toBe('Test Hit -60');
    expect(card.primary).not.toMatch(/killed you|Plan gap|first pull|HP /i);
    expectCleanTempRoot(tmpRoot);
  });

  it('returns a failed result and no fabricated card when the parse fails', async () => {
    const tmpRoot = makeTempRoot();
    const result = await runCueSelfTest({
      parseTimeline: async () => {
        throw new Error('synthetic parse failure');
      },
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe(
      'Test log was pushed but capture failed: synthetic parse failure',
    );
    expect(result.cards).toEqual([]);
    expectCleanTempRoot(tmpRoot);
  });

  it('returns a failed result and no fabricated card when the parser resolves a timeline error', async () => {
    const tmpRoot = makeTempRoot();
    const result = await runCueSelfTest({
      parseTimeline: async (request) => ({
        ...(await injectedParser(request)),
        error: 'synthetic parser error',
      }),
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe(
      'Test log was pushed but capture failed: synthetic parser error',
    );
    expect(result.cards).toEqual([]);
    expect(capturedRequests).toHaveLength(1);
    expectCleanTempRoot(tmpRoot);
  });

  it('returns a failed result when the captured timeline produces no recap card', async () => {
    const tmpRoot = makeTempRoot();
    const result = await runCueSelfTest({
      parseTimeline: async (request) => ({
        ...(await injectedParser(request)),
        deaths: [],
      }),
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe(
      'Test log was captured but the expected death-recap card was not produced (got no cards).',
    );
    expect(result.cards).toEqual([]);
    expectCleanTempRoot(tmpRoot);
  });

  it('returns a failed result when the produced card is not an observed death recap', async () => {
    const tmpRoot = makeTempRoot();
    const result = await runCueSelfTest({
      parseTimeline: async (request) => {
        const timeline = await injectedParser(request);
        return {
          ...timeline,
          deaths: timeline.deaths.map((death) => ({
            ...death,
            killingBlow: undefined,
          })),
        };
      },
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe(
      'Test log was captured but the expected death-recap card was not produced (got recap).',
    );
    expect(result.cards).toHaveLength(1);
    expect(result.cards[0]).toMatchObject({
      finding: 'recap',
      recap: { lethal: { observed: false } },
    });
    expectCleanTempRoot(tmpRoot);
  });

  it('returns a failed result when saving the Dwarf test profile fails', async () => {
    const tmpRoot = makeTempRoot();
    failWriteUnder(
      `${path.sep}profiles${path.sep}`,
      'synthetic profile write failure',
    );
    const result = await runCueSelfTest({
      parseTimeline: injectedParser,
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe(
      'Test log was captured but the test race profile failed: synthetic profile write failure',
    );
    expect(result.cards).toEqual([]);
    expectCleanTempRoot(tmpRoot);
  });

  it('cleans up the generated child when writing the test log fails before capture', async () => {
    const tmpRoot = makeTempRoot();
    failWriteUnder(`${path.sep}logs${path.sep}`, 'synthetic log write failure');
    const result = await runCueSelfTest({
      parseTimeline: injectedParser,
      tmpRoot,
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe('Test log failed: synthetic log write failure');
    expect(result.cards).toEqual([]);
    expect(capturedRequests).toEqual([]);
    expectCleanTempRoot(tmpRoot);
  });

  it('uses os.tmpdir() and removes its generated child when tmpRoot is omitted', async () => {
    const controlledRoot = makeTempRoot();
    const tmpdirSpy = jest.spyOn(os, 'tmpdir').mockReturnValue(controlledRoot);
    let generatedChild = '';
    const result = await runCueSelfTest({
      parseTimeline: async (request) => {
        generatedChild = path.dirname(path.dirname(request.logFile));
        return injectedParser(request);
      },
    });

    expect(tmpdirSpy).toHaveBeenCalledTimes(1);
    expect(path.dirname(generatedChild)).toBe(controlledRoot);
    expect(path.basename(generatedChild)).toMatch(/^wcr-cue-self-test-/);
    expect(fs.existsSync(generatedChild)).toBe(false);
    expect(result.ok).toBe(true);
    expect(result.cards).toHaveLength(1);
    expectCleanTempRoot(controlledRoot);
  });
});
