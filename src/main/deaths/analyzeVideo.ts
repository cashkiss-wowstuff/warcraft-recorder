/**
 * Shared "analyze deaths for a pull" helper used by both the Deaths panel IPC
 * and the Discord death-clip pipeline.
 */

import type { IConfigService } from '../../config/ConfigService';
import type { RendererVideo } from '../types';
import { readDeathCache, writeDeathCache } from './cache';
import { analyzePull } from './engine';
import { findLogFileForPull } from './logFile';
import { buildAnnotationsFromRecord } from './deathAnnotations';
import { getActiveCueService } from '../cues/cueService';
import type { PullAnnotations } from './types';

export function emptyPullAnnotations(error: string): PullAnnotations {
  return { encounterStartMs: 0, logFile: '', deaths: [], error };
}

/** Short player name without realm suffix. */
export function basePlayerName(name: string | undefined): string | undefined {
  if (!name) {
    return undefined;
  }
  const dash = name.indexOf('-');
  return dash > 0 ? name.slice(0, dash) : name;
}

export async function analyzeVideoForPull(
  cfg: IConfigService,
  video: RendererVideo,
): Promise<PullAnnotations> {
  const cueService = getActiveCueService();
  const record = cueService?.findRecordForVideo(video);
  if (cueService && record) {
    const derived = cueService.getCardsForRecord(record);
    return buildAnnotationsFromRecord(record, derived.cards);
  }

  const cached = readDeathCache(video);
  if (cached) {
    return cached;
  }

  if (!video.start || !video.duration) {
    return emptyPullAnnotations('Video has no start time or duration');
  }

  const logsDir = cfg.get<string>('retailLogPath');
  if (!logsDir) {
    return emptyPullAnnotations('No retail combat log path configured');
  }

  const logFile = findLogFileForPull(logsDir, video.start);
  if (!logFile) {
    return emptyPullAnnotations(
      'No local combat log file covers this pull (logs may have been cleared)',
    );
  }

  const ownPlayerName = basePlayerName(video.player?._name);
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
