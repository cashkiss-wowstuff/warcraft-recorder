import {
  computeDiskUsage,
  computeReplayBufferUsage,
} from '../renderer/settingsUsage';

const GB = 1024 ** 3;

describe('computeDiskUsage', () => {
  // [name, diskStatus, [perc, percent, text, usageGb, maxGb, unbounded]]
  it.each([
    [
      'normal status',
      { usage: 42 * GB, limit: 50 * GB },
      [84, 84, '42GB / 50GB', 42, 50, false],
    ],
    [
      'no limit',
      { usage: 12 * GB, limit: 0 },
      [100, 100, '12GB / ∞', 12, 0, true],
    ],
    [
      'over limit',
      { usage: 100 * GB, limit: 50 * GB },
      [100, 100, '100GB / 50GB', 100, 50, false],
    ],
  ] as const)(
    'formats and clamps disk usage: %s',
    (_name, status, expected) => {
      const result = computeDiskUsage(status);
      const [perc, percent, text, usageGb, maxGb, unbounded] = expected;
      expect(result.perc).toBe(perc);
      expect(result.percent).toBe(percent);
      expect(result.text).toBe(text);
      expect(result.usageGb).toBe(usageGb);
      expect(result.maxGb).toBe(maxGb);
      expect(result.unbounded).toBe(unbounded);
      expect(Number.isFinite(result.perc)).toBe(true);
    },
  );

  // [name, diskStatus, [perc, percent, text, usageGb, maxGb, unbounded]]
  it.each([
    ['undefined status', undefined, [100, 100, '0GB / ∞', 0, 0, true]],
    ['null status', null, [100, 100, '0GB / ∞', 0, 0, true]],
    ['empty status', {}, [100, 100, '0GB / ∞', 0, 0, true]],
    ['missing limit', { usage: 12 * GB }, [100, 100, '12GB / ∞', 12, 0, true]],
    ['missing usage', { limit: 50 * GB }, [0, 0, '0GB / 50GB', 0, 50, false]],
    [
      'non-finite values',
      { usage: Number.NaN, limit: Number.POSITIVE_INFINITY },
      [100, 100, '0GB / ∞', 0, 0, true],
    ],
    [
      'negative values',
      { usage: -10 * GB, limit: -5 * GB },
      [100, 100, '0GB / ∞', 0, 0, true],
    ],
    [
      'zero usage',
      { usage: 0, limit: 50 * GB },
      [0, 0, '0GB / 50GB', 0, 50, false],
    ],
  ] as const)('sanitises disk usage: %s', (_name, status, expected) => {
    const result = computeDiskUsage(status);
    const [perc, percent, text, usageGb, maxGb, unbounded] = expected;
    expect(result.perc).toBe(perc);
    expect(result.percent).toBe(percent);
    expect(result.text).toBe(text);
    expect(result.usageGb).toBe(usageGb);
    expect(result.maxGb).toBe(maxGb);
    expect(result.unbounded).toBe(unbounded);
    expect(Number.isFinite(result.perc)).toBe(true);
  });
});

describe('computeReplayBufferUsage', () => {
  // [name, config, seconds, sizeMb, [perc, text, fullText, seconds, max, MB]]
  it.each([
    [
      'custom off uses schema default 60s',
      { customReplayBuffer: false, customReplayBufferLength: 600 },
      60,
      180,
      [100, '60s / 60s', '60s / 60s (180 MB)', 60, 60, 180],
    ],
    [
      'custom off ignores invalid stored length',
      { customReplayBuffer: false, customReplayBufferLength: Number.NaN },
      60,
      90,
      [100, '60s / 60s', '60s / 60s (90 MB)', 60, 60, 90],
    ],
    [
      'custom on uses configured length',
      { customReplayBuffer: true, customReplayBufferLength: 300 },
      120,
      345.6,
      [40, '120s / 300s', '120s / 300s (346 MB)', 120, 300, 346],
    ],
    [
      'over-limit clamps seconds',
      { customReplayBuffer: true, customReplayBufferLength: 300 },
      360,
      100,
      [100, '300s / 300s', '300s / 300s (100 MB)', 300, 300, 100],
    ],
  ] as const)(
    'selects and clamps replay usage: %s',
    (_name, config, replayBufferSeconds, replayBufferSizeMb, expected) => {
      const result = computeReplayBufferUsage(
        config,
        replayBufferSeconds,
        replayBufferSizeMb,
      );
      const [perc, text, fullText, seconds, maxSeconds, megabytes] = expected;
      expect(result.perc).toBe(perc);
      expect(result.text).toBe(text);
      expect(result.fullText).toBe(fullText);
      expect(result.seconds).toBe(seconds);
      expect(result.maxSeconds).toBe(maxSeconds);
      expect(result.megabytes).toBe(megabytes);
      expect(Number.isFinite(result.perc)).toBe(true);
    },
  );

  // [name, config, seconds, sizeMb, [perc, text, fullText, seconds, max, MB]]
  it.each([
    [
      'missing config fields',
      {},
      30,
      10,
      [50, '30s / 60s', '30s / 60s (10 MB)', 30, 60, 10],
    ],
    [
      'missing custom length',
      { customReplayBuffer: true },
      30,
      10,
      [0, '0s / 0s', '0s / 0s (10 MB)', 0, 0, 10],
    ],
    [
      'non-finite values',
      { customReplayBuffer: true, customReplayBufferLength: Number.NaN },
      Number.POSITIVE_INFINITY,
      Number.NaN,
      [0, '0s / 0s', '0s / 0s (0 MB)', 0, 0, 0],
    ],
    [
      'negative custom length',
      { customReplayBuffer: true, customReplayBufferLength: -5 },
      30,
      10,
      [0, '0s / 0s', '0s / 0s (10 MB)', 0, 0, 10],
    ],
    [
      'zero custom length',
      { customReplayBuffer: true, customReplayBufferLength: 0 },
      30,
      10,
      [0, '0s / 0s', '0s / 0s (10 MB)', 0, 0, 10],
    ],
    [
      'negative replay seconds and size',
      { customReplayBuffer: true, customReplayBufferLength: 300 },
      -10,
      -20.5,
      [0, '0s / 300s', '0s / 300s (0 MB)', 0, 300, 0],
    ],
    [
      'zero replay seconds and size',
      { customReplayBuffer: true, customReplayBufferLength: 300 },
      0,
      0,
      [0, '0s / 300s', '0s / 300s (0 MB)', 0, 300, 0],
    ],
  ] as const)(
    'sanitises replay usage: %s',
    (_name, config, replayBufferSeconds, replayBufferSizeMb, expected) => {
      const result = computeReplayBufferUsage(
        config,
        replayBufferSeconds,
        replayBufferSizeMb,
      );
      const [perc, text, fullText, seconds, maxSeconds, megabytes] = expected;
      expect(result.perc).toBe(perc);
      expect(result.text).toBe(text);
      expect(result.fullText).toBe(fullText);
      expect(result.seconds).toBe(seconds);
      expect(result.maxSeconds).toBe(maxSeconds);
      expect(result.megabytes).toBe(megabytes);
      expect(Number.isFinite(result.perc)).toBe(true);
    },
  );
});
