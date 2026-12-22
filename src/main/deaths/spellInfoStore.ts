/**
 * Fetches and caches plain-text spell descriptions from Wowhead's public
 * tooltip endpoint. Cache lives in app data beside the other death-panel
 * files (never in the WCR video storage directory).
 */

import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { parseWowheadSpellInfo } from './spellInfo';
import type { SpellInfo } from './types';

const CACHE_VERSION = 3;
const FETCH_TIMEOUT_MS = 8000;
const MAX_CONCURRENT_FETCHES = 4;
const MAX_IDS_PER_REQUEST = 80;

type SpellInfoCache = {
  version: number;
  spells: Record<string, SpellInfo>;
};

function cacheFile(): string {
  return path.join(app.getPath('userData'), 'deaths', 'spellInfo.json');
}

function readCache(): Record<string, SpellInfo> {
  try {
    const raw = fs.readFileSync(cacheFile(), 'utf8');
    const entry = JSON.parse(raw) as SpellInfoCache;
    if (entry.version !== CACHE_VERSION || !entry.spells) {
      return {};
    }
    const out: Record<string, SpellInfo> = {};
    for (const [key, value] of Object.entries(entry.spells)) {
      if (
        value &&
        typeof value.id === 'number' &&
        typeof value.name === 'string' &&
        typeof value.description === 'string' &&
        typeof value.hasDuration === 'boolean' &&
        (value.icon === undefined || typeof value.icon === 'string')
      ) {
        out[key] = value;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeCache(spells: Record<string, SpellInfo>): void {
  try {
    const file = cacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const entry: SpellInfoCache = { version: CACHE_VERSION, spells };
    fs.writeFileSync(file, JSON.stringify(entry), 'utf8');
  } catch (err) {
    console.warn('[Deaths] Failed to write spell info cache:', err);
  }
}

async function fetchSpellInfo(id: number): Promise<SpellInfo | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://nether.wowhead.com/tooltip/spell/${id}?locale=0`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      },
    );
    if (!res.ok) {
      return undefined;
    }
    return parseWowheadSpellInfo(id, await res.json());
  } catch (err) {
    console.warn(`[Deaths] Spell description fetch failed for ${id}:`, err);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Look up descriptions for spell IDs, fetching only cache misses. */
export async function getSpellInfos(
  ids: number[],
): Promise<Record<string, SpellInfo>> {
  const unique = [
    ...new Set(
      ids
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ].slice(0, MAX_IDS_PER_REQUEST);
  if (unique.length === 0) {
    return {};
  }

  const cache = readCache();
  const out: Record<string, SpellInfo> = {};
  const missing: number[] = [];
  for (const id of unique) {
    const hit = cache[String(id)];
    if (hit) {
      out[String(id)] = hit;
    } else {
      missing.push(id);
    }
  }

  let changed = false;
  const queue = [...missing];
  const worker = async () => {
    for (;;) {
      const id = queue.shift();
      if (id === undefined) {
        return;
      }
      const info = await fetchSpellInfo(id);
      if (info) {
        cache[String(id)] = info;
        out[String(id)] = info;
        changed = true;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(MAX_CONCURRENT_FETCHES, queue.length) }, () =>
      worker(),
    ),
  );

  if (changed) {
    writeCache(cache);
  }
  return out;
}
