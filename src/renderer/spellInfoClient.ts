import type { SpellInfo } from 'main/deaths/types';

export const WOWHEAD_ICON_BASE =
  'https://wow.zamimg.com/images/wow/icons/large/';

export function spellIconUrl(icon?: string): string | undefined {
  return icon ? `${WOWHEAD_ICON_BASE}${icon}.jpg` : undefined;
}

const spellCache: Record<string, SpellInfo> = {};
const pendingIds = new Set<number>();
let pendingBatch: Promise<void> | undefined;

function pick(ids: number[]): Record<string, SpellInfo> {
  const out: Record<string, SpellInfo> = {};
  for (const id of ids) {
    const value = spellCache[String(id)];
    if (value) {
      out[String(id)] = value;
    }
  }
  return out;
}

/**
 * Share spell info (including icon slugs) between the deaths panel and cue
 * surfaces so the same spell is not fetched twice.
 */
export async function loadSpellInfos(
  ids: number[],
): Promise<Record<string, SpellInfo>> {
  const unique = [
    ...new Set(ids.filter((id) => Number.isFinite(id) && id > 0)),
  ];
  const missing = unique.filter((id) => !(String(id) in spellCache));
  if (missing.length === 0) {
    return pick(unique);
  }
  for (const id of missing) {
    pendingIds.add(id);
  }
  if (!pendingBatch) {
    pendingBatch = Promise.resolve()
      .then(async () => {
        const toFetch = [...pendingIds];
        pendingIds.clear();
        pendingBatch = undefined;
        if (toFetch.length === 0) {
          return;
        }
        try {
          const result =
            await window.electron.ipcRenderer.getSpellInfo(toFetch);
          for (const [key, value] of Object.entries(result ?? {})) {
            if (value) {
              spellCache[key] = value;
            }
          }
        } catch (err) {
          console.warn('[Cues] Could not load spell info:', err);
        }
      })
      .catch(() => undefined);
  }
  await pendingBatch;
  return pick(unique);
}
