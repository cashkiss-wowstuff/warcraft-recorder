/**
 * Automatic Discord death-clip pipeline owned by the WCR main process.
 *
 * Raid pulls are analyzed when WCR finishes saving them. Eligible friendly
 * deaths become persistent jobs. Local POV clips upload automatically only
 * while the opt-in toggle is on; a dead player's cloud POV is offered as a
 * manual-only row once it appears in WCR's cloud video list.
 */

import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, Notification } from 'electron';
import type { IConfigService } from '../../config/ConfigService';
import CloudClient from '../../storage/CloudClient';
import { VideoCategory } from '../../types/VideoCategory';
import { analyzeVideoForPull, basePlayerName } from './analyzeVideo';
import { getExplicitClipTiming } from './settingsStore';
import type {
  DeathClipJob,
  DeathClipLogRow,
  DiscordClipActionResult,
  DiscordClipNotice,
  DiscordDeathClipStatus,
} from './types';
import type { RendererVideo } from '../types';
import {
  canRetryJob,
  createCloudDeathClipJob,
  createLocalDeathClipJob,
  DEFAULT_DISCORD_CLIP_TIMING,
  findCloudPovForJob,
  formatFightTime,
  selectAutoUploadDeaths,
} from './discordClipRules';
import {
  getDiscordClipAutoSettings,
  getDiscordClipAutoSettingsIssue,
  loadDeathClipJobs,
  pruneDeathClipJobs,
  saveDeathClipJobs,
  setDiscordAutoUploadEnabled,
  setDiscordDebugLogging,
} from './discordClipStore';
import { renderDeathClipToTemp } from './discordClipRender';
import { uploadFileToDiscord } from '../discord/upload';
import { getDiscordWebhook } from '../discord/webhookStore';
import VideoProcessQueue, {
  type ProcessedVideoEvent,
} from '../VideoProcessQueue';

const AUTO_TRANSIENT_ATTEMPTS = 5;
const AUTO_RETRY_BASE_DELAY_MS = 1000;
const AUTO_MAX_RETRY_AFTER_MS = 60_000;

function notifyRenderer(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) {
      continue;
    }
    try {
      if (payload === undefined) {
        win.webContents.send(channel);
      } else {
        win.webContents.send(channel, payload);
      }
    } catch {
      // The UI is optional; the pipeline must keep working without it.
    }
  }
}

export class DiscordDeathClipService {
  private initialized = false;
  private cfg: IConfigService | undefined;
  private jobs: DeathClipJob[] = [];
  private cloudVideos: RendererVideo[] = [];
  private manualQueue: string[] = [];
  private running = false;
  private unsubscribers: Array<() => void> = [];
  private lastSettingsIssue: string | undefined;

  public initialize(cfg: IConfigService): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    this.cfg = cfg;
    const interruptedUploads: DeathClipJob[] = [];
    this.jobs = pruneDeathClipJobs(
      loadDeathClipJobs(Date.now(), (job) => interruptedUploads.push(job)),
    );
    saveDeathClipJobs(this.jobs);
    this.syncSettingsIssue();

    const videoQueue = VideoProcessQueue.getInstance();
    this.unsubscribers.push(
      videoQueue.onVideoProcessed((event) => {
        void this.onRecordingProcessed(event);
      }),
    );

    const cloud = CloudClient.getInstance();
    this.cloudVideos = cloud.getCachedVideos();
    this.unsubscribers.push(
      cloud.onVideosChanged((videos) => {
        this.onCloudVideos(videos);
      }),
    );

    if (getDiscordClipAutoSettings().autoUploadEnabled) {
      this.reconcileCloudJobs();
    }

    this.debugLog('pipeline initialized', {
      jobCount: this.jobs.length,
      autoUploadEnabled: getDiscordClipAutoSettings().autoUploadEnabled,
    });
    this.reconcileCloudJobs();
    if (interruptedUploads.length > 0) {
      this.notifyUser({
        title: 'Discord clip upload needs a manual check',
        message: `${interruptedUploads.length} Discord clip ${
          interruptedUploads.length === 1 ? 'upload was' : 'uploads were'
        } interrupted when WCR closed. Check Discord before retrying from the Discord upload log.`,
        tone: 'error',
      });
    }
    this.scheduleRun();
  }

  public getLogRows(): DeathClipLogRow[] {
    return [...this.jobs]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((job) => ({
        id: job.id,
        deathKey: job.deathKey,
        povSource: job.povSource,
        povOwnerName: job.povOwnerName,
        playerName: job.playerName,
        playerGuid: job.playerGuid,
        deathTimestamp: job.deathTimestamp,
        fightTime: formatFightTime(job.deathTimestamp),
        fightSeconds: job.deathTimestamp,
        pullVideoName: job.pullVideoName,
        ...(job.encounterName ? { encounterName: job.encounterName } : {}),
        caption: job.caption,
        status: job.status,
        ...(job.error ? { error: job.error } : {}),
        createdAt: job.createdAt,
        ...(job.completedAt ? { completedAt: job.completedAt } : {}),
        canRetry: canRetryJob(job.status),
      }));
  }

  /**
   * Per-death clip/upload state for the Deaths panel, matched by pull hash or
   * local recording name. Cloud POV jobs share the same death key.
   */
  public getDeathClipStatuses(video: {
    videoName?: string;
    uniqueHash?: string;
    start?: number;
  }): DiscordDeathClipStatus[] {
    const statuses = new Map<string, DiscordDeathClipStatus>();
    for (const job of this.jobs) {
      const samePull =
        video.uniqueHash && job.pullUniqueHash
          ? video.uniqueHash === job.pullUniqueHash
          : video.videoName
            ? video.videoName === job.pullVideoName
            : video.start !== undefined &&
              job.pullStartMs !== undefined &&
              Math.abs(video.start - job.pullStartMs) <= 5000;
      if (!samePull) {
        continue;
      }
      const key = `${job.playerGuid}|${job.deathTimestamp}`;
      const current = statuses.get(key) ?? {
        playerGuid: job.playerGuid,
        deathTimestamp: job.deathTimestamp,
        clipped: false,
        uploadedToDiscord: false,
      };
      current.clipped =
        current.clipped ||
        job.clippedAt !== undefined ||
        job.status === 'uploading' ||
        job.status === 'uploaded' ||
        job.status === 'needs-check';
      current.uploadedToDiscord =
        current.uploadedToDiscord || job.status === 'uploaded';
      statuses.set(key, current);
    }
    return [...statuses.values()];
  }

  public setAutoUploadEnabled(
    enabled: boolean,
    reason?: string,
  ): DiscordClipActionResult {
    if (enabled && !getDiscordWebhook()) {
      return {
        ok: false,
        code: 'no-webhook',
        message: 'Save a valid Discord webhook before enabling auto uploads.',
      };
    }
    const wasEnabled = getDiscordClipAutoSettings().autoUploadEnabled;
    setDiscordAutoUploadEnabled(enabled);
    this.lastSettingsIssue = undefined;
    this.debugLog('auto upload toggle', enabled);
    if (enabled) {
      this.reconcileCloudJobs();
      this.scheduleRun();
    } else if (wasEnabled) {
      this.notifyUser({
        title: 'Auto-upload raid death clips turned off',
        message: reason
          ? `${reason} Raid death clips will no longer upload automatically.`
          : 'Raid death clips will no longer upload automatically. Manual uploads remain available.',
        tone: 'info',
      });
    }
    return { ok: true };
  }

  public setDebugLogging(enabled: boolean): DiscordClipActionResult {
    setDiscordDebugLogging(enabled);
    if (enabled) {
      console.info('[DiscordAuto] Debug logging enabled');
    }
    return { ok: true };
  }

  public retryJob(jobId: string): DiscordClipActionResult {
    const job = this.findJob(jobId);
    if (!job) {
      return {
        ok: false,
        code: 'not-found',
        message: 'That upload is no longer in the log.',
      };
    }
    if (job.status === 'uploaded') {
      return {
        ok: false,
        code: 'already-uploaded',
        message: 'That clip was already uploaded.',
      };
    }
    if (
      job.status === 'clipping' ||
      job.status === 'uploading' ||
      job.status === 'pending'
    ) {
      return {
        ok: false,
        code: 'busy',
        message: 'That clip is already waiting to upload.',
      };
    }
    if (!canRetryJob(job.status)) {
      return {
        ok: false,
        code: 'invalid-state',
        message: 'That upload cannot be retried right now.',
      };
    }
    if (!this.manualQueue.includes(job.id)) {
      this.manualQueue.push(job.id);
    }
    this.scheduleRun();
    return { ok: true };
  }

  private findJob(jobId: string): DeathClipJob | undefined {
    return this.jobs.find((job) => job.id === jobId);
  }

  private debugLog(message: string, details?: unknown): void {
    if (!getDiscordClipAutoSettings().debugLogging) {
      return;
    }
    if (details === undefined) {
      console.info('[DiscordAutoDebug]', message);
    } else {
      console.info('[DiscordAutoDebug]', message, details);
    }
  }

  private notifyUser(notice: DiscordClipNotice): void {
    notifyRenderer('discordClipNotice', notice);
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: notice.title,
          body: notice.message,
        }).show();
      }
    } catch {
      // The in-app toast and upload log still carry the notice.
    }
  }

  private syncSettingsIssue(): void {
    const issue = getDiscordClipAutoSettingsIssue();
    if (!issue) {
      this.lastSettingsIssue = undefined;
      return;
    }
    if (issue === this.lastSettingsIssue) {
      return;
    }
    this.lastSettingsIssue = issue;
    this.notifyUser({
      title: 'Auto-upload raid death clips turned off',
      message: `${issue}, so auto-upload fell back to its off default. Open Deaths settings and save again, then re-enable auto-upload.`,
      tone: 'error',
    });
  }

  private notifyFallback(pullLabel: string, reason: string): void {
    const detail = reason.trim().replace(/[.]+$/, '');
    console.warn(
      '[DiscordAuto] Falling back to manual clip upload for',
      pullLabel,
      `- ${detail}`,
    );
    this.notifyUser({
      title: 'Discord death clips fell back to manual',
      message: `Auto-upload could not queue ${pullLabel}: ${detail}. Clip and upload manually from the Clips page, or fix the issue for the next pull.`,
      tone: 'error',
    });
  }

  private persist(): void {
    this.jobs = pruneDeathClipJobs(this.jobs);
    saveDeathClipJobs(this.jobs);
    notifyRenderer('discordClipJobsChanged');
  }

  private updateJob(
    jobId: string,
    patch: Partial<Omit<DeathClipJob, 'id' | 'updatedAt'>> & {
      clearError?: boolean;
    },
  ): DeathClipJob | undefined {
    let updated: DeathClipJob | undefined;
    const now = Date.now();
    this.jobs = this.jobs.map((job) => {
      if (job.id !== jobId) {
        return job;
      }
      const { clearError, ...fields } = patch;
      const next: DeathClipJob = {
        ...job,
        ...fields,
        ...(clearError ? { error: undefined } : {}),
        updatedAt: now,
      };
      if (next.error === undefined) {
        delete next.error;
      }
      if (next.completedAt === undefined) {
        delete next.completedAt;
      }
      updated = next;
      return next;
    });
    if (updated) {
      this.persist();
    }
    return updated;
  }

  private async onRecordingProcessed(
    event: ProcessedVideoEvent,
  ): Promise<void> {
    if (!this.initialized) {
      return;
    }
    const { metadata, videoPath } = event;
    if (metadata.category !== VideoCategory.Raids) {
      return;
    }
    this.syncSettingsIssue();
    const pullLabel =
      metadata.encounterName?.trim() ||
      path.basename(videoPath, path.extname(videoPath));
    const settings = getDiscordClipAutoSettings();
    if (!settings.autoUploadEnabled) {
      this.debugLog('skipping pull finished while auto upload is off', {
        video: path.basename(videoPath),
      });
      return;
    }
    if (!getDiscordWebhook()) {
      this.notifyFallback(
        pullLabel,
        'the saved Discord webhook is missing or could not be read',
      );
      return;
    }
    if (
      !this.cfg ||
      typeof metadata.start !== 'number' ||
      !Number.isFinite(metadata.start) ||
      typeof metadata.duration !== 'number' ||
      !Number.isFinite(metadata.duration) ||
      metadata.duration <= 0
    ) {
      this.notifyFallback(
        pullLabel,
        'the recording is missing valid pull timing metadata',
      );
      return;
    }

    const videoName = path.basename(videoPath, path.extname(videoPath));
    const video: RendererVideo = {
      ...metadata,
      videoName,
      videoSource: videoPath,
      mtime: 0,
      isProtected: false,
      cloud: false,
      multiPov: [],
      uniqueId: `${videoName}-disk`,
    };

    let annotations;
    try {
      annotations = await analyzeVideoForPull(this.cfg, video);
    } catch (err) {
      const errName = err instanceof Error ? err.name : 'unknown error';
      console.warn('[DiscordAuto] Death analysis failed:', errName);
      this.notifyFallback(pullLabel, `death analysis failed (${errName})`);
      return;
    }
    if (annotations.error) {
      this.notifyFallback(
        pullLabel,
        annotations.error || 'death analysis failed',
      );
      return;
    }

    const encounterDuration =
      annotations.encounterEndMs !== undefined &&
      Number.isFinite(annotations.encounterEndMs) &&
      annotations.encounterEndMs > annotations.encounterStartMs
        ? (annotations.encounterEndMs - annotations.encounterStartMs) / 1000
        : undefined;
    const timing = getExplicitClipTiming() ?? DEFAULT_DISCORD_CLIP_TIMING;
    const localPlayerName =
      basePlayerName(metadata.player?._name) ?? 'local player';
    const eligible = selectAutoUploadDeaths({
      deaths: annotations.deaths,
      encounterDurationSec: encounterDuration,
      recordingDurationSec: metadata.duration,
      timing,
      maxDeaths: settings.maxAutoUploadsPerPull,
      filter: settings.deathUploadFilter,
    });

    const now = Date.now();
    const existingIds = new Set(this.jobs.map((job) => job.id));
    const added: DeathClipJob[] = [];
    for (const death of eligible) {
      const job = createLocalDeathClipJob({
        pullVideoName: videoName,
        pullUniqueHash: metadata.uniqueHash,
        pullStartMs: metadata.start,
        pullDurationSec: metadata.duration,
        encounterName: metadata.encounterName,
        localVideoPath: videoPath,
        localPlayerName,
        death,
        now,
      });
      if (!existingIds.has(job.id)) {
        existingIds.add(job.id);
        added.push(job);
      }
    }

    if (added.length > 0) {
      this.jobs.push(...added);
      console.info(
        '[DiscordAuto] Queued',
        added.length,
        'raid death clip(s) from',
        metadata.encounterName ?? videoName,
      );
      for (const job of added) {
        this.debugLog('queued local clip', {
          player: job.playerName,
          fightTime: formatFightTime(job.deathTimestamp),
          offset: job.clipOffsetSec,
          duration: job.clipDurationSec,
          timing,
        });
      }
      this.persist();
    } else {
      this.debugLog('no eligible deaths for Discord auto upload', {
        video: videoName,
        deaths: annotations.deaths.length,
      });
    }
    this.reconcileCloudJobs();
    this.scheduleRun();
  }

  private onCloudVideos(videos: RendererVideo[]): void {
    this.cloudVideos = [...videos];
    this.reconcileCloudJobs();
  }

  /** Create manual-only cloud POV rows for local deaths with a cloud POV. */
  private reconcileCloudJobs(): void {
    if (!this.initialized || !getDiscordClipAutoSettings().autoUploadEnabled) {
      return;
    }
    const existingIds = new Set(this.jobs.map((job) => job.id));
    const cloudDeathKeys = new Set(
      this.jobs
        .filter((job) => job.povSource === 'cloud')
        .map((job) => job.deathKey),
    );
    const now = Date.now();
    let changed = false;
    for (const localJob of [...this.jobs]) {
      if (
        localJob.povSource !== 'local' ||
        cloudDeathKeys.has(localJob.deathKey)
      ) {
        continue;
      }
      const cloudVideo = findCloudPovForJob(localJob, this.cloudVideos);
      if (!cloudVideo) {
        continue;
      }
      const cloudJob = createCloudDeathClipJob(localJob, cloudVideo, now);
      if (existingIds.has(cloudJob.id)) {
        continue;
      }
      this.jobs.push(cloudJob);
      existingIds.add(cloudJob.id);
      cloudDeathKeys.add(localJob.deathKey);
      changed = true;
      this.debugLog('offered cloud POV', {
        player: cloudJob.playerName,
        fightTime: formatFightTime(cloudJob.deathTimestamp),
      });
    }
    if (changed) {
      this.persist();
    }
  }

  private hasWork(): boolean {
    if (this.manualQueue.length > 0) {
      return true;
    }
    if (
      !getDiscordClipAutoSettings().autoUploadEnabled ||
      !getDiscordWebhook()
    ) {
      return false;
    }
    return this.jobs.some(
      (job) => job.povSource === 'local' && job.status === 'pending',
    );
  }

  private nextJob(): DeathClipJob | undefined {
    while (this.manualQueue.length > 0) {
      const id = this.manualQueue.shift();
      if (!id) {
        continue;
      }
      const job = this.findJob(id);
      if (job && canRetryJob(job.status)) {
        return job;
      }
    }
    if (
      !getDiscordClipAutoSettings().autoUploadEnabled ||
      !getDiscordWebhook()
    ) {
      return undefined;
    }
    return this.jobs.find(
      (job) => job.povSource === 'local' && job.status === 'pending',
    );
  }

  private scheduleRun(): void {
    if (!this.initialized || this.running) {
      return;
    }
    this.running = true;
    void this.runLoop().finally(() => {
      this.running = false;
      if (this.hasWork()) {
        this.scheduleRun();
      }
    });
  }

  private async runLoop(): Promise<void> {
    for (;;) {
      const job = this.nextJob();
      if (!job) {
        return;
      }
      await this.processJob(job.id);
    }
  }

  private async findCloudVideo(
    job: DeathClipJob,
  ): Promise<RendererVideo | undefined> {
    let match = this.cloudVideos.find(
      (video) => video.cloud && video.videoName === job.cloudVideoName,
    );
    if (!match && job.cloudVideoName) {
      try {
        await CloudClient.getInstance().refreshVideos();
      } catch (err) {
        this.debugLog('cloud video refresh failed', {
          error: err instanceof Error ? err.name : 'unknown',
        });
      }
      match = this.cloudVideos.find(
        (video) => video.cloud && video.videoName === job.cloudVideoName,
      );
    }
    return match;
  }

  private async processJob(jobId: string): Promise<void> {
    let job = this.findJob(jobId);
    if (!job || job.status === 'uploaded') {
      return;
    }
    job = this.updateJob(jobId, { status: 'clipping', clearError: true });
    if (!job) {
      return;
    }
    this.debugLog('processing job', {
      id: job.id,
      povSource: job.povSource,
      player: job.playerName,
      fightTime: formatFightTime(job.deathTimestamp),
    });

    let tempClipPath: string | undefined;
    try {
      let source: string | undefined;
      if (job.povSource === 'local') {
        if (!job.localVideoPath) {
          throw new Error('The recording file is no longer available.');
        }
        try {
          const stat = await fs.promises.stat(job.localVideoPath);
          if (!stat.isFile()) {
            throw new Error('not a file');
          }
        } catch {
          throw new Error(
            'The recording file no longer exists on this computer.',
          );
        }
        source = job.localVideoPath;
      } else {
        const cloudVideo = await this.findCloudVideo(job);
        if (!cloudVideo?.videoSource) {
          throw new Error('The cloud POV is no longer available.');
        }
        source = cloudVideo.videoSource;
      }

      try {
        tempClipPath = await renderDeathClipToTemp({
          source,
          offsetSec: job.clipOffsetSec,
          durationSec: job.clipDurationSec,
        });
      } catch (err) {
        console.warn(
          '[DiscordAuto] Clip creation failed:',
          err instanceof Error ? err.name : 'unknown error',
        );
        throw new Error('Could not create the death clip.');
      }

      this.updateJob(jobId, {
        status: 'uploading',
        clippedAt: Date.now(),
        clearError: true,
      });
      const result = await uploadFileToDiscord(tempClipPath, {
        content: job.caption,
        maxAttempts: AUTO_TRANSIENT_ATTEMPTS,
        maxRetryAfterMs: AUTO_MAX_RETRY_AFTER_MS,
        retryBaseDelayMs: AUTO_RETRY_BASE_DELAY_MS,
      });
      if (!result.ok) {
        this.markFailed(
          jobId,
          result.message ?? `Discord upload failed (${result.code}).`,
        );
        return;
      }

      this.updateJob(jobId, {
        status: 'uploaded',
        clearError: true,
        completedAt: Date.now(),
      });
      console.info(
        '[DiscordAuto] Uploaded death clip:',
        `${job.playerName} at ${formatFightTime(job.deathTimestamp)}`,
        job.povSource === 'cloud'
          ? `cloud POV (${job.povOwnerName})`
          : `local POV (${job.povOwnerName})`,
      );
    } catch (err) {
      this.markFailed(
        jobId,
        err instanceof Error ? err.message : 'Could not upload the death clip.',
      );
    } finally {
      if (tempClipPath) {
        await fs.promises
          .rm(tempClipPath, { force: true })
          .catch(() => undefined);
      }
    }
  }

  private markFailed(jobId: string, message: string): void {
    const job = this.updateJob(jobId, {
      status: 'failed',
      error: message || 'The Discord upload failed.',
    });
    if (!job) {
      return;
    }
    console.warn(
      '[DiscordAuto] Death clip upload failed:',
      `${job.playerName} at ${formatFightTime(job.deathTimestamp)}`,
      message,
    );
    const summary = `${job.playerName} at ${formatFightTime(
      job.deathTimestamp,
    )}`;
    const notificationMessage = `Discord clip upload failed for ${summary}. ${message}`;
    notifyRenderer('discordClipFailed', {
      jobId: job.id,
      title: 'Discord clip upload failed',
      message: notificationMessage,
    });
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: 'Discord clip upload failed',
          body: notificationMessage,
        }).show();
      }
    } catch {
      // The in-app toast and upload log still carry the failure.
    }
  }
}

const service = new DiscordDeathClipService();

export function initializeDiscordDeathClips(cfg: IConfigService): void {
  service.initialize(cfg);
}

export function getDiscordDeathClipService(): DiscordDeathClipService {
  return service;
}
