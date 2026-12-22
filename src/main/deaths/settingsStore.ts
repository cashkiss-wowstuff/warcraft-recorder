/**
 * Local storage for the fork-specific deaths panel settings (clip timing),
 * kept under userData so WCR's own config schema is left untouched.
 */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { ClipTimingSettings } from './types';

export const DEFAULT_CLIP_TIMING: ClipTimingSettings = {
  clipBeforeSec: 20,
  clipAfterSec: 4,
};

export const CLIP_BEFORE_MAX_SEC = 120;
export const CLIP_AFTER_MAX_SEC = 60;

type StoredSettings = { clipBeforeSec?: unknown; clipAfterSec?: unknown };

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'deaths', 'settings.json');
}

function readStored(): StoredSettings {
  try {
    const raw = fs.readFileSync(settingsFile(), 'utf8');
    const parsed = JSON.parse(raw) as StoredSettings;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeValue(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(num)));
}

/** Normalize raw clip timing values into safe whole seconds. */
export function normalizeClipTiming(input: {
  clipBeforeSec?: unknown;
  clipAfterSec?: unknown;
}): ClipTimingSettings {
  return {
    clipBeforeSec: normalizeValue(
      input.clipBeforeSec,
      DEFAULT_CLIP_TIMING.clipBeforeSec,
      0,
      CLIP_BEFORE_MAX_SEC,
    ),
    clipAfterSec: normalizeValue(
      input.clipAfterSec,
      DEFAULT_CLIP_TIMING.clipAfterSec,
      0,
      CLIP_AFTER_MAX_SEC,
    ),
  };
}

export function getClipTiming(): ClipTimingSettings {
  return normalizeClipTiming(readStored());
}

/**
 * The player's explicitly saved WCR death-clip timing, if they ever saved one
 * from the Deaths settings. Absence means WCR's built-in 20s/4s defaults were
 * never chosen, so the Discord auto pipeline can use its own 10s/5s default.
 */
export function getExplicitClipTiming(): ClipTimingSettings | undefined {
  const stored = readStored();
  if (stored.clipBeforeSec === undefined && stored.clipAfterSec === undefined) {
    return undefined;
  }
  return normalizeClipTiming(stored);
}

export function setClipTiming(
  clipBeforeSec: number,
  clipAfterSec: number,
): ClipTimingSettings {
  const normalized = normalizeClipTiming({ clipBeforeSec, clipAfterSec });
  const file = settingsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(normalized, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  return normalized;
}
