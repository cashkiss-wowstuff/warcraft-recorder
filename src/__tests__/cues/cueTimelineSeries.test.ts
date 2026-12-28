import {
  buildTimelineSeries,
  incomingChunkRangeAt,
} from 'renderer/cueTimelineSeries';

const X_COORDS = [
  0, 2.56, 5.13, 7.69, 10.26, 12.82, 15.38, 17.95, 20.51, 23.08, 25.64, 28.21,
  30.77, 33.33, 35.9, 38.46, 41.03, 43.59, 46.15, 48.72, 51.28, 53.85, 56.41,
  58.97, 61.54, 64.1, 66.67, 69.23, 71.79, 74.36, 76.92, 79.49, 82.05, 84.62,
  87.18, 89.74, 92.31, 94.87, 97.44, 100,
];
const lineAt = (heights: Record<number, number> = {}) =>
  X_COORDS.map((x, i) => `${i ? 'L' : 'M'} ${x} ${heights[i] ?? 24}`).join(' ');

describe('buildTimelineSeries', () => {
  it('sums rapid events into one continuous series', () => {
    const events = [
      { at: 20.01, amount: 100 },
      { at: 20.04, amount: 150 },
      { at: 20.11, amount: 250 },
      { at: 24.5, amount: 600 },
    ];
    const series = buildTimelineSeries(events, 14.5, 24.5, 40);
    const line = lineAt({ 22: 5.67, 39: 2 });

    expect(series.buckets).toHaveLength(40);
    expect(series.peak).toBe(600);
    expect(series.buckets.reduce((sum, value) => sum + value, 0)).toBe(1100);
    expect(series.buckets.filter((value) => value > 0)).toHaveLength(2);
    expect(series.lineD.match(/\bL\b/g)).toHaveLength(39);
    expect(series.lineD).toBe(line);
    expect(series.areaD).toBe(`${line} L 100 24 L 0 24 Z`);
  });

  it('keeps the raw peak when a larger shared rail scale is supplied', () => {
    const series = buildTimelineSeries(
      [{ at: 5, amount: 120 }],
      0,
      10,
      40,
      600,
    );
    expect(series.peak).toBe(120);
    expect(series.lineD).toBe(lineAt({ 20: 19.6 }));
  });

  it('maps hover time to fixed 1.5s windows along the timeline', () => {
    const cases = [
      [14.5, 14.5, 16],
      [15.99, 14.5, 16],
      [16, 16, 17.2],
      [17.2, 16, 17.2],
    ];
    for (const [at, startAt, endAt] of cases) {
      expect(incomingChunkRangeAt(at, 14.5, 17.2, 1.5)).toEqual({
        startAt,
        endAt,
      });
    }
  });

  it('returns a flat baseline when no events occurred', () => {
    const series = buildTimelineSeries([], 0, 10);
    expect(series.peak).toBe(0);
    expect(series.lineD).toBe(lineAt());
  });
});
