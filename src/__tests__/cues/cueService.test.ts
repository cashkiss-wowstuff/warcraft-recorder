import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CueService } from 'main/cues/cueService';
import { buildAnnotationsFromRecord } from 'main/deaths/deathAnnotations';
import {
  BOSS,
  OWN,
  SPELL_BIG_HIT,
  SPELL_ICE_BLOCK,
  SPELL_OTHER_HIT,
  START,
  auraLine,
  castLine,
  diedLine,
  identity,
  makeRecord,
  spellDamage,
  timelineFromLines,
} from 'testFixtures/cueFixtures';
import type { PullIdentity, PullRecord, Timeline } from 'main/cues/types';
import { VideoCategory } from 'types/VideoCategory';

const EARLIER_START = START - 300_000;

function captureArgs(
  logsDir: string,
  id: PullIdentity = identity(),
  knownOwnDeaths = [{ guid: OWN, name: 'Norm', timestamp: 5.6 }],
) {
  return {
    identity: id,
    endMs: id.start + 60_000,
    ownGuid: OWN,
    ownName: 'Norm',
    specId: id.specId,
    logsDir,
    knownOwnDeaths,
  };
}

function earlierTimeline(id: PullIdentity): Timeline {
  return timelineFromLines(
    [
      castLine(
        5,
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        'SPELL_CAST_SUCCESS',
        0,
        id.start,
      ),
      auraLine(
        5,
        'SPELL_AURA_APPLIED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
        0,
        'Norm',
        id.start,
      ),
      spellDamage(
        7,
        BOSS,
        SPELL_OTHER_HIT,
        'Melee',
        20,
        80,
        100,
        0,
        OWN,
        0,
        id.start,
      ),
      castLine(
        9.8,
        BOSS,
        SPELL_BIG_HIT,
        'Big Hit',
        'SPELL_CAST_SUCCESS',
        0,
        id.start,
      ),
      spellDamage(
        10.1,
        BOSS,
        SPELL_BIG_HIT,
        'Big Hit',
        60,
        20,
        100,
        0,
        OWN,
        0,
        id.start,
      ),
    ],
    {
      id,
      specId: id.specId,
      startMs: id.start - 10_000,
      endMs: id.start + 60_000,
    },
  );
}

function currentTimeline(id: PullIdentity): Timeline {
  return timelineFromLines(
    [
      castLine(8, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
      spellDamage(10, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 60, 100),
      castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
      diedLine(17.2, OWN, 'Norm', '0', 50),
    ],
    {
      id,
      specId: id.specId,
      startMs: id.start - 10_000,
      endMs: id.start + 60_000,
    },
  );
}

function legacyPlanPath(baseDir: string, id: PullIdentity): string {
  const key = crypto
    .createHash('sha1')
    .update(`${id.playerGuid}|${id.encounterId}|${id.difficultyId}`)
    .digest('hex');
  return path.join(baseDir, 'plans', `${key}.json`);
}

function combatLogName(startMs: number): string {
  const d = new Date(startMs);
  const p = (value: number, size = 2) => String(value).padStart(size, '0');
  return `WoWCombatLog-${p(d.getMonth() + 1)}${p(d.getDate())}${p(
    d.getFullYear() % 100,
  )}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}

describe('cue service and shared death annotations', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-cues-'));
    fs.mkdirSync(path.join(tmp, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'logs', combatLogName(START)), '');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('captures complete evidence, always recaps even without a race profile, and updates the defensive evidence after saving the race', async () => {
    const pushed: string[] = [];
    const id = identity();
    const template = timelineFromLines(
      [
        castLine(2, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
        spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
        spellDamage(5.6, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 20),
        diedLine(5.6, OWN, 'Norm', '0', 50),
      ],
      { id, specId: 64, startMs: START - 10_000, endMs: START + 60_000 },
    );
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      push: (channel) => pushed.push(channel),
      parseTimeline: async () => template,
    });

    const record = await service.capturePull(
      captureArgs(path.join(tmp, 'logs'), id),
    );
    expect(record?.logStatus).toBe('complete');
    expect(pushed).toContain('cueUpdated');
    expect(pushed).toContain('cueGenerated');

    // Before a race is saved the recap is still produced; the kit is marked incomplete.
    const beforeRace = await service.getLatestPull();
    expect(beforeRace.cards).toHaveLength(1);
    const beforeCard = beforeRace.cards[0];
    expect(beforeCard.finding).toBe('recap');
    expect(beforeCard.findingLabel).toBe('Death recap');
    expect(beforeCard.primary).toBe('Big Hit -60');
    expect(beforeCard.recap?.lethal.observed).toBe(true);
    expect(beforeCard.recap?.notes).toContain(
      'Defensive list incomplete: character race is not set.',
    );
    expect(
      beforeCard.recap?.defensiveStates.some(
        (state) => state.abilityName === 'Stoneform',
      ),
    ).toBe(false);
    // No cast history for the other spec abilities means unknown, never "ready".
    const unknownBefore = beforeCard.recap!.defensiveStates.filter(
      (state) => state.state === 'unknown',
    );
    expect(unknownBefore.length).toBeGreaterThan(0);
    expect(beforeCard.recap?.nextAction).toBeUndefined();

    expect(service.saveProfile(OWN, 'Dwarf', 'Norm').ok).toBe(true);
    const afterRace = await service.getLatestPull();
    expect(afterRace.cards).toHaveLength(1);
    const card = afterRace.cards[0];
    expect(card.finding).toBe('recap');
    const stoneform = card.recap!.defensiveStates.find(
      (state) => state.abilityName === 'Stoneform',
    );
    expect(stoneform).toMatchObject({
      state: 'unknown',
      certainty: 'unknown',
      basis: 'none',
    });
    const iceBlock = card.recap!.defensiveStates.find(
      (state) => state.abilityName === 'Ice Block',
    );
    expect(iceBlock).toMatchObject({
      state: 'active',
      certainty: 'estimated',
      basis: 'cast',
    });

    const match = service.findRecordForVideo({
      category: VideoCategory.Raids,
      encounterID: id.encounterId,
      difficultyID: id.difficultyId,
      start: id.start,
      player: { _GUID: OWN },
    });
    expect(match?.pullKey).toBe(record?.pullKey);
    expect(
      service.attachVideoFromMetadata(id, 'pull.mp4', VideoCategory.Raids),
    ).toBe(true);
    expect((await service.getLatestPull()).videoName).toBe('pull.mp4');

    const latestRecord = (await service.getLatestPull()).record!;
    const storedCards = service.getCardsForRecord(latestRecord);
    expect(Array.isArray(storedCards)).toBe(true);
    const annotations = buildAnnotationsFromRecord(latestRecord, storedCards);
    expect(annotations.error).toBeUndefined();
    expect(annotations.deaths).toHaveLength(1);
    expect(annotations.deaths[0].isOwn).toBe(true);
    expect(annotations.deaths[0].timestamp).toBe(5.65);
    expect(annotations.deaths[0].killingBlow?.abilityName).toBe('Big Hit');
    expect(annotations.cues?.[0].finding).toBe('recap');
    // The detailed Deaths panel still receives the stored death evidence.
    expect(annotations.cues?.[0].timestamp).toBe(5.6);
    expect(pushed.length).toBeGreaterThanOrEqual(3);
  });

  it('uses retained earlier local pulls for one timing cue and ignores legacy saved plans without touching their files', async () => {
    const baseDir = path.join(tmp, 'cues');
    const id = identity();
    const logsDir = path.join(tmp, 'logs');
    const service = new CueService({
      baseDir,
      settleMs: 0,
      parseTimeline: async () => currentTimeline(id),
    });

    const earlierId: PullIdentity = { ...id, start: EARLIER_START };
    const earlierRecord: PullRecord = makeRecord(earlierTimeline(earlierId), {
      identity: earlierId,
    });
    service.store.writePull(earlierRecord);
    expect(service.saveProfile(OWN, 'Dwarf', 'Norm').ok).toBe(true);

    const planPath = legacyPlanPath(baseDir, id);
    fs.mkdirSync(path.dirname(planPath), { recursive: true });
    const planBytes = JSON.stringify(
      {
        version: 1,
        scope: {
          playerGuid: OWN,
          encounterId: id.encounterId,
          difficultyId: id.difficultyId,
        },
        nsrtText: 'NSRT: press Ice Block at 0:16. Never use Stoneform.',
        priorityText: 'Priority: Stoneform > Ice Block',
        reminders: [{ atSec: 16, text: 'Ice Block NOW' }],
        priority: [
          { abilityId: SPELL_ICE_BLOCK, abilityName: 'Ice Block', rank: 1 },
        ],
        updatedAt: START,
      },
      null,
      2,
    );
    fs.writeFileSync(planPath, planBytes, 'utf8');

    const record = await service.capturePull(captureArgs(logsDir, id));
    expect(record?.logStatus).toBe('complete');

    const latest = await service.getLatestPull();
    expect(latest.cards).toHaveLength(1);
    const card = latest.cards[0];
    expect(card.finding).toBe('timingCue');
    expect(card.findingLabel).toBe('Timing cue');
    const action = card.recap!.nextAction!;
    expect(action.abilityName).toBe('Ice Block');
    expect(action.shiftSec).toBe(2);
    expect(action.text).toBe(
      'You lived through this 1 pull ago. What changed? Delay Ice Block by 2s, or ask for an external to cover Big Hit.',
    );
    expect(action.evidence.coverageBasis).toBe('cast-duration');
    expect(action.evidence.occurrenceDamage).toBe(60);
    expect(action.evidence.earlierPullKey).toBe(earlierRecord.pullKey);
    expect(JSON.stringify(card)).not.toMatch(/NSRT|Priority|plan gap/i);

    // The saved plan bytes are untouched and the result does not change.
    expect(fs.readFileSync(planPath, 'utf8')).toBe(planBytes);
    expect((await service.getLatestPull()).cards).toEqual(latest.cards);
    // Restart prune keeps legacy plan files intact as well.
    await service.initialize();
    expect(fs.readFileSync(planPath, 'utf8')).toBe(planBytes);
  });

  it('keeps a missing-log pull as a fallback watch card and never invents defensive states', async () => {
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      parseTimeline: async () => {
        throw new Error('worker failed');
      },
    });
    const record = await service.capturePull(
      captureArgs(path.join(tmp, 'logs'), id),
    );
    expect(record?.logStatus).toBe('unavailable');
    const latest = await service.getLatestPull();
    expect(latest.cards).toHaveLength(1);
    expect(latest.cards[0].finding).toBe('watch');
    expect(latest.cards[0].watch).toBe(true);
    expect(latest.cards[0].fallback).toBe(true);
    expect(latest.cards[0].recap).toBeUndefined();
    expect(latest.cards[0].primary.toLowerCase()).toContain('log unavailable');
    expect(latest.cards[0].primary).toContain('~0:06');

    const annotations = buildAnnotationsFromRecord(record!, latest.cards);
    expect(annotations.error).toContain('worker failed');
    expect(annotations.deaths).toHaveLength(1);
  });

  it('distinguishes no own death on a readable log from a missing log', async () => {
    const pushed: string[] = [];
    const id = identity();
    const noDeath = timelineFromLines(
      [spellDamage(4, BOSS, SPELL_BIG_HIT, 'Big Hit', 40, 60, 100)],
      { id, specId: 64, startMs: START - 10_000, endMs: START + 60_000 },
    );
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      push: (channel) => pushed.push(channel),
      parseTimeline: async () => noDeath,
    });
    const record = await service.capturePull(
      captureArgs(path.join(tmp, 'logs'), id, []),
    );
    expect(record?.logStatus).toBe('complete');
    const latest = await service.getLatestPull();
    expect(latest.record?.logStatus).toBe('complete');
    expect(latest.cards).toEqual([]);
    expect(pushed).toContain('cueUpdated');
    expect(pushed).not.toContain('cueGenerated');

    // Missing log with no known own death also produces no watch card.
    const missing = new CueService({
      baseDir: path.join(tmp, 'cues-missing'),
      settleMs: 0,
      parseTimeline: async () => {
        throw new Error('worker failed');
      },
    });
    const missingRecord = await missing.capturePull(
      captureArgs(path.join(tmp, 'logs'), id, []),
    );
    expect(missingRecord?.logStatus).toBe('unavailable');
    expect((await missing.getLatestPull()).cards).toEqual([]);
  });

  it('returns cards for a usable pull even if no log file exists when expected and tags unavailable safely', async () => {
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      parseTimeline: async () => {
        throw new Error('worker should not run');
      },
    });
    const emptyLogs = path.join(tmp, 'no-logs');
    fs.mkdirSync(emptyLogs, { recursive: true });
    const record = await service.capturePull(captureArgs(emptyLogs, id));
    expect(record?.logStatus).toBe('unavailable');
    expect(record?.timeline.error).toContain('No local combat log file');
    const latest = await service.getLatestPull();
    expect(latest.cards).toHaveLength(1);
    expect(latest.cards[0].watch).toBe(true);
  });

  it('attaches an already saved video even when the log is unavailable', async () => {
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      parseTimeline: async () => {
        throw new Error('worker failed');
      },
      lookupSavedVideo: async () => ({
        videoName: 'wipe.mp4',
        category: VideoCategory.Raids,
      }),
    });
    const record = await service.capturePull(
      captureArgs(path.join(tmp, 'logs'), id),
    );
    expect(record?.logStatus).toBe('unavailable');
    expect(record?.videoName).toBe('wipe.mp4');
    expect((await service.getLatestPull()).videoName).toBe('wipe.mp4');
  });
});
