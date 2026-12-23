/**
 * Types describing the death analysis for a single pull.
 *
 * These are produced by the pure engine in src/main/deaths/engine.ts and
 * consumed by the main process (cache/IPC) and the renderer panel.
 */

export type KillingBlow = {
  abilityId: number;
  abilityName: string;
  amount: number;
  overkill: number;
  hpAfter: number;
  maxHp: number;
  sourceName: string;
  sourceGuid: string;
  /** Seconds from encounter start. */
  at: number;
};

import type { DefensiveOption } from './defensives';
import type { CueCard } from '../cues/types';

export type { DefensiveOption };

export type AuraFact = {
  id: number;
  name: string;
  sourceName: string;
  /** True when the source is the player themself. */
  selfApplied: boolean;
  /** Seconds from encounter start when this aura was applied. */
  appliedAt?: number;
  /**
   * Seconds from encounter start when this aura ended. Present for debuffs
   * that dropped shortly before death (kept for a short lookback window).
   */
  removedAt?: number;
};

export type SpellInfo = {
  id: number;
  name: string;
  description: string;
  /** Whether the aura has a duration (from Wowhead's buff tooltip timer). */
  hasDuration: boolean;
  /** Wowhead icon slug, e.g. `spell_nature_spiritarmor`. */
  icon?: string;
};

export type DeathFacts = {
  name: string;
  guid: string;
  /** Seconds from encounter start, matching WCR's deaths[].timestamp. */
  timestamp: number;
  isOwn: boolean;
  killingBlow?: KillingBlow;
  /** Last observed HP before the killing blow. */
  hpBefore?: number;
  maxHp?: number;
  /** Defensive/critical buffs running on the player at death. */
  defensives: AuraFact[];
  /** Last defensive cast by the player before death, if any. */
  lastDefensiveCast?: { name: string; at: number; beforeDeath: number };
  /**
   * Each known defensive ability for the player's spec with its state at the
   * moment of death. Empty when the spec is unknown.
   */
  defensiveOptions: DefensiveOption[];
  /**
   * Debuffs on the player at death (excluding player-sourced ones), plus
   * debuffs that ended within the last 3s before death.
   */
  debuffs: AuraFact[];
  /** Other player deaths within +-3s of this one. */
  nearbyDeaths: { name: string; delta: number }[];
  /** Boss HP percent at the time of death, when a boss could be tracked. */
  bossPercent?: number;
  /** Player casts in the 15s leading up to death (newest last). */
  castsLast15s: { name: string; at: number }[];
  /**
   * Positive combat-log evidence that the player came back to life through a
   * class ability. The Discord auto-upload pipeline skips these deaths.
   */
  selfResurrection?: 'restitution' | 'reincarnation';
};

/** Clip timing configured from the settings page, in whole seconds. */
export type ClipTimingSettings = {
  clipBeforeSec: number;
  clipAfterSec: number;
};

/** Which friendly deaths are eligible for automatic Discord uploads. */
export type DiscordDeathUploadMode = 'everyone' | 'own' | 'specific';

export type DiscordDeathUploadFilter = {
  mode: DiscordDeathUploadMode;
  /**
   * Character names matched case-insensitively without realm suffix.
   * A leading "!" excludes the name; "me" means your own deaths.
   */
  players: string[];
};

/** Full deaths settings state shown on the settings page. */
export type DeathsSettingsState = ClipTimingSettings & {
  wclReportUrl?: string;
  /** Guild/uploader auto-detection is connected from the saved report. */
  wclSourceLabel?: string;
  hasWclCredentials: boolean;
  maxAutoUploadsPerPull: number;
  deathUploadFilter: DiscordDeathUploadFilter;
  hasDiscordWebhook: boolean;
  autoUploadEnabled: boolean;
  debugLogging: boolean;
};

export type DeathsSettingsResult = {
  settings: DeathsSettingsState;
  error?: string;
};

export type PullAnnotations = {
  encounterId?: number;
  encounterName?: string;
  encounterStartMs: number;
  encounterEndMs?: number;
  logFile: string;
  deaths: DeathFacts[];
  /** Non-fatal error describing why no annotations were produced. */
  error?: string;
  /** Cue cards derived from the same shared pull timeline. */
  cues?: CueCard[];
};

export type DeathClipPovSource = 'local' | 'cloud';

export type DeathClipJobStatus =
  | 'pending'
  | 'available'
  | 'clipping'
  | 'uploading'
  | 'uploaded'
  | 'failed'
  | 'needs-check';

export type DeathClipJob = {
  id: string;
  deathKey: string;
  povSource: DeathClipPovSource;
  /** Player whose recording this POV comes from. */
  povOwnerName: string;
  playerName: string;
  playerGuid: string;
  /** Seconds from encounter start. */
  deathTimestamp: number;
  pullVideoName: string;
  pullUniqueHash?: string;
  pullStartMs?: number;
  pullDurationSec: number;
  encounterName?: string;
  clipOffsetSec: number;
  clipDurationSec: number;
  localVideoPath?: string;
  cloudVideoName?: string;
  caption: string;
  status: DeathClipJobStatus;
  error?: string;
  /** Set once the temp clip has been rendered successfully. */
  clippedAt?: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
};

/** Per-death status shown in the Deaths panel. */
export type DiscordDeathClipStatus = {
  playerGuid: string;
  deathTimestamp: number;
  clipped: boolean;
  uploadedToDiscord: boolean;
};

export type DeathClipLogRow = {
  id: string;
  deathKey: string;
  povSource: DeathClipPovSource;
  povOwnerName: string;
  playerName: string;
  playerGuid: string;
  deathTimestamp: number;
  fightTime: string;
  fightSeconds: number;
  pullVideoName: string;
  encounterName?: string;
  caption: string;
  status: DeathClipJobStatus;
  error?: string;
  createdAt: number;
  completedAt?: number;
  canRetry: boolean;
};

export type DiscordClipAutoSettings = {
  autoUploadEnabled: boolean;
  debugLogging: boolean;
  maxAutoUploadsPerPull: number;
  deathUploadFilter: DiscordDeathUploadFilter;
};

export type DiscordClipActionResult =
  | { ok: true }
  | { ok: false; code: string; message?: string };

/** User-visible notice emitted when auto-upload state changes or falls back. */
export type DiscordClipNotice = {
  title: string;
  message: string;
  tone?: 'info' | 'error';
};

/**
 * Warcraft Logs state for a pull: whether a report URL is saved for its raid
 * night, which fight was matched, and a specific link for each death keyed by
 * `${guid}|${timestamp}`.
 */
export type WclState = {
  /** Local raid-night date (YYYY-MM-DD) the report is saved against. */
  raidNight: string;
  reportAttached: boolean;
  reportCode?: string;
  reportUrl?: string;
  reportTitle?: string;
  fightId?: number;
  fightName?: string;
  fightMatched: boolean;
  links: Record<string, string>;
  needsCredentials: boolean;
  error?: string;
};
