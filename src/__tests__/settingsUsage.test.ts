import {
  computeDiskUsage,
  computeReplayBufferUsage,
} from '../renderer/settingsUsage';

describe('computeDiskUsage', () => {
  it('formats and sizes a normal disk status', () => {
    const result = computeDiskUsage({
      usage: 42 * 1024 ** 3,
      limit: 50 * 1024 ** 3,
    });
    expect(result.text).toBe('42GB / 50GB');
    expect(result.percent).toBe(84);
    expect(result.perc).toBeCloseTo(84, 5);
    expect(result.unbounded).toBe(false);
  });

  it('uses the existing infinity formatting when no limit is set', () => {
    const result = computeDiskUsage({ usage: 12 * 1024 ** 3, limit: 0 });
    expect(result.text).toBe('12GB / ∞');
    expect(result.perc).toBe(100);
    expect(result.unbounded).toBe(true);
  });

  it('clamps over-limit usage and sanitises missing values', () => {
    const over = computeDiskUsage({
      usage: 100 * 1024 ** 3,
      limit: 50 * 1024 ** 3,
    });
    expect(over.perc).toBe(100);
    expect(over.text).toBe('100GB / 50GB');

    const missing = computeDiskUsage(undefined);
    expect(missing.text).toBe('0GB / ∞');
    expect(Number.isFinite(missing.perc)).toBe(true);

    const invalid = computeDiskUsage({
      usage: Number.NaN,
      limit: Number.POSITIVE_INFINITY,
    });
    expect(invalid.text).toBe('0GB / ∞');
    expect(invalid.perc).toBe(100);
  });
});

describe('computeReplayBufferUsage', () => {
  it('uses the default buffer length when custom length is off', () => {
    const result = computeReplayBufferUsage(
      { customReplayBuffer: false, customReplayBufferLength: 600 },
      60,
      180,
    );
    expect(result.text).toBe('60s / 60s');
    expect(result.fullText).toBe('60s / 60s (180 MB)');
    expect(result.perc).toBe(100);
    expect(result.megabytes).toBe(180);
  });

  it('uses the custom length when enabled and clamps usage', () => {
    const result = computeReplayBufferUsage(
      { customReplayBuffer: true, customReplayBufferLength: 300 },
      120,
      345.6,
    );
    expect(result.text).toBe('120s / 300s');
    expect(result.fullText).toBe('120s / 300s (346 MB)');
    expect(result.perc).toBeCloseTo(40, 5);
  });

  it('sanitises missing and non-finite values', () => {
    const result = computeReplayBufferUsage(
      { customReplayBuffer: true, customReplayBufferLength: Number.NaN },
      Number.POSITIVE_INFINITY,
      Number.NaN,
    );
    expect(result.text).toBe('0s / 0s');
    expect(result.fullText).toBe('0s / 0s (0 MB)');
    expect(result.perc).toBe(0);
    expect(Number.isFinite(result.perc)).toBe(true);
  });
});
