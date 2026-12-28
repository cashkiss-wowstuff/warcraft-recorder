import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CueStore, pullKeyFor, samePullIdentity } from 'main/cues/cueStore';
import { VideoCategory } from 'types/VideoCategory';
import {
  OWN,
  START,
  identity,
  makeRecord,
  makeTimeline,
} from 'testFixtures/cueFixtures';

function tempStore(): { dir: string; store: CueStore } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-cuestore-'));
  return { dir, store: new CueStore(dir) };
}

function recordAt(
  secOffset: number,
  overrides: Parameters<typeof identity>[0] = {},
) {
  const id = identity({ start: START + secOffset * 1000, ...overrides });
  const timeline = makeTimeline({ identity: id });
  return makeRecord(timeline, { identity: id });
}

describe('CueStore persistence and lookup', () => {
  it('rebuilds a corrupt or missing index from valid pull files and skips corrupt pulls', () => {
    const { dir, store } = tempStore();
    try {
      const p1 = recordAt(10);
      const p2 = recordAt(20);
      store.writePull(p1);
      store.writePull(p2);
      expect(store.readIndex().pulls.map((e) => e.pullKey)).toEqual([
        p1.pullKey,
        p2.pullKey,
      ]);

      // Corrupt index plus junk pull files.
      fs.writeFileSync(store.indexPath, '{broken json', 'utf8');
      fs.mkdirSync(store.pullsDir, { recursive: true });
      fs.writeFileSync(
        path.join(store.pullsDir, 'junk.json'),
        JSON.stringify({ version: 99, pullKey: 'junk' }),
        'utf8',
      );
      const rebuilt = store.readIndex();
      expect(rebuilt.pulls.map((e) => e.pullKey)).toEqual([
        p1.pullKey,
        p2.pullKey,
      ]);
      expect(rebuilt.latestPullKey).toBe(p2.pullKey);
      expect(JSON.parse(fs.readFileSync(store.indexPath, 'utf8'))).toEqual(
        rebuilt,
      );

      // Index that references a missing file also rebuilds.
      fs.writeFileSync(
        store.indexPath,
        JSON.stringify({
          version: 1,
          pulls: [
            {
              pullKey: 'missing',
              start: 1,
              playerGuid: OWN,
              encounterId: 1,
              difficultyId: 0,
            },
          ],
          updatedAt: 0,
        }),
        'utf8',
      );
      expect(store.readIndex().pulls.map((e) => e.pullKey)).toEqual([
        p1.pullKey,
        p2.pullKey,
      ]);
      expect(store.readAllPulls().map((r) => r.pullKey)).toEqual([
        p1.pullKey,
        p2.pullKey,
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('finds the latest pull, exact identity, and the previous pull only in the same scope', () => {
    const { dir, store } = tempStore();
    try {
      const a1 = recordAt(10);
      const a2 = recordAt(20);
      const a3 = recordAt(30);
      const b1 = recordAt(40, { playerGuid: 'Player-1-other0000' });
      const aLaterOtherDifficulty = recordAt(50, { difficultyId: 17 });
      for (const record of [a1, a2, a3, b1, aLaterOtherDifficulty]) {
        store.writePull(record);
      }

      expect(store.getLatestRecord()?.pullKey).toBe(
        aLaterOtherDifficulty.pullKey,
      );
      expect(store.findPreviousPull(a2.identity)?.pullKey).toBe(a1.pullKey);
      expect(store.findPreviousPull(a3.identity)?.pullKey).toBe(a2.pullKey);
      expect(store.findPreviousPull(a1.identity)).toBeUndefined();
      expect(store.findPreviousPull(b1.identity)).toBeUndefined();
      expect(
        store.findPreviousPull(aLaterOtherDifficulty.identity),
      ).toBeUndefined();

      const lookalike = {
        ...a3.identity,
        characterName: 'Renamed',
        playerName: 'Other',
      };
      expect(samePullIdentity(a3.identity, lookalike)).toBe(true);
      expect(store.findRecordByIdentity(lookalike)?.pullKey).toBe(a3.pullKey);
      expect(
        store.findRecordByIdentity({
          ...a3.identity,
          start: a3.identity.start + 1,
        }),
      ).toBeUndefined();
      expect(pullKeyFor(a3.identity)).toBe(a3.pullKey);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('attaches and detaches videos idempotently in either order', () => {
    const { dir, store } = tempStore();
    try {
      const record = recordAt(10);
      // Video can be processed before the pull record exists.
      expect(
        store.attachVideo(record.identity, 'early.mp4', VideoCategory.Raids),
      ).toEqual({ attached: false });
      expect(store.readPull(record.pullKey)).toBeUndefined();

      store.writePull(record);
      const first = store.attachVideo(
        record.identity,
        'pull.mp4',
        VideoCategory.Raids,
      );
      expect(first).toEqual({ attached: true, pullKey: record.pullKey });
      const attached = store.readPull(record.pullKey)!;
      expect(attached.videoName).toBe('pull.mp4');
      expect(attached.videoCategory).toBe(VideoCategory.Raids);
      expect(typeof attached.attachedAt).toBe('number');

      const second = store.attachVideo(
        record.identity,
        'pull.mp4',
        VideoCategory.Raids,
      );
      expect(second).toEqual({ attached: true, pullKey: record.pullKey });
      expect(store.readPull(record.pullKey)!.updatedAt).toBe(
        attached.updatedAt,
      );

      store.attachVideo(record.identity, 'other.mp4', VideoCategory.Raids);
      expect(store.readPull(record.pullKey)!.videoName).toBe('other.mp4');

      expect(store.detachVideoByName('other.mp4')).toBe(true);
      const detached = store.readPull(record.pullKey)!;
      expect(detached.videoName).toBeUndefined();
      expect(detached.videoCategory).toBeUndefined();
      expect(detached.attachedAt).toBeUndefined();
      expect(store.detachVideoByName('other.mp4')).toBe(false);
      expect(store.detachVideoByName('')).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists race profiles normalized and fails closed on bad input', () => {
    const { dir, store } = tempStore();
    try {
      expect(store.getProfile(OWN)).toBeUndefined();
      const profile = store.saveProfile(OWN, ' dark  iron-dwarf ', 'Norm');
      expect(profile).toMatchObject({
        version: 1,
        playerGuid: OWN,
        characterName: 'Norm',
        race: 'Dark Iron Dwarf',
      });
      expect(store.getProfile(OWN)).toEqual(profile);
      expect(store.saveProfile(OWN, 'Dwarf').characterName).toBe('Norm');
      expect(store.saveProfile(OWN, 'Dwarf').race).toBe('Dwarf');
      expect(store.saveProfile(OWN, 'mystery race').race).toBe('mystery race');
      expect(() => store.saveProfile('', 'Dwarf')).toThrow(
        'Character GUID is required',
      );
      expect(() => store.saveProfile(OWN, '  ')).toThrow(
        'Unknown character race',
      );
      expect(store.getProfile('')).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not touch saved plan, settings, or feedback files', () => {
    const { dir, store } = tempStore();
    try {
      const plansDir = path.join(dir, 'plans');
      fs.mkdirSync(plansDir, { recursive: true });
      const planFile = path.join(plansDir, 'legacy-plan.json');
      const contents = JSON.stringify({
        version: 1,
        scope: { playerGuid: OWN, encounterId: 3421, difficultyId: 16 },
        nsrtText: 'time:2;tag:Norm;spellID:45438',
        priorityText: '900001',
        updatedAt: 123,
      });
      fs.writeFileSync(planFile, contents, 'utf8');
      fs.writeFileSync(path.join(dir, 'settings.json'), '{not json', 'utf8');
      fs.writeFileSync(path.join(dir, 'feedback.json'), '[]', 'utf8');

      store.writePull(recordAt(10));
      store.pruneOnStartup();

      expect(fs.readFileSync(planFile, 'utf8')).toBe(contents);
      expect(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).toBe(
        '{not json',
      );
      expect(fs.readFileSync(path.join(dir, 'feedback.json'), 'utf8')).toBe(
        '[]',
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('prunes startup records while keeping attached videos, newest overall, and latest two per scope', () => {
    const { dir, store } = tempStore();
    try {
      const a1 = recordAt(10, { encounterId: 100 });
      const a2 = recordAt(20, { encounterId: 100 });
      const a3 = recordAt(30, { encounterId: 100 });
      const a4 = recordAt(100, { encounterId: 100 });
      const b1 = recordAt(40, { encounterId: 200 });
      const b2 = recordAt(50, { encounterId: 200 });
      const b3 = recordAt(60, { encounterId: 200 });
      for (const record of [a1, a2, a3, a4, b1, b2, b3]) {
        store.writePull(record);
      }
      store.attachVideo(a1.identity, 'keep-attached.mp4', VideoCategory.Raids);
      // Attach b3 too so its record remains attached; b2 newest-two still kept.
      store.attachVideo(b3.identity, 'latest-b.mp4', VideoCategory.Raids);

      const removed = store.pruneOnStartup();
      expect(removed.sort()).toEqual([a2.pullKey, b1.pullKey].sort());
      expect(store.readPull(a2.pullKey)).toBeUndefined();
      expect(store.readPull(b1.pullKey)).toBeUndefined();
      expect(
        store
          .readAllPulls()
          .map((r) => r.pullKey)
          .sort(),
      ).toEqual(
        [a1.pullKey, a3.pullKey, a4.pullKey, b2.pullKey, b3.pullKey].sort(),
      );
      expect(store.readPull(a1.pullKey)?.videoName).toBe('keep-attached.mp4');
      expect(store.readIndex().pulls).toHaveLength(5);
      expect(store.pruneOnStartup()).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
