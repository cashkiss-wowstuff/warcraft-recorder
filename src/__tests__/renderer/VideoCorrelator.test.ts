import { VideoCategory } from 'types/VideoCategory';
import { RendererVideo } from '../../main/types';
import VideoCorrelator from '../../renderer/VideoCorrelator';

const HOUR = 60 * 60 * 1000;

const makeVideo = (
  overrides: Partial<RendererVideo> & { guid: string; name: string },
): RendererVideo =>
  ({
    category: VideoCategory.Raids,
    start: Date.UTC(2026, 10, 11, 2, 37, 56),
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

describe('VideoCorrelator cloud timestamp skew', () => {
  const start = Date.UTC(2026, 10, 11, 2, 37, 56);

  test('consolidates a POV uploaded an hour ahead into the reference row', () => {
    const reference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start,
      duration: 300,
      videoName: '2026-11-10 21-37-56 - reference',
    });
    const skewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: start + HOUR,
      duration: 301,
      videoName: '2026-11-10 20-37-57 - skewed',
    });

    const correlated = VideoCorrelator.correlate([skewed, reference]);

    expect(correlated).toHaveLength(1);
    expect(correlated[0].multiPov).toHaveLength(1);
    const all = [correlated[0], ...correlated[0].multiPov];
    expect(all.map((v) => v.player?._name).sort()).toEqual([
      'reference',
      'skewed',
    ]);
    expect(all.find((v) => v.player?._name === 'skewed')?.start).toBe(start);
  });

  test('keeps genuinely separate pulls an hour apart and slightly different durations separate', () => {
    const first = makeVideo({
      guid: 'guid-a',
      name: 'playerA',
      start,
      duration: 300,
      videoName: 'first',
    });
    const second = makeVideo({
      guid: 'guid-b',
      name: 'playerB',
      start: start + HOUR,
      duration: 305,
      videoName: 'second',
    });

    const correlated = VideoCorrelator.correlate([first, second]);

    expect(correlated).toHaveLength(2);
    expect(correlated.every((v) => v.multiPov.length === 0)).toBe(true);
  });

  test('leaves earlier videos alone and shifts current and future uploads', () => {
    const reference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start,
      duration: 300,
      videoName: 'reference',
    });
    const skewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: start + HOUR,
      duration: 300,
      videoName: 'skewed',
    });
    const earlierStart = start - 14 * 24 * HOUR;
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
      start: start + 3 * HOUR,
      duration: 150,
      uniqueHash: 'nearby-solo-pull',
      videoName: 'nearby-solo',
    });
    const futureSoloStart = start + 5 * 24 * HOUR + HOUR;
    const futureSolo = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: futureSoloStart,
      duration: 150,
      uniqueHash: 'future-solo-pull',
      videoName: 'future-solo',
    });

    const correlated = VideoCorrelator.correlate([
      reference,
      skewed,
      earlier,
      nearbySolo,
      futureSolo,
    ]);

    const earlierRow = correlated.find((v) => v.uniqueHash === 'earlier-pull');
    expect(earlierRow?.start).toBe(earlierStart);
    expect(earlierRow?.multiPov).toHaveLength(0);
    const nearbyRow = correlated.find(
      (v) => v.uniqueHash === 'nearby-solo-pull',
    );
    expect(nearbyRow?.start).toBe(start + 2 * HOUR);
    const futureRow = correlated.find(
      (v) => v.uniqueHash === 'future-solo-pull',
    );
    expect(futureRow?.start).toBe(futureSoloStart - HOUR);
  });

  test('detects skew independently for future uploads by the same player', () => {
    const oldReference = makeVideo({
      guid: 'guid-ref',
      name: 'reference',
      start,
      duration: 300,
      videoName: 'old-reference',
    });
    const oldSkewed = makeVideo({
      guid: 'guid-skewed',
      name: 'skewed',
      start: start + HOUR,
      duration: 300,
      videoName: 'old-skewed',
    });
    const futureStart = start + 2 * 24 * HOUR;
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

    const correlated = VideoCorrelator.correlate([
      oldReference,
      oldSkewed,
      futureReference,
      futureSkewed,
    ]);

    expect(correlated).toHaveLength(2);
    const futureRow = correlated.find(
      (v) => v.uniqueHash === 'future-pull-hash',
    );
    expect(futureRow?.multiPov).toHaveLength(1);
    expect(futureRow?.multiPov[0]?.player?._name).toBe('skewed');
    expect(futureRow?.multiPov[0].start).toBe(futureStart);
  });
});
