import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CueService } from 'main/cues/cueService';
import { buildAnnotationsFromRecord } from 'main/deaths/deathAnnotations';
import type { Occurrence, PullIdentity, Timeline } from 'main/cues/types';
import { VideoCategory } from 'types/VideoCategory';

const START = new Date(2026, 11, 22, 20, 0, 0).getTime();
const OWN = 'Player-1-00000001';

function identity(): PullIdentity {
  return {
    playerGuid: OWN,
    encounterId: 3421,
    difficultyId: 16,
    start: START,
    encounterName: 'The Twin Fangs',
    playerName: 'Normpabo',
    specId: 64,
    characterName: 'Normpabo',
  };
}

function timelineFor(id: PullIdentity): Timeline {
  const tick = {
    ts: START + 5_500,
    at: 5.5,
    sourceGuid: 'Creature-0-1-1-1-1-0000000001',
    sourceName: 'Boss',
    targetGuid: OWN,
    targetName: 'Normpabo',
    abilityId: 1304424,
    abilityName: 'Extinguish',
    amount: 100_000,
    overkill: 20_000,
    hpAfter: -20_000,
    maxHp: 100_000,
    hpBefore: 80_000,
    school: 4,
    isOwn: true,
  };
  const occurrence: Occurrence = {
    key: 'Creature-0-1-1-1-1-0000000001:1304424:5300',
    spellId: 1304424,
    abilityName: 'Extinguish',
    sourceGuid: 'Creature-0-1-1-1-1-0000000001',
    sourceName: 'Boss',
    startAt: 5.3,
    endAt: 5.5,
    ticks: [tick],
    burst: true,
    background: false,
  };
  return {
    identity: id,
    windowStartMs: START - 10_000,
    windowEndMs: START + 63_000,
    ownGuid: OWN,
    ownName: 'Normpabo',
    specId: 64,
    equippedItemIds: [],
    damage: [tick],
    heals: [],
    absorbs: [],
    misses: [],
    auras: [],
    casts: [],
    deaths: [
      {
        ts: START + 5_600,
        at: 5.6,
        guid: OWN,
        name: 'Normpabo',
        isOwn: true,
        killingBlow: {
          abilityId: 1304424,
          abilityName: 'Extinguish',
          amount: 100_000,
          overkill: 20_000,
          hpAfter: 0,
          maxHp: 100_000,
          sourceGuid: 'Creature-0-1-1-1-1-0000000001',
          sourceName: 'Boss',
          ts: START + 5_600,
          at: 5.6,
        },
        hpBefore: 80_000,
        maxHp: 100_000,
      },
    ],
    occurrences: [occurrence],
  };
}

describe('cue service and shared death annotations', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-cues-'));
    fs.mkdirSync(path.join(tmp, 'logs'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'logs', 'WoWCombatLog-122226_195000.txt'),
      '',
    );
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('captures complete evidence, gates missing race, then derives and attaches once race is saved', async () => {
    const pushed: string[] = [];
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      push: (channel) => pushed.push(channel),
      parseTimeline: async (request) => timelineFor(request.identity),
    });

    const record = await service.capturePull({
      identity: id,
      endMs: START + 60_000,
      ownGuid: OWN,
      ownName: 'Normpabo',
      specId: 64,
      logsDir: path.join(tmp, 'logs'),
      knownOwnDeaths: [{ guid: OWN, name: 'Normpabo', timestamp: 5.6 }],
    });
    expect(record?.logStatus).toBe('complete');
    expect(pushed).toContain('cueUpdated');

    const gated = await service.getLatestPull();
    expect(gated.cards).toHaveLength(1);
    expect(gated.cards[0].finding).toBe('watch');
    expect(gated.cards[0].defaultButton).toBeUndefined();

    expect(service.saveProfile(OWN, 'Dwarf', 'Normpabo').ok).toBe(true);
    const diagnosed = await service.getLatestPull();
    expect(diagnosed.cards).toHaveLength(1);
    expect(diagnosed.cards[0].finding).toBe('missedCover');
    expect(diagnosed.cards[0].primary).toContain('Extinguish');
    expect(diagnosed.cards[0].defaultButton).toBeDefined();

    const match = service.findRecordForVideo({
      category: VideoCategory.Raids,
      encounterID: 3421,
      difficultyID: 16,
      start: START,
      player: { _GUID: OWN },
    });
    expect(match?.pullKey).toBe(record?.pullKey);
    expect(
      service.attachVideoFromMetadata(id, 'pull.mp4', VideoCategory.Raids),
    ).toBe(true);
    expect((await service.getLatestPull()).videoName).toBe('pull.mp4');

    const latestRecord = (await service.getLatestPull()).record!;
    const stored = service.getCardsForRecord(latestRecord);
    const annotations = buildAnnotationsFromRecord(latestRecord, stored.cards);
    expect(annotations.error).toBeUndefined();
    expect(annotations.deaths).toHaveLength(1);
    expect(annotations.deaths[0].isOwn).toBe(true);
    expect(annotations.deaths[0].timestamp).toBe(5.6);
    expect(annotations.deaths[0].killingBlow?.abilityName).toBe('Extinguish');
    expect(annotations.cues?.[0].finding).toBe('missedCover');
    expect(pushed.length).toBeGreaterThanOrEqual(3);
  });

  it('records not-helpful feedback, retires the rejected finding, and re-evaluates to the next supported cue', async () => {
    const pushed: string[] = [];
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      push: (channel) => pushed.push(channel),
      parseTimeline: async (request) => timelineFor(request.identity),
    });
    const record = await service.capturePull({
      identity: id,
      endMs: START + 60_000,
      ownGuid: OWN,
      ownName: 'Normpabo',
      specId: 64,
      logsDir: path.join(tmp, 'logs'),
      knownOwnDeaths: [{ guid: OWN, name: 'Normpabo', timestamp: 5.6 }],
    });
    expect(service.saveProfile(OWN, 'Dwarf', 'Normpabo').ok).toBe(true);
    const diagnosed = await service.getLatestPull();
    expect(diagnosed.cards[0].finding).toBe('missedCover');
    expect(diagnosed.cards[0].killingBlowId).toBe(1304424);
    expect(diagnosed.cards[0].killingBlowName).toBe('Extinguish');
    expect(diagnosed.cards[0].availableDefensives.length).toBeGreaterThan(0);

    expect(service.recordCueFeedback(record!.pullKey, 'missing-card')).toEqual({
      ok: false,
      error: 'Cue card not found.',
    });
    expect(
      service.recordCueFeedback('missing-pull', diagnosed.cards[0].id),
    ).toEqual({ ok: false, error: 'Pull record not found.' });

    const pushedBefore = pushed.length;
    const feedback = service.recordCueFeedback(
      record!.pullKey,
      diagnosed.cards[0].id,
    );
    expect(feedback).toEqual({ ok: true });
    expect(pushed.length).toBe(pushedBefore + 1);
    expect(pushed[pushed.length - 1]).toBe('cueUpdated');

    const reEvaluated = await service.getLatestPull();
    expect(reEvaluated.cards).toHaveLength(1);
    expect(reEvaluated.cards[0].finding).toBe('damageSequence');
    expect(reEvaluated.cards[0].findingLabel).toBe('Damage sequence');
    expect(reEvaluated.cards[0].defaultButton).toBeUndefined();
    expect(reEvaluated.cards[0].availableDefensives.length).toBeGreaterThan(0);

    expect(
      service.recordCueFeedback(record!.pullKey, reEvaluated.cards[0].id),
    ).toEqual({ ok: true });
    const nextCue = await service.getLatestPull();
    expect(nextCue.cards).toHaveLength(1);
    expect(nextCue.cards[0].finding).toBe('watch');
    expect(nextCue.cards[0].defaultButton).toBeUndefined();
    expect(service.getCardsForRecord(record!).warnings).toEqual([]);
    expect(service.store.readFeedback()).toHaveLength(2);
  });

  it('stores unavailable pulls without inventing coverage and keeps fallback cards', async () => {
    const id = identity();
    const service = new CueService({
      baseDir: path.join(tmp, 'cues'),
      settleMs: 0,
      parseTimeline: async () => {
        throw new Error('worker failed');
      },
    });
    const record = await service.capturePull({
      identity: id,
      endMs: START + 60_000,
      ownGuid: OWN,
      ownName: 'Normpabo',
      specId: 64,
      logsDir: path.join(tmp, 'logs'),
      knownOwnDeaths: [{ guid: OWN, name: 'Normpabo', timestamp: 5.6 }],
    });
    expect(record?.logStatus).toBe('unavailable');
    const latest = await service.getLatestPull();
    expect(latest.cards).toHaveLength(1);
    expect(latest.cards[0].watch).toBe(true);
    expect(latest.cards[0].defaultButton).toBeUndefined();
    expect(latest.cards[0].primary.toLowerCase()).toContain('log');

    const annotations = buildAnnotationsFromRecord(record!, latest.cards);
    expect(annotations.error).toContain('worker failed');
    expect(annotations.deaths).toHaveLength(1);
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
    const record = await service.capturePull({
      identity: id,
      endMs: START + 60_000,
      ownGuid: OWN,
      ownName: 'Normpabo',
      specId: 64,
      logsDir: path.join(tmp, 'logs'),
      knownOwnDeaths: [{ guid: OWN, name: 'Normpabo', timestamp: 5.6 }],
    });
    expect(record?.logStatus).toBe('unavailable');
    expect(record?.videoName).toBe('wipe.mp4');
    expect((await service.getLatestPull()).videoName).toBe('wipe.mp4');
  });
});
