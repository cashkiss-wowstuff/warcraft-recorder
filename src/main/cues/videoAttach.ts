/**
 * Shared helpers mapping WCR raid video metadata to a pull identity.
 * Video metadata `start` is already at whole-second precision.
 */

import { calibrationChamberEncounters } from 'main/constants';
import { VideoCategory } from '../../types/VideoCategory';
import type { Metadata } from '../types';
import type { PullIdentity } from './types';

export function baseCharacterName(
  name: string | undefined,
): string | undefined {
  if (!name) {
    return undefined;
  }
  const base = name.split('-')[0]?.trim();
  return base || undefined;
}

export function identityFromVideoMetadata(
  metadata: Partial<Metadata> | undefined,
): PullIdentity | undefined {
  if (!metadata || metadata.category !== VideoCategory.Raids) {
    return undefined;
  }
  const encounterId = metadata.encounterID;
  const difficultyId = metadata.difficultyID;
  const start = metadata.start;
  const playerGuid = metadata.player?._GUID;
  if (
    !encounterId ||
    !difficultyId ||
    !playerGuid ||
    typeof start !== 'number' ||
    !Number.isFinite(start) ||
    start <= 0 ||
    calibrationChamberEncounters.includes(encounterId)
  ) {
    return undefined;
  }

  const playerName = metadata.player?._name;
  return {
    playerGuid,
    encounterId,
    difficultyId,
    start: Math.floor(start / 1000) * 1000,
    encounterName: metadata.encounterName,
    playerName,
    specId: metadata.player?._specID,
    characterName: baseCharacterName(playerName),
  };
}

export function metadataMatchesIdentity(
  metadata: Partial<Metadata> | undefined,
  identity: PullIdentity,
): boolean {
  const other = identityFromVideoMetadata(metadata);
  if (!other) {
    return false;
  }
  return (
    other.playerGuid === identity.playerGuid &&
    other.encounterId === identity.encounterId &&
    other.difficultyId === identity.difficultyId &&
    other.start === Math.floor(identity.start / 1000) * 1000
  );
}
