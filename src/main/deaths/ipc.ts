/**
 * Main-process IPC handlers for the deaths panel.
 */

import { ipcMain } from 'electron';
import type { IConfigService } from '../../config/ConfigService';
import type { RendererVideo } from '../types';
import { readDeathCache, writeDeathCache } from './cache';
import { analyzePull } from './engine';
import { findLogFileForPull } from './logFile';
import type { PullAnnotations } from './types';

function emptyResult(error: string): PullAnnotations {
  return { encounterStartMs: 0, logFile: '', deaths: [], error };
}

/** Short player name without realm suffix. */
function baseName(name: string | undefined): string | undefined {
  if (!name) {
    return undefined;
  }
  const dash = name.indexOf('-');
  return dash > 0 ? name.slice(0, dash) : name;
}

async function analyzeVideo(
  cfg: IConfigService,
  video: RendererVideo,
): Promise<PullAnnotations> {
  const cached = readDeathCache(video);
  if (cached) {
    return cached;
  }

  if (!video.start || !video.duration) {
    return emptyResult('Video has no start time or duration');
  }

  const logsDir = cfg.get<string>('retailLogPath');
  if (!logsDir) {
    return emptyResult('No retail combat log path configured');
  }

  const logFile = findLogFileForPull(logsDir, video.start);
  if (!logFile) {
    return emptyResult(
      'No local combat log file covers this pull (logs may have been cleared)',
    );
  }

  const ownPlayerName = baseName(video.player?._name);
  const ownPlayerGuid = video.player?._GUID;

  const specByGuid: Record<string, number> = {};
  for (const combatant of video.combatants ?? []) {
    if (combatant._GUID && combatant._specID && combatant._specID > 0) {
      specByGuid[combatant._GUID] = combatant._specID;
    }
  }
  if (video.player?._GUID && video.player._specID && video.player._specID > 0) {
    specByGuid[video.player._GUID] = video.player._specID;
  }

  const annotations: PullAnnotations = await analyzePull({
    logFile,
    pullStartMs: video.start,
    pullDurationSec: video.duration,
    encounterId: video.encounterID,
    encounterName: video.encounterName,
    ownPlayerName,
    ownPlayerGuid,
    specByGuid,
  });

  if (!annotations.error) {
    writeDeathCache(video, annotations);
  }
  return annotations;
}

/** Register deaths-related IPC handlers. Call once from Manager setup. */
export function registerDeathsIpc(cfg: IConfigService): void {
  ipcMain.handle('deaths:analyze', async (_event, video: RendererVideo) => {
    try {
      return await analyzeVideo(cfg, video);
    } catch (err) {
      console.error('[Deaths] Analysis failed:', err);
      return emptyResult(err instanceof Error ? err.message : String(err));
    }
  });
}
