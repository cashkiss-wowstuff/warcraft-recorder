import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { VideoCategory } from '../../types/VideoCategory';
import {
  DEFAULT_CATALOG,
  getCatalogRace,
  normalizeRaceName,
} from './kitCatalog';
import {
  DEFAULT_SETTINGS,
  isValidDamageSequence,
  isValidPrecedence,
  resetSettings,
  resolveSettings,
} from './precedence';
import type {
  AttachVideoResult,
  CharacterProfile,
  CueFeedbackEntry,
  CueFeedbackFile,
  CueFeedbackPattern,
  CueSettings,
  CueStoreSettingsFile,
  PlanScope,
  PullIdentity,
  PullRecord,
  StoredPlan,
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

export function scopeKey(scope: PlanScope): string {
  return crypto
    .createHash('sha1')
    .update(
      `${scope.playerGuid}|${scope.encounterId}|${scope.difficultyId}`,
      'utf8',
    )
    .digest('hex');
}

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

function validScope(scope: PlanScope): boolean {
  return (
    Boolean(
      scope && typeof scope.playerGuid === 'string' && scope.playerGuid.trim(),
    ) &&
    Number.isInteger(scope.encounterId) &&
    scope.encounterId > 0 &&
    Number.isInteger(scope.difficultyId) &&
    scope.difficultyId >= 0
  );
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

  get plansDir(): string {
    return path.join(this.baseDir, 'plans');
  }

  get profilesDir(): string {
    return path.join(this.baseDir, 'profiles');
  }

  get indexPath(): string {
    return path.join(this.baseDir, 'index.json');
  }

  get settingsPath(): string {
    return path.join(this.baseDir, 'settings.json');
  }

  get feedbackPath(): string {
    return path.join(this.baseDir, 'feedback.json');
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

  planPath(scope: PlanScope): string {
    return path.join(this.plansDir, `${scopeKey(scope)}.json`);
  }

  getPlan(scope: PlanScope): StoredPlan | undefined {
    if (!validScope(scope)) {
      return undefined;
    }
    const value = readJson<unknown>(this.planPath(scope));
    if (!value || typeof value !== 'object') {
      return undefined;
    }
    const p = value as Partial<StoredPlan>;
    if (
      p.version !== 1 ||
      p.playerGuid !== scope.playerGuid ||
      p.encounterId !== scope.encounterId ||
      p.difficultyId !== scope.difficultyId ||
      typeof p.nsrtText !== 'string' ||
      typeof p.priorityText !== 'string'
    ) {
      return undefined;
    }
    return p as StoredPlan;
  }

  savePlan(
    scope: PlanScope,
    nsrtText: string,
    priorityText: string,
  ): StoredPlan {
    if (!validScope(scope)) {
      throw new Error('Invalid plan scope');
    }
    const plan: StoredPlan = {
      version: 1,
      playerGuid: scope.playerGuid,
      encounterId: scope.encounterId,
      difficultyId: scope.difficultyId,
      nsrtText,
      priorityText,
      updatedAt: Date.now(),
    };
    writeJsonAtomic(this.planPath(scope), plan);
    return plan;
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

  readSettings(): { settings: CueSettings; warning?: string } {
    const raw = readJson<Partial<CueStoreSettingsFile>>(this.settingsPath);
    if (!raw || raw.version !== 1) {
      return {
        settings: resetSettings(),
        warning: raw
          ? 'Stored settings were invalid; defaults restored.'
          : undefined,
      };
    }
    return resolveSettings(raw);
  }

  getSettings(): CueSettings {
    return this.readSettings().settings;
  }

  saveSettings(settings: CueSettings): CueStoreSettingsFile {
    if (
      !isValidPrecedence(settings?.precedence) ||
      !isValidDamageSequence(settings?.damageSequence)
    ) {
      throw new Error(
        'Finding precedence and damage-sequence order must be complete permutations',
      );
    }
    const stored: CueStoreSettingsFile = {
      version: 1,
      precedence: [...settings.precedence],
      damageSequence: [...settings.damageSequence],
      updatedAt: Date.now(),
    };
    writeJsonAtomic(this.settingsPath, stored);
    return stored;
  }

  resetSettings(): CueStoreSettingsFile {
    return this.saveSettings(resetSettings());
  }

  readFeedback(): CueFeedbackEntry[] {
    const raw = readJson<Partial<CueFeedbackFile>>(this.feedbackPath);
    if (!raw || raw.version !== 1 || !Array.isArray(raw.entries)) {
      return [];
    }
    return raw.entries.filter((entry): entry is CueFeedbackEntry => {
      if (!entry || typeof entry !== 'object') {
        return false;
      }
      const value = entry as Partial<CueFeedbackEntry>;
      return (
        typeof value.playerGuid === 'string' &&
        typeof value.encounterId === 'number' &&
        typeof value.difficultyId === 'number' &&
        typeof value.killingBlowId === 'number' &&
        typeof value.killingBlowName === 'string' &&
        (typeof value.finding === 'string' || value.finding === 'watch') &&
        typeof value.createdAt === 'number'
      );
    });
  }

  getFeedbackForScope(identity: PullIdentity): CueFeedbackPattern[] {
    return this.readFeedback()
      .filter(
        (entry) =>
          entry.playerGuid === identity.playerGuid &&
          entry.encounterId === identity.encounterId &&
          entry.difficultyId === identity.difficultyId,
      )
      .map((entry) => ({
        playerGuid: entry.playerGuid,
        encounterId: entry.encounterId,
        difficultyId: entry.difficultyId,
        killingBlowId: entry.killingBlowId,
        killingBlowName: entry.killingBlowName,
        finding: entry.finding,
      }));
  }

  /** Retire one cue pattern after the player says it was not helpful. */
  recordFeedback(
    identity: PullIdentity,
    killingBlowId: number,
    killingBlowName: string,
    finding: CueFeedbackPattern['finding'],
  ): CueFeedbackEntry {
    if (!identity.playerGuid) {
      throw new Error('Character GUID is required');
    }
    const normalizedName = killingBlowName.trim().toLowerCase();
    const entries = this.readFeedback();
    const existing = entries.find(
      (entry) =>
        entry.playerGuid === identity.playerGuid &&
        entry.encounterId === identity.encounterId &&
        entry.difficultyId === identity.difficultyId &&
        entry.killingBlowId === killingBlowId &&
        entry.killingBlowName.trim().toLowerCase() === normalizedName &&
        entry.finding === finding,
    );
    const entry: CueFeedbackEntry = {
      playerGuid: identity.playerGuid,
      encounterId: identity.encounterId,
      difficultyId: identity.difficultyId,
      killingBlowId,
      killingBlowName: killingBlowName.trim(),
      finding,
      createdAt: existing?.createdAt ?? Date.now(),
    };
    const next = existing ? entries : [...entries, entry];
    const stored: CueFeedbackFile = {
      version: 1,
      entries: next,
      updatedAt: Date.now(),
    };
    writeJsonAtomic(this.feedbackPath, stored);
    return entry;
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

  defaults(): CueSettings {
    return {
      ...DEFAULT_SETTINGS,
      precedence: [...DEFAULT_SETTINGS.precedence],
      damageSequence: [...DEFAULT_SETTINGS.damageSequence],
    };
  }
}
