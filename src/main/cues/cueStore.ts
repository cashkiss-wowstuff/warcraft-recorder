import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { VideoCategory } from '../../types/VideoCategory';
import {
  DEFAULT_CATALOG,
  getCatalogRace,
  normalizeRaceName,
} from './kitCatalog';
import type {
  AttachVideoResult,
  CharacterProfile,
  PullIdentity,
  PullRecord,
} from './types';

export type CueIndexEntry = {
  pullKey: string;
  start: number;
  playerGuid: string;
  encounterId: number;
  difficultyId: number;
};

export type CueIndexFile = {
  version: 1;
  pulls: CueIndexEntry[];
  latestPullKey?: string;
  updatedAt: number;
};

export function pullKeyFor(identity: PullIdentity): string {
  return crypto
    .createHash('sha1')
    .update(
      `${identity.playerGuid}|${identity.encounterId}|${identity.difficultyId}|${identity.start}`,
      'utf8',
    )
    .digest('hex');
}

export function samePullIdentity(a: PullIdentity, b: PullIdentity): boolean {
  return (
    a.playerGuid === b.playerGuid &&
    a.encounterId === b.encounterId &&
    a.difficultyId === b.difficultyId &&
    a.start === b.start
  );
}

function safeFilePart(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_');
}

function readJson<T>(file: string): T | undefined {
  try {
    if (!fs.existsSync(file)) {
      return undefined;
    }
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch (error) {
    try {
      if (fs.existsSync(tmp)) {
        fs.unlinkSync(tmp);
      }
    } catch {
      // ignore cleanup errors
    }
    throw error;
  }
}

function validRecord(value: unknown): value is PullRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const r = value as Partial<PullRecord>;
  return (
    r.version === 1 &&
    Boolean(r.pullKey) &&
    Boolean(r.identity) &&
    typeof r.identity?.playerGuid === 'string' &&
    typeof r.identity?.encounterId === 'number' &&
    typeof r.identity?.difficultyId === 'number' &&
    typeof r.identity?.start === 'number' &&
    Boolean(r.timeline) &&
    (r.logStatus === 'complete' || r.logStatus === 'unavailable')
  );
}

export class CueStore {
  readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
  }

  get pullsDir(): string {
    return path.join(this.baseDir, 'pulls');
  }

  get profilesDir(): string {
    return path.join(this.baseDir, 'profiles');
  }

  get indexPath(): string {
    return path.join(this.baseDir, 'index.json');
  }

  pullPath(pullKey: string): string {
    return path.join(this.pullsDir, `${pullKey}.json`);
  }

  readPull(pullKey: string): PullRecord | undefined {
    const value = readJson<unknown>(this.pullPath(pullKey));
    return validRecord(value) ? value : undefined;
  }

  /** Read all valid pull files from disk, sorted by start ascending. */
  readAllPulls(): PullRecord[] {
    if (!fs.existsSync(this.pullsDir)) {
      return [];
    }
    const files = fs
      .readdirSync(this.pullsDir)
      .filter((f) => f.endsWith('.json'));
    const records: PullRecord[] = [];
    for (const file of files) {
      const value = readJson<unknown>(path.join(this.pullsDir, file));
      if (validRecord(value)) {
        records.push(value);
      }
    }
    records.sort(
      (a, b) =>
        a.identity.start - b.identity.start ||
        a.pullKey.localeCompare(b.pullKey),
    );
    return records;
  }

  /** Rebuild a missing or corrupt index from the pull files. */
  readIndex(): CueIndexFile {
    const existing = readJson<CueIndexFile>(this.indexPath);
    if (existing && existing.version === 1 && Array.isArray(existing.pulls)) {
      // Verify every referenced pull exists; otherwise rebuild.
      const allExist = existing.pulls.every(
        (p) => Boolean(p?.pullKey) && fs.existsSync(this.pullPath(p.pullKey)),
      );
      if (allExist) {
        return existing;
      }
    }
    const pulls = this.readAllPulls();
    const entries: CueIndexEntry[] = pulls.map((r) => ({
      pullKey: r.pullKey,
      start: r.identity.start,
      playerGuid: r.identity.playerGuid,
      encounterId: r.identity.encounterId,
      difficultyId: r.identity.difficultyId,
    }));
    entries.sort(
      (a, b) => a.start - b.start || a.pullKey.localeCompare(b.pullKey),
    );
    const newest = entries[entries.length - 1];
    const rebuilt: CueIndexFile = {
      version: 1,
      pulls: entries,
      latestPullKey: newest?.pullKey,
      updatedAt: Date.now(),
    };
    try {
      writeJsonAtomic(this.indexPath, rebuilt);
    } catch {
      // Index is a cache; reads still work if it cannot be written.
    }
    return rebuilt;
  }

  private writeIndexFromRecords(records: PullRecord[]): CueIndexFile {
    const sorted = [...records].sort(
      (a, b) =>
        a.identity.start - b.identity.start ||
        a.pullKey.localeCompare(b.pullKey),
    );
    const newest = sorted[sorted.length - 1];
    const index: CueIndexFile = {
      version: 1,
      pulls: sorted.map((r) => ({
        pullKey: r.pullKey,
        start: r.identity.start,
        playerGuid: r.identity.playerGuid,
        encounterId: r.identity.encounterId,
        difficultyId: r.identity.difficultyId,
      })),
      latestPullKey: newest?.pullKey,
      updatedAt: Date.now(),
    };
    writeJsonAtomic(this.indexPath, index);
    return index;
  }

  writePull(record: PullRecord): PullRecord {
    writeJsonAtomic(this.pullPath(record.pullKey), record);
    const records = this.readAllPulls();
    this.writeIndexFromRecords(records);
    return record;
  }

  getLatestRecord(): PullRecord | undefined {
    const records = this.readAllPulls();
    if (records.length === 0) {
      return undefined;
    }
    return records[records.length - 1];
  }

  findRecordByIdentity(identity: PullIdentity): PullRecord | undefined {
    const key = pullKeyFor(identity);
    const direct = this.readPull(key);
    if (direct && samePullIdentity(direct.identity, identity)) {
      return direct;
    }
    return this.readAllPulls().find((r) =>
      samePullIdentity(r.identity, identity),
    );
  }

  /** Newest retained pull strictly earlier than `identity` in the same scope. */
  findPreviousPull(identity: PullIdentity): PullRecord | undefined {
    return this.readAllPulls()
      .filter(
        (r) =>
          r.identity.playerGuid === identity.playerGuid &&
          r.identity.encounterId === identity.encounterId &&
          r.identity.difficultyId === identity.difficultyId &&
          r.identity.start < identity.start,
      )
      .sort(
        (a, b) =>
          b.identity.start - a.identity.start ||
          b.pullKey.localeCompare(a.pullKey),
      )[0];
  }

  attachVideo(
    identity: PullIdentity,
    videoName: string,
    category: VideoCategory,
  ): AttachVideoResult {
    const record = this.findRecordByIdentity(identity);
    if (!record) {
      return { attached: false };
    }
    if (
      record.videoName === videoName &&
      record.videoCategory === category &&
      record.attachedAt !== undefined
    ) {
      return { attached: true, pullKey: record.pullKey };
    }
    const updated: PullRecord = {
      ...record,
      videoName,
      videoCategory: category,
      attachedAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.writePull(updated);
    return { attached: true, pullKey: record.pullKey };
  }

  /** Remove the video attachment from records referencing a deleted video. */
  detachVideoByName(videoName: string): boolean {
    if (!videoName) {
      return false;
    }
    let changed = false;
    for (const record of this.readAllPulls()) {
      if (record.videoName !== videoName) {
        continue;
      }
      const updated: PullRecord = {
        ...record,
        videoName: undefined,
        videoCategory: undefined,
        attachedAt: undefined,
        updatedAt: Date.now(),
      };
      this.writePull(updated);
      changed = true;
    }
    return changed;
  }

  profilePath(playerGuid: string): string {
    return path.join(this.profilesDir, `${safeFilePart(playerGuid)}.json`);
  }

  getProfile(playerGuid: string): CharacterProfile | undefined {
    if (!playerGuid) {
      return undefined;
    }
    const value = readJson<Partial<CharacterProfile>>(
      this.profilePath(playerGuid),
    );
    if (
      !value ||
      value.version !== 1 ||
      value.playerGuid !== playerGuid ||
      typeof value.race !== 'string' ||
      !normalizeRaceName(value.race)
    ) {
      return undefined;
    }
    return value as CharacterProfile;
  }

  saveProfile(
    playerGuid: string,
    race: string,
    characterName?: string,
  ): CharacterProfile {
    if (!playerGuid || !playerGuid.trim()) {
      throw new Error('Character GUID is required');
    }
    const normalizedRace = normalizeRaceName(race);
    if (!normalizedRace) {
      throw new Error('Unknown character race');
    }
    const raceValue =
      getCatalogRace(DEFAULT_CATALOG, race)?.name ?? normalizedRace;
    const existing = this.getProfile(playerGuid);
    const profile: CharacterProfile = {
      version: 1,
      playerGuid,
      characterName: characterName ?? existing?.characterName,
      race: raceValue,
      updatedAt: Date.now(),
    };
    writeJsonAtomic(this.profilePath(playerGuid), profile);
    return profile;
  }

  /**
   * Startup retention: keep attached-video records, the newest record overall,
   * and the newest two records (latest + immediate previous) per pull scope.
   */
  pruneOnStartup(): string[] {
    const records = this.readAllPulls();
    if (records.length === 0) {
      return [];
    }
    const keep = new Set<string>();
    for (const record of records) {
      if (record.videoName) {
        keep.add(record.pullKey);
      }
    }
    keep.add(records[records.length - 1].pullKey);
    const byScope = new Map<string, PullRecord[]>();
    for (const record of records) {
      const scope = `${record.identity.playerGuid}|${record.identity.encounterId}|${record.identity.difficultyId}`;
      const list = byScope.get(scope) ?? [];
      list.push(record);
      byScope.set(scope, list);
    }
    for (const list of byScope.values()) {
      list.sort(
        (a, b) =>
          b.identity.start - a.identity.start ||
          b.pullKey.localeCompare(a.pullKey),
      );
      keep.add(list[0].pullKey);
      if (list[1]) {
        keep.add(list[1].pullKey);
      }
    }
    const removed: string[] = [];
    for (const record of records) {
      if (keep.has(record.pullKey)) {
        continue;
      }
      try {
        const file = this.pullPath(record.pullKey);
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
        removed.push(record.pullKey);
      } catch {
        // If a file cannot be removed, leave it and index still reflects it.
      }
    }
    const remaining = this.readAllPulls();
    this.writeIndexFromRecords(remaining);
    return removed;
  }

  /** Remove a pull record (used by tests and diagnostics). */
  deletePull(pullKey: string): boolean {
    const file = this.pullPath(pullKey);
    if (!fs.existsSync(file)) {
      return false;
    }
    fs.unlinkSync(file);
    this.writeIndexFromRecords(this.readAllPulls());
    return true;
  }
}
