/**
 * Persistence for the Discord death-clip auto-upload toggle, debug flag and
 * pending/uploaded job log. Everything stays under userData.
 */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type {
  DeathClipJob,
  DiscordClipAutoSettings,
  DiscordDeathUploadFilter,
} from './types';
import {
  DEFAULT_DISCORD_DEATH_UPLOAD_FILTER,
  DEFAULT_MAX_AUTO_UPLOADS_PER_PULL,
  MAX_AUTO_UPLOADS_PER_PULL,
  MIN_AUTO_UPLOADS_PER_PULL,
  normalizeDeathUploadFilter,
} from './discordClipRules';

const AUTO_SETTINGS_FILE = 'discord-auto.json';
const JOBS_FILE = 'discord-jobs.json';
const JOB_STORE_VERSION = 1;
export const DEATH_CLIP_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const DEATH_CLIP_MAX_RESOLVED_ROWS = 1000;

function deathsDir(): string {
  return path.join(app.getPath('userData'), 'deaths');
}

function autoSettingsFile(): string {
  return path.join(deathsDir(), AUTO_SETTINGS_FILE);
}

function jobsFile(): string {
  return path.join(deathsDir(), JOBS_FILE);
}

function writeJsonFile(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

function readJsonFile(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

function normalizeMaxAutoUploadsPerPull(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_MAX_AUTO_UPLOADS_PER_PULL;
  }
  const whole = Math.floor(value);
  return whole >= MIN_AUTO_UPLOADS_PER_PULL &&
    whole <= MAX_AUTO_UPLOADS_PER_PULL
    ? whole
    : DEFAULT_MAX_AUTO_UPLOADS_PER_PULL;
}

/**
 * Report when the saved auto-upload settings file exists but cannot be
 * parsed, causing callers to fall back to defaults (auto-upload off).
 */
export function getDiscordClipAutoSettingsIssue(): string | undefined {
  const file = autoSettingsFile();
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    return 'The saved Discord auto-upload settings could not be read';
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return 'The saved Discord auto-upload settings are invalid';
    }
    const autoEnabled = (parsed as { autoUploadEnabled?: unknown })
      .autoUploadEnabled;
    if (autoEnabled !== undefined && typeof autoEnabled !== 'boolean') {
      return 'The saved Discord auto-upload switch is invalid';
    }
  } catch {
    return 'The saved Discord auto-upload settings could not be parsed';
  }
  return undefined;
}

export function getDiscordClipAutoSettings(): DiscordClipAutoSettings {
  const raw = readJsonFile(autoSettingsFile());
  const input =
    raw && typeof raw === 'object'
      ? (raw as {
          autoUploadEnabled?: unknown;
          debugLogging?: unknown;
          maxAutoUploadsPerPull?: unknown;
          deathUploadFilter?: unknown;
        })
      : {};
  return {
    autoUploadEnabled: input.autoUploadEnabled === true,
    debugLogging: input.debugLogging === true,
    maxAutoUploadsPerPull: normalizeMaxAutoUploadsPerPull(
      input.maxAutoUploadsPerPull,
    ),
    deathUploadFilter:
      input.deathUploadFilter === undefined
        ? { ...DEFAULT_DISCORD_DEATH_UPLOAD_FILTER, players: [] }
        : normalizeDeathUploadFilter(input.deathUploadFilter),
  };
}

function writeDiscordClipAutoSettings(settings: DiscordClipAutoSettings): void {
  writeJsonFile(autoSettingsFile(), {
    autoUploadEnabled: settings.autoUploadEnabled,
    debugLogging: settings.debugLogging,
    maxAutoUploadsPerPull: settings.maxAutoUploadsPerPull,
    deathUploadFilter: normalizeDeathUploadFilter(settings.deathUploadFilter),
  });
}

export function setDiscordAutoUploadEnabled(enabled: boolean): void {
  writeDiscordClipAutoSettings({
    ...getDiscordClipAutoSettings(),
    autoUploadEnabled: enabled === true,
  });
}

export function setDiscordDebugLogging(enabled: boolean): void {
  writeDiscordClipAutoSettings({
    ...getDiscordClipAutoSettings(),
    debugLogging: enabled === true,
  });
}

export function setDiscordMaxAutoUploadsPerPull(maxDeaths: number): number {
  const normalized = normalizeMaxAutoUploadsPerPull(maxDeaths);
  writeDiscordClipAutoSettings({
    ...getDiscordClipAutoSettings(),
    maxAutoUploadsPerPull: normalized,
  });
  return normalized;
}

export function setDiscordDeathUploadFilter(
  filter: DiscordDeathUploadFilter,
): DiscordDeathUploadFilter {
  const normalized = normalizeDeathUploadFilter(filter);
  writeDiscordClipAutoSettings({
    ...getDiscordClipAutoSettings(),
    deathUploadFilter: normalized,
  });
  return normalized;
}

const VALID_STATUSES = new Set([
  'pending',
  'available',
  'clipping',
  'uploading',
  'uploaded',
  'failed',
  'needs-check',
]);

function normalizeJob(raw: unknown, now: number): DeathClipJob | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const r = raw as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.deathKey !== 'string' ||
    (r.povSource !== 'local' && r.povSource !== 'cloud') ||
    typeof r.povOwnerName !== 'string' ||
    typeof r.playerName !== 'string' ||
    typeof r.playerGuid !== 'string' ||
    typeof r.deathTimestamp !== 'number' ||
    !Number.isFinite(r.deathTimestamp) ||
    typeof r.pullVideoName !== 'string' ||
    typeof r.pullDurationSec !== 'number' ||
    !Number.isFinite(r.pullDurationSec) ||
    typeof r.clipOffsetSec !== 'number' ||
    !Number.isFinite(r.clipOffsetSec) ||
    typeof r.clipDurationSec !== 'number' ||
    !Number.isFinite(r.clipDurationSec) ||
    typeof r.caption !== 'string' ||
    typeof r.status !== 'string' ||
    !VALID_STATUSES.has(r.status)
  ) {
    return undefined;
  }

  let status = r.status as DeathClipJob['status'];
  let error = typeof r.error === 'string' ? r.error : undefined;
  if (status === 'uploading') {
    // We cannot know whether Discord accepted the POST before the crash.
    status = 'needs-check';
    error = 'WCR closed during the upload. Check Discord before retrying.';
  } else if (status === 'clipping') {
    status = r.povSource === 'local' ? 'pending' : 'available';
    error = undefined;
  } else if (status === 'pending' && r.povSource === 'cloud') {
    status = 'available';
    error = undefined;
  }

  return {
    id: r.id,
    deathKey: r.deathKey,
    povSource: r.povSource,
    povOwnerName: r.povOwnerName,
    playerName: r.playerName,
    playerGuid: r.playerGuid,
    deathTimestamp: r.deathTimestamp,
    pullVideoName: r.pullVideoName,
    ...(typeof r.pullUniqueHash === 'string'
      ? { pullUniqueHash: r.pullUniqueHash }
      : {}),
    ...(typeof r.pullStartMs === 'number' && Number.isFinite(r.pullStartMs)
      ? { pullStartMs: r.pullStartMs }
      : {}),
    pullDurationSec: r.pullDurationSec,
    ...(typeof r.encounterName === 'string'
      ? { encounterName: r.encounterName }
      : {}),
    clipOffsetSec: r.clipOffsetSec,
    clipDurationSec: r.clipDurationSec,
    ...(typeof r.localVideoPath === 'string'
      ? { localVideoPath: r.localVideoPath }
      : {}),
    ...(typeof r.cloudVideoName === 'string'
      ? { cloudVideoName: r.cloudVideoName }
      : {}),
    caption: r.caption,
    status,
    ...(error ? { error } : {}),
    ...(typeof r.clippedAt === 'number' && Number.isFinite(r.clippedAt)
      ? { clippedAt: r.clippedAt }
      : {}),
    createdAt:
      typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
        ? r.createdAt
        : now,
    updatedAt:
      typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt)
        ? r.updatedAt
        : now,
    ...(typeof r.completedAt === 'number' && Number.isFinite(r.completedAt)
      ? { completedAt: r.completedAt }
      : {}),
  };
}

/** Load jobs and recover states interrupted by a previous WCR exit. */
export function loadDeathClipJobs(
  now: number = Date.now(),
  onInterruptedUpload?: (job: DeathClipJob) => void,
): DeathClipJob[] {
  const raw = readJsonFile(jobsFile());
  if (!raw || typeof raw !== 'object') {
    return [];
  }
  const stored = (raw as { jobs?: unknown }).jobs;
  if (!Array.isArray(stored)) {
    return [];
  }
  const jobs: DeathClipJob[] = [];
  for (const entry of stored) {
    const rawStatus =
      entry && typeof entry === 'object'
        ? (entry as { status?: unknown }).status
        : undefined;
    const job = normalizeJob(entry, now);
    if (!job) {
      continue;
    }
    if (rawStatus === 'uploading' && job.status === 'needs-check') {
      onInterruptedUpload?.(job);
    }
    jobs.push(job);
  }
  return jobs.sort((a, b) => b.createdAt - a.createdAt);
}

export function saveDeathClipJobs(jobs: DeathClipJob[]): void {
  writeJsonFile(jobsFile(), {
    version: JOB_STORE_VERSION,
    jobs,
  });
}

/**
 * Keep the newest 1000 ordinary rows (90-day window) and keep unresolved
 * Failed / Needs check rows until the user resolves or retries them.
 */
export function pruneDeathClipJobs(
  jobs: DeathClipJob[],
  now: number = Date.now(),
): DeathClipJob[] {
  const unresolved: DeathClipJob[] = [];
  const ordinary: DeathClipJob[] = [];
  for (const job of jobs) {
    if (job.status === 'failed' || job.status === 'needs-check') {
      unresolved.push(job);
      continue;
    }
    if (now - job.createdAt <= DEATH_CLIP_RETENTION_MS) {
      ordinary.push(job);
    }
  }
  ordinary.sort((a, b) => b.createdAt - a.createdAt);
  return [
    ...unresolved,
    ...ordinary.slice(0, DEATH_CLIP_MAX_RESOLVED_ROWS),
  ].sort((a, b) => b.createdAt - a.createdAt);
}
