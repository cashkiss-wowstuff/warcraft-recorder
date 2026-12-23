/**
 * Coordinates log-first cue capture, evaluation, local plan inputs, profile
 * settings, and video attachment. The service never lets a worker or file
 * failure create a confident diagnosis; unavailable evidence is stored and
 * surfaced through conservative fallback cards.
 */

import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { VideoCategory } from '../../types/VideoCategory';
import { CUE_CARD_FEATURE_ENABLED } from '../../types/featureFlags';
import { findLogFileForPull } from '../deaths/logFile';
import { CueStore, pullKeyFor } from './cueStore';
import { evaluatePull, unavailableFallbackCards } from './evaluatePull';
import { formatCueTime } from './formatCue';
import { getPullWindow } from './logWindow';
import { parsePlanInputs } from './planInputs';
import { resolveSettings } from './precedence';
import { ownKillingBlows } from './repeat';
import { buildSurvivalKit } from './survivalKit';
import { identityFromVideoMetadata } from './videoAttach';
import type {
  CharacterProfile,
  CueCard,
  CueFeedbackResult,
  CueParseRequest,
  CueParseResponse,
  CueSettings,
  DamageSequenceKey,
  FindingKey,
  KnownOwnDeath,
  LatestPullResponse,
  LogStatus,
  PlanInputs,
  PlanScope,
  PullIdentity,
  PullRecord,
  StoredPlan,
  Timeline,
} from './types';

export type CapturePullArgs = {
  identity: PullIdentity;
  /** Encounter end epoch ms. The window tail is added by getPullWindow. */
  endMs: number;
  ownGuid?: string;
  ownName?: string;
  specId?: number;
  logsDir?: string;
  knownOwnDeaths: KnownOwnDeath[];
};

export type SavedVideoMatch = {
  videoName: string;
  category: VideoCategory;
};

export type TimelineParser = (request: CueParseRequest) => Promise<Timeline>;

export type CueServiceOptions = {
  baseDir: string;
  parseTimeline?: TimelineParser;
  lookupSavedVideo?: (
    identity: PullIdentity,
  ) => Promise<SavedVideoMatch | undefined> | SavedVideoMatch | undefined;
  push?: (channel: string, ...args: unknown[]) => void;
  workerTimeoutMs?: number;
  /** Delay before reading the log so ENCOUNTER_END's 3s window is flushed. */
  settleMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const WORKER_TIMEOUT_MS = 30_000;

function baseCharacterName(name: string | undefined): string | undefined {
  if (!name) {
    return undefined;
  }
  const dash = name.indexOf('-');
  return dash > 0 ? name.slice(0, dash) : name;
}

function emptyTimeline(
  identity: PullIdentity,
  window: { windowStartMs: number; windowEndMs: number },
  ownGuid: string,
  ownName?: string,
  specId?: number,
): Timeline {
  return {
    identity,
    windowStartMs: window.windowStartMs,
    windowEndMs: window.windowEndMs,
    ownGuid,
    ownName,
    specId,
    equippedItemIds: [],
    damage: [],
    heals: [],
    absorbs: [],
    misses: [],
    auras: [],
    casts: [],
    deaths: [],
    occurrences: [],
  };
}

function validKnownDeaths(deaths: KnownOwnDeath[]): KnownOwnDeath[] {
  return deaths.filter(
    (d) => Boolean(d?.guid) && Number.isFinite(d.timestamp) && d.timestamp >= 0,
  );
}

/** Run the dedicated worker against one bounded log window. */
export function parseTimelineInWorker(
  request: CueParseRequest,
  timeoutMs = WORKER_TIMEOUT_MS,
): Promise<Timeline> {
  return new Promise<Timeline>((resolve, reject) => {
    const workerPath = path.join(__dirname, 'cueWorker.js');
    const worker = new Worker(workerPath);
    let settled = false;

    const finish = (err: Error | undefined, timeline?: Timeline) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      worker.removeAllListeners();
      worker.terminate().catch(() => undefined);
      if (err) {
        reject(err);
      } else {
        resolve(timeline as Timeline);
      }
    };

    const timer = setTimeout(() => {
      finish(new Error('Combat log worker timed out'));
    }, timeoutMs);

    worker.once('message', (message: CueParseResponse) => {
      if (message?.ok) {
        finish(undefined, message.timeline);
      } else {
        finish(new Error(message?.error || 'Combat log worker failed'));
      }
    });
    worker.once('error', (err: Error) => finish(err));
    worker.once('exit', (code) => {
      if (code !== 0) {
        finish(new Error(`Combat log worker exited with code ${code}`));
      }
    });
    worker.postMessage(request);
  });
}

export class CueService {
  readonly store: CueStore;

  private readonly parseTimeline: TimelineParser;

  private readonly lookupSavedVideo?: CueServiceOptions['lookupSavedVideo'];

  private readonly pushFn?: (channel: string, ...args: unknown[]) => void;

  private readonly workerTimeoutMs: number;

  private readonly settleMs: number;

  private readonly sleep: (ms: number) => Promise<void>;

  private readonly now: () => number;

  private captureChain: Promise<unknown> = Promise.resolve();

  constructor(options: CueServiceOptions) {
    this.store = new CueStore(options.baseDir);
    this.workerTimeoutMs = options.workerTimeoutMs ?? WORKER_TIMEOUT_MS;
    this.settleMs = options.settleMs ?? 3_000;
    this.sleep =
      options.sleep ??
      ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    this.parseTimeline =
      options.parseTimeline ??
      ((request) => parseTimelineInWorker(request, this.workerTimeoutMs));
    this.lookupSavedVideo = options.lookupSavedVideo;
    this.pushFn = options.push;
    this.now = options.now ?? (() => Date.now());
  }

  /** Run startup retention and return the initial Latest-page payload. */
  async initialize(): Promise<LatestPullResponse> {
    this.store.pruneOnStartup();
    return this.getLatestPull();
  }

  /** Persist capture work in order without blocking log parsing. */
  capturePull(args: CapturePullArgs): Promise<PullRecord | undefined> {
    const run = this.captureChain.then(
      () => this.capturePullNow(args),
      () => this.capturePullNow(args),
    );
    this.captureChain = run.catch(() => undefined);
    return run;
  }

  private windowFor(identity: PullIdentity, endMs: number) {
    const end =
      Number.isFinite(endMs) && endMs >= identity.start
        ? endMs
        : identity.start;
    return getPullWindow(identity.start, end);
  }

  private async capturePullNow(
    args: CapturePullArgs,
  ): Promise<PullRecord | undefined> {
    const { identity } = args;
    if (!identity.playerGuid || !identity.encounterId) {
      return undefined;
    }

    const pullKey = pullKeyFor(identity);
    const existing = this.store.readPull(pullKey);
    if (existing?.logStatus === 'complete') {
      return existing;
    }

    if (this.settleMs > 0) {
      await this.sleep(this.settleMs);
    }

    const window = this.windowFor(identity, args.endMs);
    const ownGuid = args.ownGuid || identity.playerGuid;
    const ownName = args.ownName ?? identity.playerName;
    const specId = args.specId ?? identity.specId;
    const knownOwnDeaths = validKnownDeaths(args.knownOwnDeaths ?? []);
    const logFile = args.logsDir
      ? findLogFileForPull(args.logsDir, identity.start)
      : undefined;

    let logStatus: LogStatus = 'unavailable';
    let timeline: Timeline;

    if (logFile) {
      const request: CueParseRequest = {
        logFile,
        identity,
        window,
        ownGuid,
        ownName,
        specId,
      };
      try {
        const parsed = await this.parseTimeline(request);
        timeline = parsed;
        logStatus = parsed.error ? 'unavailable' : 'complete';
      } catch (err) {
        timeline = emptyTimeline(identity, window, ownGuid, ownName, specId);
        timeline.error = err instanceof Error ? err.message : String(err);
      }
    } else {
      timeline = emptyTimeline(identity, window, ownGuid, ownName, specId);
      timeline.error = args.logsDir
        ? 'No local combat log file covers this pull.'
        : 'No retail combat log path configured.';
    }

    const now = this.now();
    const record: PullRecord = {
      version: 1,
      identity: {
        ...identity,
        playerName: identity.playerName ?? ownName,
        specId: identity.specId ?? specId,
      },
      pullKey,
      timeline,
      logStatus,
      knownOwnDeaths:
        logStatus === 'complete'
          ? timeline.deaths
              .filter((d) => d.isOwn)
              .map((d) => ({
                guid: d.guid || ownGuid,
                name: d.name || ownName,
                timestamp: Math.max(0, d.at),
              }))
          : knownOwnDeaths,
      logFile,
      videoName: existing?.videoName,
      videoCategory: existing?.videoCategory,
      attachedAt: existing?.attachedAt,
      capturedAt: existing?.capturedAt ?? now,
      updatedAt: now,
    };

    const written = this.store.writePull(record);
    // A late older pull may still be written, but Latest is ordered by pull
    // start in the store, so it never replaces a newer pull.
    await this.reconcileRecordVideo(written);
    this.notifyChanged();
    this.notifyGenerated(written);
    return this.store.readPull(pullKey) ?? written;
  }

  /** Attach matching metadata without creating a pull record. */
  attachVideoFromMetadata(
    identity: PullIdentity,
    videoName: string,
    category: VideoCategory,
  ): boolean {
    const result = this.store.attachVideo(identity, videoName, category);
    if (result.attached) {
      this.notifyChanged();
    }
    return result.attached;
  }

  /** Find a stored pull record matching a rendered video's metadata. */
  findRecordForVideo(video: {
    category?: VideoCategory;
    encounterID?: number;
    difficultyID?: number;
    start?: number;
    player?: { _GUID?: string; _name?: string; _specID?: number };
    encounterName?: string;
  }): PullRecord | undefined {
    const identity = identityFromVideoMetadata(video);
    if (!identity) {
      return undefined;
    }
    return this.store.findRecordByIdentity(identity);
  }

  /** Clear video attachment after a video is deleted from disk. */
  detachVideo(videoName: string): boolean {
    const cleared = this.store.detachVideoByName(videoName);
    if (cleared) {
      this.notifyChanged();
    }
    return cleared;
  }

  private async reconcileRecordVideo(record: PullRecord): Promise<void> {
    if (record.videoName || !this.lookupSavedVideo) {
      return;
    }
    try {
      const match = await this.lookupSavedVideo(record.identity);
      if (
        match?.videoName &&
        this.store.attachVideo(record.identity, match.videoName, match.category)
          .attached
      ) {
        this.notifyChanged();
      }
    } catch {
      // Attachment is reconcilable later; never discard the cue record.
    }
  }

  private characterTag(identity: PullIdentity, timeline?: Timeline): string {
    return (
      baseCharacterName(
        identity.characterName ?? identity.playerName ?? timeline?.ownName,
      ) ?? ''
    );
  }

  private planForRecord(record: PullRecord): {
    plan: PlanInputs;
    warnings: string[];
  } {
    const stored = this.store.getPlan(record.identity);
    const parsed = parsePlanInputs(
      stored?.nsrtText ?? '',
      stored?.priorityText ?? '',
      this.characterTag(record.identity, record.timeline),
    );
    const warnings: string[] = [];
    if (!parsed.valid) {
      warnings.push(...parsed.errors);
    }
    if (!parsed.valid) {
      return {
        plan: { nsrtText: '', priorityText: '', reminders: [], priority: [] },
        warnings,
      };
    }
    return {
      plan: {
        nsrtText: parsed.nsrtText,
        priorityText: parsed.priorityText,
        reminders: parsed.reminders,
        priority: parsed.priority,
      },
      warnings,
    };
  }

  getCardsForRecord(record: PullRecord): {
    cards: CueCard[];
    warnings: string[];
  } {
    if (record.logStatus === 'unavailable') {
      return {
        cards: unavailableFallbackCards(record.knownOwnDeaths),
        warnings: [],
      };
    }

    const warnings: string[] = [];
    const settingsResult = this.store.readSettings();
    if (settingsResult.warning) {
      warnings.push(settingsResult.warning);
    }
    const profile = this.store.getProfile(record.identity.playerGuid);
    const kit = buildSurvivalKit({
      timeline: record.timeline,
      race: profile?.race,
    });
    const planResult = this.planForRecord(record);
    warnings.push(...planResult.warnings);
    const previous = this.store.findPreviousPull(record.identity);
    const previousContext = previous?.timeline
      ? { ownKillingBlows: ownKillingBlows(previous.timeline) }
      : undefined;

    const cards = evaluatePull({
      timeline: record.timeline,
      kit,
      plan: planResult.plan,
      settings: settingsResult.settings,
      previous: previousContext,
      rejectedPatterns: this.store.getFeedbackForScope(record.identity),
    });
    return { cards, warnings };
  }

  /** Remember a cue pattern the player says was way off, then re-evaluate. */
  recordCueFeedback(pullKey: string, cardId: string): CueFeedbackResult {
    const record = this.store.readPull(pullKey);
    if (!record) {
      return { ok: false, error: 'Pull record not found.' };
    }
    const cards = this.getCardsForRecord(record).cards;
    const card = cards.find((item) => item.id === cardId);
    if (!card) {
      return { ok: false, error: 'Cue card not found.' };
    }
    try {
      this.store.recordFeedback(
        record.identity,
        card.killingBlowId ?? 0,
        card.killingBlowName ?? '',
        card.finding,
      );
      this.notifyChanged();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async getLatestPull(): Promise<LatestPullResponse> {
    const record = this.store.getLatestRecord();
    if (!record) {
      return { cards: [] };
    }
    const derived = this.getCardsForRecord(record);
    return {
      record,
      cards: derived.cards,
      videoName: record.videoName,
      warning:
        derived.warnings.length > 0 ? derived.warnings.join(' ') : undefined,
    };
  }

  getPlan(scope: PlanScope): StoredPlan {
    const stored = this.store.getPlan(scope);
    if (stored) {
      return stored;
    }
    return {
      ...scope,
      version: 1,
      nsrtText: '',
      priorityText: '',
      updatedAt: 0,
    };
  }

  savePlan(
    scope: PlanScope,
    nsrtText: string,
    priorityText: string,
  ): { ok: boolean; errors: string[]; plan?: StoredPlan } {
    const parsed = parsePlanInputs(
      String(nsrtText ?? ''),
      String(priorityText ?? ''),
    );
    if (!parsed.valid) {
      return { ok: false, errors: parsed.errors };
    }
    const plan = this.store.savePlan(
      scope,
      parsed.nsrtText,
      parsed.priorityText,
    );
    this.notifyChanged();
    return { ok: true, errors: [], plan };
  }

  getSettings(): { settings: CueSettings; warning?: string } {
    return this.store.readSettings();
  }

  setPrecedence(precedence: FindingKey[]): {
    ok: boolean;
    settings?: CueSettings;
    errors?: string[];
  } {
    const current = this.store.readSettings().settings;
    try {
      const saved = this.store.saveSettings({
        precedence,
        damageSequence: current.damageSequence,
      });
      this.notifyChanged();
      return {
        ok: true,
        settings: {
          precedence: saved.precedence,
          damageSequence: saved.damageSequence,
        },
      };
    } catch (err) {
      return {
        ok: false,
        errors: [err instanceof Error ? err.message : String(err)],
      };
    }
  }

  setDamageSequence(damageSequence: DamageSequenceKey[]): {
    ok: boolean;
    settings?: CueSettings;
    errors?: string[];
  } {
    const current = this.store.readSettings().settings;
    try {
      const saved = this.store.saveSettings({
        precedence: current.precedence,
        damageSequence,
      });
      this.notifyChanged();
      return {
        ok: true,
        settings: {
          precedence: saved.precedence,
          damageSequence: saved.damageSequence,
        },
      };
    } catch (err) {
      return {
        ok: false,
        errors: [err instanceof Error ? err.message : String(err)],
      };
    }
  }

  resetSettings(): CueSettings {
    const saved = this.store.resetSettings();
    this.notifyChanged();
    return {
      precedence: saved.precedence,
      damageSequence: saved.damageSequence,
    };
  }

  getProfile(playerGuid: string): CharacterProfile | undefined {
    return this.store.getProfile(playerGuid);
  }

  saveProfile(
    playerGuid: string,
    race: string,
    characterName?: string,
  ): { ok: boolean; profile?: CharacterProfile; error?: string } {
    try {
      const profile = this.store.saveProfile(playerGuid, race, characterName);
      this.notifyChanged();
      return { ok: true, profile };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /** Read-only re-evaluation helper for the renderer preview. */
  formatTime(seconds: number): string {
    return formatCueTime(seconds);
  }

  private notifyChanged(): void {
    try {
      this.pushFn?.('cueUpdated');
    } catch {
      // UI refresh is best effort; data has already been stored.
    }
  }

  private notifyGenerated(record: PullRecord): void {
    try {
      const { cards } = this.getCardsForRecord(record);
      if (cards.length > 0) {
        this.pushFn?.('cueGenerated', { pullKey: record.pullKey });
      }
    } catch {
      // Overlay notification is best effort; the rail still reads the store.
    }
  }
}

export function createDefaultCueService(
  options: CueServiceOptions,
): CueService {
  return new CueService(options);
}

/** Parse settings defensively for tests/UI callers without touching the store. */
export function resolveStoredSettings(settings: CueSettings): CueSettings {
  return resolveSettings(settings).settings;
}

let activeCueService: CueService | undefined;

export function setActiveCueService(service: CueService | undefined): void {
  activeCueService = CUE_CARD_FEATURE_ENABLED ? service : undefined;
}

export function getActiveCueService(): CueService | undefined {
  return CUE_CARD_FEATURE_ENABLED ? activeCueService : undefined;
}
