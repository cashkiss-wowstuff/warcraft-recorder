import { VideoCategory } from 'types/VideoCategory';
import { RendererVideo } from '../../main/types';
import VideoCorrelator from '../../renderer/VideoCorrelator';

const HOUR = 60 * 60 * 1000;
const START = Date.UTC(2026, 10, 11, 2, 37, 56);

type VideoOverrides = Partial<RendererVideo> & {
  guid?: string;
  name?: string;
};

const makeVideo = (
  overrides: VideoOverrides & { guid: string; name: string },
): RendererVideo =>
  ({
    category: VideoCategory.Raids,
    start: START,
    duration: 300,
    result: false,
    encounterID: 123,
    difficultyID: 16,
    uniqueHash: 'same-pull-hash',
    videoName: `${overrides.name}-video`,
    uniqueId: `${overrides.name}-video`,
    cloud: true,
    player: { _GUID: overrides.guid, _name: overrides.name },
    ...overrides,
  }) as RendererVideo;

const makePair = (
  overrides: { reference?: VideoOverrides; candidate?: VideoOverrides } = {},
) => ({
  reference: makeVideo({
    guid: 'guid-ref',
    name: 'reference',
    start: START,
    duration: 300,
    videoName: 'reference-video',
    ...overrides.reference,
  }),
  candidate: makeVideo({
    guid: 'guid-skewed',
    name: 'skewed',
    start: START + HOUR,
    duration: 300,
    videoName: 'skewed-video',
    ...overrides.candidate,
  }),
});

describe('VideoCorrelator cloud timestamp skew', () => {
  test('consolidates a POV uploaded an hour ahead into the reference row', () => {
    const reference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start: START,
      duration: 300,
      videoName: '2026-11-10 21-37-56 - reference',
    });
    const skewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START + HOUR,
      duration: 301,
      videoName: '2026-11-10 20-37-57 - skewed',
    });
    const originalSkewStart = skewed.start;

    const correlated = VideoCorrelator.correlate([skewed, reference]);

    expect(correlated).toHaveLength(1);
    expect(correlated[0].start).toBe(START);
    expect(correlated[0].multiPov).toHaveLength(1);
    expect(correlated[0]).not.toBe(skewed);
    const all = [correlated[0], ...correlated[0].multiPov];
    expect(all.map((v) => v.player?._name).sort()).toEqual([
      'reference',
      'skewed',
    ]);
    expect(all.find((v) => v.player?._name === 'skewed')?.start).toBe(START);
    expect(skewed.start).toBe(originalSkewStart);
    expect(originalSkewStart).toBe(START + HOUR);
    expect(reference.start).toBe(START);
  });

  test('keeps genuinely separate pulls an hour apart and slightly different durations separate', () => {
    const first = makeVideo({
      guid: 'guid-a',
      name: 'playerA',
      start: START,
      duration: 300,
      videoName: 'first',
    });
    const second = makeVideo({
      guid: 'guid-b',
      name: 'playerB',
      start: START + HOUR,
      duration: 305,
      videoName: 'second',
    });

    const correlated = VideoCorrelator.correlate([first, second]);

    expect(correlated).toHaveLength(2);
    expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
    expect(first.start).toBe(START);
    expect(second.start).toBe(START + HOUR);
  });

  test.each([
    [2_000, 1],
    [60_000, 1],
    [60_001, 2],
  ])(
    'correlates same-hash pulls %ims apart only within the 60s window',
    (delta, expectedRows) => {
      const { reference, candidate } = makePair({
        candidate: { start: START + delta },
      });

      const correlated = VideoCorrelator.correlate([reference, candidate]);

      expect(correlated).toHaveLength(expectedRows);
      expect(reference.start).toBe(START);
      expect(candidate.start).toBe(START + delta);
      if (expectedRows === 1) {
        expect(correlated[0].start).toBe(START);
        expect(correlated[0].multiPov).toHaveLength(1);
        expect(correlated[0].multiPov[0].start).toBe(START + delta);
      } else {
        expect(correlated.map((v) => v.start)).toEqual([START + delta, START]);
        expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
      }
    },
  );

  test.each([
    [2, 1],
    [3, 2],
  ])(
    'accepts exact one-hour skew with duration delta %is only up to 2s',
    (deltaSeconds, expectedRows) => {
      const { reference, candidate } = makePair({
        candidate: { duration: 300 + deltaSeconds },
      });

      const correlated = VideoCorrelator.correlate([reference, candidate]);

      expect(correlated).toHaveLength(expectedRows);
      expect(reference.start).toBe(START);
      expect(candidate.start).toBe(START + HOUR);
      expect(candidate.duration).toBe(300 + deltaSeconds);
      if (expectedRows === 1) {
        expect(correlated[0].start).toBe(START);
        expect(correlated[0].multiPov).toHaveLength(1);
        expect(correlated[0].multiPov[0].start).toBe(START);
        expect(correlated[0].multiPov[0].duration).toBe(300 + deltaSeconds);
      } else {
        expect(correlated.map((v) => v.start)).toEqual([START + HOUR, START]);
        expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
      }
    },
  );

  test.each([
    [10_000, 1],
    [10_001, 2],
  ])(
    'accepts one-hour skew offset %ims only up to the 10s tolerance',
    (offset, expectedRows) => {
      const { reference, candidate } = makePair({
        candidate: { start: START + HOUR + offset },
      });

      const correlated = VideoCorrelator.correlate([reference, candidate]);

      expect(correlated).toHaveLength(expectedRows);
      expect(reference.start).toBe(START);
      expect(candidate.start).toBe(START + HOUR + offset);
      if (expectedRows === 1) {
        expect(correlated[0].start).toBe(START);
        expect(correlated[0].multiPov).toHaveLength(1);
        expect(correlated[0].multiPov[0].start).toBe(START + offset);
      } else {
        expect(correlated.map((v) => v.start)).toEqual([
          START + HOUR + offset,
          START,
        ]);
        expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
      }
    },
  );

  test('leaves earlier videos alone and shifts current and future uploads', () => {
    const reference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start: START,
      duration: 300,
      videoName: 'reference',
    });
    const skewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START + HOUR,
      duration: 300,
      videoName: 'skewed',
    });
    const earlierStart = START - 14 * 24 * HOUR;
    const earlier = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: earlierStart,
      duration: 200,
      uniqueHash: 'earlier-pull',
      videoName: 'earlier',
    });
    const nearbySolo = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START + 3 * HOUR,
      duration: 150,
      uniqueHash: 'nearby-solo-pull',
      videoName: 'nearby-solo',
    });
    const futureSoloStart = START + 5 * 24 * HOUR + HOUR;
    const futureSolo = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: futureSoloStart,
      duration: 150,
      uniqueHash: 'future-solo-pull',
      videoName: 'future-solo',
    });
    const originalSkewStart = skewed.start;
    const originalEarlierStart = earlier.start;
    const originalNearbyStart = nearbySolo.start;
    const originalFutureStart = futureSolo.start;

    const correlated = VideoCorrelator.correlate([
      reference,
      skewed,
      earlier,
      nearbySolo,
      futureSolo,
    ]);

    expect(correlated).toHaveLength(4);
    const pairRow = correlated.find((v) => v.uniqueHash === 'same-pull-hash');
    expect(pairRow?.start).toBe(START);
    expect(pairRow?.multiPov).toHaveLength(1);
    expect(pairRow?.multiPov[0]?.player?._name).toBe('skewed');
    expect(pairRow?.multiPov[0].start).toBe(START);
    const earlierRow = correlated.find((v) => v.uniqueHash === 'earlier-pull');
    expect(earlierRow?.start).toBe(earlierStart);
    expect(earlierRow?.multiPov).toHaveLength(0);
    const nearbyRow = correlated.find(
      (v) => v.uniqueHash === 'nearby-solo-pull',
    );
    expect(nearbyRow?.start).toBe(START + 2 * HOUR);
    expect(nearbyRow?.multiPov).toHaveLength(0);
    const futureRow = correlated.find(
      (v) => v.uniqueHash === 'future-solo-pull',
    );
    expect(futureRow?.start).toBe(futureSoloStart - HOUR);
    expect(futureRow?.multiPov).toHaveLength(0);
    expect(reference.start).toBe(START);
    expect(skewed.start).toBe(originalSkewStart);
    expect(originalSkewStart).toBe(START + HOUR);
    expect(earlier.start).toBe(originalEarlierStart);
    expect(originalEarlierStart).toBe(earlierStart);
    expect(nearbySolo.start).toBe(originalNearbyStart);
    expect(originalNearbyStart).toBe(START + 3 * HOUR);
    expect(futureSolo.start).toBe(originalFutureStart);
    expect(originalFutureStart).toBe(futureSoloStart);
  });

  test('shifts at the 12h session cutoff but leaves 1ms earlier alone', () => {
    const { reference, candidate } = makePair();
    const skewFrom = START + HOUR - 12 * HOUR;
    const atCutoff = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: skewFrom,
      duration: 150,
      uniqueHash: 'at-cutoff',
      videoName: 'at-cutoff',
    });
    const beforeCutoff = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: skewFrom - 1,
      duration: 150,
      uniqueHash: 'before-cutoff',
      videoName: 'before-cutoff',
    });
    const originalAtStart = atCutoff.start;
    const originalBeforeStart = beforeCutoff.start;

    const correlated = VideoCorrelator.correlate([
      reference,
      candidate,
      atCutoff,
      beforeCutoff,
    ]);

    expect(correlated).toHaveLength(3);
    const pairRow = correlated.find((v) => v.uniqueHash === 'same-pull-hash');
    expect(pairRow?.start).toBe(START);
    expect(pairRow?.multiPov).toHaveLength(1);
    expect(pairRow?.multiPov[0].start).toBe(START);
    expect(correlated.find((v) => v.uniqueHash === 'at-cutoff')?.start).toBe(
      skewFrom - HOUR,
    );
    expect(
      correlated.find((v) => v.uniqueHash === 'at-cutoff')?.multiPov,
    ).toHaveLength(0);
    expect(
      correlated.find((v) => v.uniqueHash === 'before-cutoff')?.start,
    ).toBe(skewFrom - 1);
    expect(
      correlated.find((v) => v.uniqueHash === 'before-cutoff')?.multiPov,
    ).toHaveLength(0);
    expect(reference.start).toBe(START);
    expect(candidate.start).toBe(START + HOUR);
    expect(atCutoff.start).toBe(originalAtStart);
    expect(originalAtStart).toBe(skewFrom);
    expect(beforeCutoff.start).toBe(originalBeforeStart);
    expect(originalBeforeStart).toBe(skewFrom - 1);
  });

  test('keeps disk videos unskewed as parent and attaches skewed cloud POVs', () => {
    const disk = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START,
      duration: 300,
      cloud: false,
      videoName: 'skewed-video',
    });
    const cloudReference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start: START,
      duration: 300,
      videoName: 'reference-video',
    });
    const cloudSkewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START + HOUR,
      duration: 300,
      videoName: 'skewed-video',
    });
    const originalDiskStart = disk.start;
    const originalCloudStart = cloudSkewed.start;

    const correlated = VideoCorrelator.correlate([
      disk,
      cloudReference,
      cloudSkewed,
    ]);

    expect(correlated).toHaveLength(1);
    expect(correlated[0]).toBe(disk);
    expect(correlated[0].start).toBe(START);
    expect(correlated[0].multiPov).toHaveLength(2);
    expect(correlated[0].multiPov.map((v) => v.player?._name).sort()).toEqual([
      'reference',
      'skewed',
    ]);
    expect(
      correlated[0].multiPov.find((v) => v.player?._name === 'reference'),
    ).toBe(cloudReference);
    const skewedPov = correlated[0].multiPov.find(
      (v) => v.player?._name === 'skewed',
    );
    expect(skewedPov?.start).toBe(START);
    expect(skewedPov).not.toBe(cloudSkewed);
    expect(disk.start).toBe(originalDiskStart);
    expect(originalDiskStart).toBe(START);
    expect(cloudReference.start).toBe(START);
    expect(cloudSkewed.start).toBe(originalCloudStart);
    expect(originalCloudStart).toBe(START + HOUR);
  });

  test('does not correlate two different videos from the same player', () => {
    const first = makeVideo({
      guid: 'guid-same',
      name: 'player',
      start: START,
      duration: 300,
      videoName: 'first-video',
    });
    const second = makeVideo({
      guid: 'guid-same',
      name: 'player',
      start: START + 5_000,
      duration: 300,
      videoName: 'second-video',
    });

    const correlated = VideoCorrelator.correlate([first, second]);

    expect(correlated).toHaveLength(2);
    expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
  });

  test('detects skew independently for future uploads by the same player', () => {
    const oldReference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start: START,
      duration: 300,
      videoName: 'old-reference',
    });
    const oldSkewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: START + HOUR,
      duration: 300,
      videoName: 'old-skewed',
    });
    const futureStart = START + 2 * 24 * HOUR;
    const futureReference = makeVideo({
      guid: 'guid-ref-2',
      name: 'referenceTwo',
      start: futureStart,
      duration: 180,
      uniqueHash: 'future-pull-hash',
      videoName: 'future-reference',
    });
    const futureSkewed = makeVideo({
      guid: 'guid-skewed-new',
      name: 'skewed',
      start: futureStart + HOUR,
      duration: 180,
      uniqueHash: 'future-pull-hash',
      videoName: 'future-skewed',
    });
    const originalOldSkewStart = oldSkewed.start;
    const originalFutureSkewStart = futureSkewed.start;

    const correlated = VideoCorrelator.correlate([
      oldReference,
      oldSkewed,
      futureReference,
      futureSkewed,
    ]);

    expect(correlated).toHaveLength(2);
    const oldRow = correlated.find((v) => v.uniqueHash === 'same-pull-hash');
    expect(oldRow).toBe(oldReference);
    expect(oldRow?.start).toBe(START);
    expect(oldRow?.multiPov).toHaveLength(1);
    expect(oldRow?.multiPov[0]?.player?._name).toBe('skewed');
    expect(oldRow?.multiPov[0].start).toBe(START);
    const futureRow = correlated.find(
      (v) => v.uniqueHash === 'future-pull-hash',
    );
    expect(futureRow).toBe(futureReference);
    expect(futureRow?.start).toBe(futureStart);
    expect(futureRow?.player?._name).toBe('referenceTwo');
    expect(futureRow?.multiPov).toHaveLength(1);
    expect(futureRow?.multiPov[0]?.player?._name).toBe('skewed');
    expect(futureRow?.multiPov[0].start).toBe(futureStart);
    expect(oldReference.start).toBe(START);
    expect(oldSkewed.start).toBe(originalOldSkewStart);
    expect(originalOldSkewStart).toBe(START + HOUR);
    expect(futureReference.start).toBe(futureStart);
    expect(futureSkewed.start).toBe(originalFutureSkewStart);
    expect(originalFutureSkewStart).toBe(futureStart + HOUR);
  });

  const rejectionCases: {
    name: string;
    reference?: VideoOverrides;
    candidate?: VideoOverrides;
    expectedReferenceStart?: number;
  }[] = [
    {
      name: 'non-Raid category',
      reference: { category: VideoCategory.MythicPlus },
      candidate: { category: VideoCategory.MythicPlus },
    },
    {
      name: 'missing _GUID',
      reference: { player: { _GUID: undefined, _name: 'reference' } },
      candidate: { player: { _GUID: undefined, _name: 'skewed' } },
    },
    {
      name: 'missing name',
      candidate: { player: { _GUID: 'guid-skewed', _name: undefined } },
    },
    {
      name: 'missing uniqueHash',
      reference: { uniqueHash: undefined },
      candidate: { uniqueHash: undefined },
    },
    {
      name: 'missing start',
      reference: { start: undefined, mtime: START },
      expectedReferenceStart: undefined,
    },
    {
      name: 'missing duration',
      candidate: { duration: undefined },
    },
    {
      name: 'same player name',
      candidate: {
        guid: 'guid-ref',
        name: 'reference',
        videoName: 'reference-video',
      },
    },
    { name: 'mismatched encounterID', candidate: { encounterID: 124 } },
    { name: 'mismatched difficultyID', candidate: { difficultyID: 17 } },
    { name: 'mismatched result', candidate: { result: true } },
  ];

  test.each(rejectionCases)(
    'excludes skew detection for $name',
    ({
      reference: referenceOverrides,
      candidate: candidateOverrides,
      ...c
    }) => {
      const reference = makeVideo({
        guid: 'guid-ref',
        name: 'reference',
        start: START,
        duration: 300,
        videoName: 'reference-video',
        ...referenceOverrides,
      });
      const candidate = makeVideo({
        guid: 'guid-skewed',
        name: 'skewed',
        start: START + HOUR,
        duration: 300,
        videoName: 'skewed-video',
        ...candidateOverrides,
      });
      const expectedReferenceStart =
        'expectedReferenceStart' in c ? c.expectedReferenceStart : START;

      const correlated = VideoCorrelator.correlate([reference, candidate]);

      expect(correlated).toHaveLength(2);
      expect(correlated).toContain(reference);
      expect(correlated).toContain(candidate);
      expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
      expect(reference.start).toBe(expectedReferenceStart);
      expect(candidate.start).toBe(START + HOUR);
    },
  );
});
