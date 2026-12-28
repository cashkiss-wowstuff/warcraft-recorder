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
const withRaid = (o: Record<string, unknown>) => ({ ...raidMetadata, ...o });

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
  });

  it.each<[string, string | undefined, string | undefined]>([
    ['base name before realm', 'Norm-Illidan', 'Norm'],
    ['trimmed base name', '  Norm - Illidan ', 'Norm'],
    ['empty base before realm', '-Illidan', undefined],
    ['undefined name', undefined, undefined],
  ])('baseCharacterName handles %s', (_case, name, expected) => {
    expect(baseCharacterName(name)).toBe(expected);
  });

  it.each<[string, unknown]>([
    ['missing metadata', undefined],
    ['empty metadata', {}],
    ['non-raid category', withRaid({ category: VideoCategory.MythicPlus })],
    ['zero encounter id', withRaid({ encounterID: 0 })],
    ['zero difficulty id', withRaid({ difficultyID: 0 })],
    [
      'empty player guid',
      withRaid({ player: { ...raidMetadata.player, _GUID: '' } }),
    ],
    ['zero start', withRaid({ start: 0 })],
    ['negative start', withRaid({ start: -1_000 })],
    ['NaN start', withRaid({ start: Number.NaN })],
    ['infinite start', withRaid({ start: Number.POSITIVE_INFINITY })],
    ['string start', withRaid({ start: '1700000000000' })],
    ['calibration chamber encounter', withRaid({ encounterID: 3741 })],
  ])('rejects %s metadata', (_case, metadata) => {
    expect(identityFromVideoMetadata(metadata as any)).toBeUndefined();
  });
  const ident = identity({ start: START + 1_000 });
  it('matches metadata to an identity across floored second precision', () => {
    expect(metadataMatchesIdentity(raidMetadata, ident)).toBe(true);
    expect(
      metadataMatchesIdentity(
        withRaid({ start: START + 1_500 }),
        identity({ start: START + 1_000 }),
      ),
    ).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ['player guid', { playerGuid: 'Player-1-other' }],
    ['encounter id', { encounterId: 9999 }],
    ['difficulty id', { difficultyId: 17 }],
    ['start second', { start: START + 2_000 }],
  ])('rejects mismatched %s', (_case, overrides) => {
    expect(
      metadataMatchesIdentity(raidMetadata, identity(overrides as any)),
    ).toBe(false);
  });

  it.each<[string, unknown]>([
    ['non-raid category', withRaid({ category: VideoCategory.Manual })],
    ['undefined metadata', undefined],
  ])('metadataMatchesIdentity rejects %s', (_case, metadata) => {
    expect(metadataMatchesIdentity(metadata as any, ident)).toBe(false);
  });
});
