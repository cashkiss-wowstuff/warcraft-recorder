/**
 * Pure rules for the Discord death-clip auto-upload pipeline.
 */

import crypto from 'node:crypto';
import { VideoCategory } from '../../types/VideoCategory';
import type { RendererVideo } from '../types';
import type {
  ClipTimingSettings,
  DeathClipJob,
  DeathClipJobStatus,
  DeathFacts,
  DiscordDeathUploadFilter,
} from './types';

export const DEFAULT_DISCORD_CLIP_TIMING: ClipTimingSettings = {
  clipBeforeSec: 10,
  clipAfterSec: 5,
};

export const AUDIENCE_FILTER_ME_ALIAS = 'me';
const AUDIENCE_FILTER_EXCLUDE_PREFIX = '!';

export const DEFAULT_DISCORD_DEATH_UPLOAD_FILTER: DiscordDeathUploadFilter = {
  mode: 'everyone',
  players: [],
};
export const MAX_FILTER_PLAYERS = 100;

/** WCR's death panel maps death timestamps onto the recording with this offset. */
export const DEATH_VIDEO_SYNC_OFFSET_SEC = 2;
export const PULL_END_GUARD_SEC = 5;
export const MASS_DEATH_WINDOW_SEC = 3;
export const MASS_DEATH_MIN_COUNT = 3;
export const DEFAULT_MAX_AUTO_UPLOADS_PER_PULL = 3;
export const MIN_AUTO_UPLOADS_PER_PULL = 1;
export const MAX_AUTO_UPLOADS_PER_PULL = 50;
const CLIP_EPSILON_SEC = 0.001;

export type EligibleDeath = {
  fact: DeathFacts;
  clipOffsetSec: number;
  clipDurationSec: number;
};

export type CloudPovVideo = Pick<
  RendererVideo,
  'videoName' | 'cloud' | 'category' | 'uniqueHash' | 'start' | 'player'
>;

/**
 * Match the millisecond timestamps used by the combat log to the recording.
 * The same +2s sync offset is used by WCR's death panel clip buttons.
 */
export function deathVideoTimeSec(deathTimestamp: number): number {
  return deathTimestamp + DEATH_VIDEO_SYNC_OFFSET_SEC;
}

/**
 * Pick the friendly deaths eligible for Discord from a pull, applying the
 * self-resurrection exemption, rolling mass-death filter, end-of-pull guard
 * and clip clamping. Returned deaths are ordered by death time.
 */
export function selectEligibleDeaths(args: {
  deaths: DeathFacts[];
  encounterDurationSec?: number;
  recordingDurationSec: number;
  timing?: ClipTimingSettings;
}): EligibleDeath[] {
  const timing = args.timing ?? DEFAULT_DISCORD_CLIP_TIMING;
  const recordingDuration = args.recordingDurationSec;
  if (!Number.isFinite(recordingDuration) || recordingDuration <= 0) {
    return [];
  }

  const encounterDuration =
    args.encounterDurationSec !== undefined &&
    Number.isFinite(args.encounterDurationSec) &&
    args.encounterDurationSec > 0
      ? args.encounterDurationSec
      : recordingDuration;

  const inEncounter = args.deaths
    .filter(
      (death) =>
        !death.selfResurrection &&
        Number.isFinite(death.timestamp) &&
        death.timestamp >= 0 &&
        death.timestamp <= encounterDuration + CLIP_EPSILON_SEC,
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  // Ignore every death in any group of MASS_DEATH_MIN_COUNT or more friendly
  // deaths spanning at most MASS_DEATH_WINDOW_SEC seconds (inclusive).
  // Groups can overlap; one member can belong to several qualifying groups.
  const dropped = new Set<DeathFacts>();
  for (let i = 0; i < inEncounter.length; i += 1) {
    let j = i;
    while (
      j + 1 < inEncounter.length &&
      inEncounter[j + 1].timestamp - inEncounter[i].timestamp <=
        MASS_DEATH_WINDOW_SEC + CLIP_EPSILON_SEC
    ) {
      j += 1;
    }
    if (j - i + 1 >= MASS_DEATH_MIN_COUNT) {
      for (let k = i; k <= j; k += 1) {
        dropped.add(inEncounter[k]);
      }
    }
  }

  const eligible: EligibleDeath[] = [];
  for (const fact of inEncounter) {
    if (dropped.has(fact)) {
      continue;
    }
    // Deaths in the last 5 seconds of the encounter are never clipped.
    if (
      fact.timestamp >=
      encounterDuration - PULL_END_GUARD_SEC - CLIP_EPSILON_SEC
    ) {
      continue;
    }

    const offset = Math.max(
      0,
      deathVideoTimeSec(fact.timestamp) - timing.clipBeforeSec,
    );
    const available = recordingDuration - offset;
    if (available <= CLIP_EPSILON_SEC) {
      continue;
    }
    const duration = Math.min(
      timing.clipBeforeSec + timing.clipAfterSec,
      available,
    );
    if (duration <= CLIP_EPSILON_SEC) {
      continue;
    }

    eligible.push({
      fact,
      clipOffsetSec: Math.round(offset * 1000) / 1000,
      clipDurationSec: Math.round(duration * 1000) / 1000,
    });
  }
  return eligible;
}

/** Auto pipeline handles the first `maxDeaths` allowed deaths of a pull. */
export function selectAutoUploadDeaths(args: {
  deaths: DeathFacts[];
  encounterDurationSec?: number;
  recordingDurationSec: number;
  timing?: ClipTimingSettings;
  maxDeaths?: number;
  filter?: DiscordDeathUploadFilter;
}): EligibleDeath[] {
  const requested = args.maxDeaths ?? DEFAULT_MAX_AUTO_UPLOADS_PER_PULL;
  const limit = Number.isFinite(requested)
    ? Math.min(
        MAX_AUTO_UPLOADS_PER_PULL,
        Math.max(MIN_AUTO_UPLOADS_PER_PULL, Math.floor(requested)),
      )
    : DEFAULT_MAX_AUTO_UPLOADS_PER_PULL;
  return selectEligibleDeaths(args)
    .filter(({ fact }) => deathMatchesUploadFilter(fact, args.filter))
    .slice(0, limit);
}

/**
 * Trim, normalize, short-name, de-duplicate, and cap a player filter list.
 * A leading "!" marks an exclusion; "me" aliases the local player.
 */
export function normalizeFilterPlayerNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const players: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') {
      continue;
    }
    const trimmed = entry.trim();
    if (!trimmed) {
      continue;
    }
    const excluded = trimmed.startsWith(AUDIENCE_FILTER_EXCLUDE_PREFIX);
    const body = (
      excluded ? trimmed.slice(AUDIENCE_FILTER_EXCLUDE_PREFIX.length) : trimmed
    ).trim();
    if (!body) {
      continue;
    }
    const short = shortPlayerName(body).trim();
    if (!short) {
      continue;
    }
    const isMe = short.toLowerCase() === AUDIENCE_FILTER_ME_ALIAS;
    const name = isMe ? AUDIENCE_FILTER_ME_ALIAS : short.slice(0, 64);
    const token = excluded ? `${AUDIENCE_FILTER_EXCLUDE_PREFIX}${name}` : name;
    const key = token.toLowerCase();
    if (!name || seen.has(key)) {
      continue;
    }
    seen.add(key);
    players.push(token);
    if (players.length >= MAX_FILTER_PLAYERS) {
      break;
    }
  }
  return players;
}

/** Validate stored or submitted settings, falling back to everyone. */
export function normalizeDeathUploadFilter(
  value: unknown,
): DiscordDeathUploadFilter {
  const raw =
    value && typeof value === 'object'
      ? (value as {
          mode?: unknown;
          specificMode?: unknown;
          players?: unknown;
        })
      : {};
  let players = normalizeFilterPlayerNames(raw.players);
  // Compatibility with older include/exclude settings: exclusions become !Name.
  if (raw.specificMode === 'exclude') {
    players = normalizeFilterPlayerNames(
      players.map((entry) =>
        entry.startsWith(AUDIENCE_FILTER_EXCLUDE_PREFIX)
          ? entry
          : `${AUDIENCE_FILTER_EXCLUDE_PREFIX}${entry}`,
      ),
    );
  }
  return {
    mode: raw.mode === 'own' || raw.mode === 'specific' ? raw.mode : 'everyone',
    players,
  };
}

/** Decide whether one death is in the configured auto-upload audience. */
export function deathMatchesUploadFilter(
  death: Pick<DeathFacts, 'name' | 'isOwn'>,
  filter?: DiscordDeathUploadFilter,
): boolean {
  const normalized = normalizeDeathUploadFilter(filter);
  if (normalized.mode === 'everyone') {
    return true;
  }
  if (normalized.mode === 'own') {
    return death.isOwn;
  }
  if (normalized.players.length === 0) {
    return false;
  }
  const playerName = shortPlayerName(death.name).toLowerCase();
  const matchesEntry = (token: string): boolean => {
    const excluded = token.startsWith(AUDIENCE_FILTER_EXCLUDE_PREFIX);
    const raw = excluded
      ? token.slice(AUDIENCE_FILTER_EXCLUDE_PREFIX.length)
      : token;
    if (raw.toLowerCase() === AUDIENCE_FILTER_ME_ALIAS) {
      return death.isOwn;
    }
    return (
      Boolean(playerName) && shortPlayerName(raw).toLowerCase() === playerName
    );
  };
  if (
    normalized.players.some(
      (entry) =>
        entry.startsWith(AUDIENCE_FILTER_EXCLUDE_PREFIX) && matchesEntry(entry),
    )
  ) {
    return false;
  }
  const inclusions = normalized.players.filter(
    (entry) => !entry.startsWith(AUDIENCE_FILTER_EXCLUDE_PREFIX),
  );
  return inclusions.length === 0 || inclusions.some(matchesEntry);
}

/** In-fight elapsed time: MM:SS, or H:MM:SS after an hour. */
export function formatFightTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${pad(minutes)}:${pad(secs)}`;
}

function cleanName(name: string | undefined, fallback: string): string {
  const trimmed = (name ?? '').trim();
  return trimmed || fallback;
}

/** WoW player names arrive as "Name-Realm-US"; captions use short names. */
export function shortPlayerName(name: string | undefined): string {
  const clean = cleanName(name, '');
  if (!clean) {
    return '';
  }
  const idx = clean.indexOf('-');
  return idx > 0 ? clean.slice(0, idx) : clean;
}

export function buildLocalCaption(
  playerName: string,
  deathTimestamp: number,
  localPovOwner: string,
): string {
  return `**${cleanName(playerName, 'Unknown')}** died at ${formatFightTime(
    deathTimestamp,
  )} — local POV (${cleanName(localPovOwner, 'local player')})`;
}

export function buildCloudCaption(
  playerName: string,
  deathTimestamp: number,
  cloudPovOwner: string,
): string {
  return `**${cleanName(playerName, 'Unknown')}** died at ${formatFightTime(
    deathTimestamp,
  )} — cloud POV (${cleanName(cloudPovOwner, 'unknown player')})`;
}

export function deterministicId(
  parts: Array<string | number | undefined>,
): string {
  return crypto
    .createHash('sha1')
    .update(
      parts.map((part) => (part === undefined ? '' : String(part))).join('|'),
    )
    .digest('hex')
    .slice(0, 32);
}

export function deathKeyFor(args: {
  pullVideoName: string;
  pullUniqueHash?: string;
  playerGuid?: string;
  playerName: string;
  deathTimestamp: number;
}): string {
  return deterministicId([
    'death',
    args.pullUniqueHash ?? args.pullVideoName,
    args.playerGuid ?? args.playerName,
    args.deathTimestamp.toFixed(2),
  ]);
}

export function createLocalDeathClipJob(args: {
  pullVideoName: string;
  pullUniqueHash?: string;
  pullStartMs?: number;
  pullDurationSec: number;
  encounterName?: string;
  localVideoPath: string;
  localPlayerName?: string;
  death: EligibleDeath;
  now: number;
}): DeathClipJob {
  const playerName = shortPlayerName(args.death.fact.name) || 'Unknown';
  const playerGuid = args.death.fact.guid || playerName;
  const povOwnerName = shortPlayerName(args.localPlayerName) || 'local player';
  const deathKey = deathKeyFor({
    pullVideoName: args.pullVideoName,
    pullUniqueHash: args.pullUniqueHash,
    playerGuid,
    playerName,
    deathTimestamp: args.death.fact.timestamp,
  });
  return {
    id: deterministicId([deathKey, 'local']),
    deathKey,
    povSource: 'local',
    povOwnerName,
    playerName,
    playerGuid,
    deathTimestamp: args.death.fact.timestamp,
    pullVideoName: args.pullVideoName,
    pullUniqueHash: args.pullUniqueHash,
    pullStartMs: args.pullStartMs,
    pullDurationSec: args.pullDurationSec,
    encounterName: args.encounterName,
    clipOffsetSec: args.death.clipOffsetSec,
    clipDurationSec: args.death.clipDurationSec,
    localVideoPath: args.localVideoPath,
    caption: buildLocalCaption(
      playerName,
      args.death.fact.timestamp,
      povOwnerName,
    ),
    status: 'pending',
    createdAt: args.now,
    updatedAt: args.now,
  };
}

export function isSamePull(
  localJob: DeathClipJob,
  cloudVideo: CloudPovVideo,
): boolean {
  if (localJob.pullUniqueHash && cloudVideo.uniqueHash) {
    return localJob.pullUniqueHash === cloudVideo.uniqueHash;
  }
  return (
    localJob.pullStartMs !== undefined &&
    cloudVideo.start !== undefined &&
    Math.abs(localJob.pullStartMs - cloudVideo.start) <= 5000
  );
}

/** Find the dead player's cloud POV for a local death job's pull. */
export function findCloudPovForJob(
  localJob: DeathClipJob,
  videos: CloudPovVideo[],
): CloudPovVideo | undefined {
  if (localJob.povSource !== 'local') {
    return undefined;
  }
  const target = localJob.playerName.toLowerCase();
  return videos.find((video) => {
    if (
      !video.cloud ||
      video.category !== VideoCategory.Raids ||
      !isSamePull(localJob, video)
    ) {
      return false;
    }
    return shortPlayerName(video.player?._name).toLowerCase() === target;
  });
}

export function createCloudDeathClipJob(
  localJob: DeathClipJob,
  cloudVideo: CloudPovVideo,
  now: number,
): DeathClipJob {
  const cloudOwner =
    shortPlayerName(cloudVideo.player?._name) || localJob.playerName;
  return {
    id: deterministicId([
      localJob.pullUniqueHash ?? localJob.pullVideoName,
      localJob.playerGuid || localJob.playerName,
      localJob.deathTimestamp.toFixed(2),
      'cloud',
      cloudVideo.videoName,
    ]),
    deathKey: localJob.deathKey,
    povSource: 'cloud',
    povOwnerName: cloudOwner,
    playerName: localJob.playerName,
    playerGuid: localJob.playerGuid,
    deathTimestamp: localJob.deathTimestamp,
    pullVideoName: localJob.pullVideoName,
    pullUniqueHash: localJob.pullUniqueHash,
    pullStartMs: localJob.pullStartMs,
    pullDurationSec: localJob.pullDurationSec,
    encounterName: localJob.encounterName,
    clipOffsetSec: localJob.clipOffsetSec,
    clipDurationSec: localJob.clipDurationSec,
    cloudVideoName: cloudVideo.videoName,
    caption: buildCloudCaption(
      localJob.playerName,
      localJob.deathTimestamp,
      cloudOwner,
    ),
    status: 'available',
    createdAt: now,
    updatedAt: now,
  };
}

export function canRetryJob(status: DeathClipJobStatus): boolean {
  return (
    status === 'failed' || status === 'needs-check' || status === 'available'
  );
}
