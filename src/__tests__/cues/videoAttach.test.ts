/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  baseCharacterName,
  identityFromVideoMetadata,
  metadataMatchesIdentity,
} from 'main/cues/videoAttach';
import { VideoCategory } from 'types/VideoCategory';
import { OWN, START, identity } from 'testFixtures/cueFixtures';

const raidMetadata = {
  category: VideoCategory.Raids,
  encounterID: 3421,
  difficultyID: 16,
  start: START + 1_999,
  encounterName: 'Test Boss',
  player: {
    _GUID: OWN,
    _name: 'Norm-Illidan',
    _specID: 62,
  },
} as any;

describe('video metadata to pull identity attachment', () => {
  it('maps a raid video to a second-precision pull identity', () => {
    expect(identityFromVideoMetadata(raidMetadata)).toEqual({
      playerGuid: OWN,
      encounterId: 3421,
      difficultyId: 16,
      start: START + 1_000,
      encounterName: 'Test Boss',
      playerName: 'Norm-Illidan',
      specId: 62,
      characterName: 'Norm',
    });
    expect(baseCharacterName('Norm-Illidan')).toBe('Norm');
    expect(baseCharacterName('  Norm - Illidan ')).toBe('Norm');
    expect(baseCharacterName('-Illidan')).toBeUndefined();
    expect(baseCharacterName(undefined)).toBeUndefined();
  });

  it('rejects non-raid, incomplete, non-finite, non-positive, and calibration metadata', () => {
    const invalid: Array<Record<string, unknown>> = [
      {},
      { ...raidMetadata, category: VideoCategory.MythicPlus },
      { ...raidMetadata, encounterID: 0 },
      { ...raidMetadata, difficultyID: 0 },
      { ...raidMetadata, player: { ...raidMetadata.player, _GUID: '' } },
      { ...raidMetadata, start: 0 },
      { ...raidMetadata, start: -1_000 },
      { ...raidMetadata, start: Number.NaN },
      { ...raidMetadata, start: Number.POSITIVE_INFINITY },
      { ...raidMetadata, start: '1700000000000' },
      { ...raidMetadata, encounterID: 3741 },
    ];
    for (const metadata of invalid) {
      expect(identityFromVideoMetadata(metadata as any)).toBeUndefined();
    }
    expect(identityFromVideoMetadata(undefined)).toBeUndefined();
  });

  it('matches metadata to an identity across floored second precision and rejects mismatches', () => {
    const ident = identity({ start: START + 1_000 });
    expect(metadataMatchesIdentity(raidMetadata, ident)).toBe(true);
    expect(
      metadataMatchesIdentity(
        { ...raidMetadata, start: START + 1_500 },
        identity({ start: START + 1_000 }),
      ),
    ).toBe(true);

    expect(
      metadataMatchesIdentity(
        raidMetadata,
        identity({ playerGuid: 'Player-1-other' }),
      ),
    ).toBe(false);
    expect(
      metadataMatchesIdentity(raidMetadata, identity({ encounterId: 9999 })),
    ).toBe(false);
    expect(
      metadataMatchesIdentity(raidMetadata, identity({ difficultyId: 17 })),
    ).toBe(false);
    expect(
      metadataMatchesIdentity(raidMetadata, identity({ start: START + 2_000 })),
    ).toBe(false);
    expect(
      metadataMatchesIdentity(
        { ...raidMetadata, category: VideoCategory.Manual },
        ident,
      ),
    ).toBe(false);
    expect(metadataMatchesIdentity(undefined, ident)).toBe(false);
  });
});
