/**
 * Disk cache for pull death annotations, stored under the app's userData
 * directory (never in the WCR video storage directory).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { RendererVideo } from '../types';
import type { PullAnnotations } from './types';

const CACHE_VERSION = 1;

type CachedEntry = {
  version: number;
  cachedAt: number;
  annotations: PullAnnotations;
};

function cacheDir(): string {
  return path.join(app.getPath('userData'), 'deaths');
}

/** Stable cache filename for a pull (video name + start + own player GUID). */
function cacheFileFor(video: RendererVideo): string {
  const key = [
    video.videoName,
    video.start ?? '',
    video.duration ?? '',
    video.player?._GUID ?? '',
  ].join('|');
  const hash = crypto.createHash('sha1').update(key).digest('hex');
  return path.join(cacheDir(), `${hash}.json`);
}

export function readDeathCache(
  video: RendererVideo,
): PullAnnotations | undefined {
  try {
    const raw = fs.readFileSync(cacheFileFor(video), 'utf8');
    const entry = JSON.parse(raw) as CachedEntry;
    if (entry.version !== CACHE_VERSION || !entry.annotations) {
      return undefined;
    }
    return entry.annotations;
  } catch {
    return undefined;
  }
}

export function writeDeathCache(
  video: RendererVideo,
  annotations: PullAnnotations,
): void {
  try {
    const dir = cacheDir();
    fs.mkdirSync(dir, { recursive: true });
    const entry: CachedEntry = {
      version: CACHE_VERSION,
      cachedAt: Date.now(),
      annotations,
    };
    fs.writeFileSync(cacheFileFor(video), JSON.stringify(entry), 'utf8');
  } catch (err) {
    console.warn('[Deaths] Failed to write annotation cache:', err);
  }
}

export function clearDeathCache(video: RendererVideo): void {
  try {
    fs.unlinkSync(cacheFileFor(video));
  } catch {
    // Nothing to clear.
  }
}
