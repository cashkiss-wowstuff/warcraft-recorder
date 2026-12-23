import { configSchema } from 'config/configSchema';

export interface DiskUsageReadout {
  /** Clamped 0–100 percentage for the progress ring/bar. */
  perc: number;
  /** Rounded whole percent shown in the dial detail. */
  percent: number;
  /** Existing human-readable text, e.g. "42GB / 50GB" or "12GB / ∞". */
  text: string;
  usageGb: number;
  maxGb: number;
  unbounded: boolean;
}

export interface ReplayBufferUsageReadout {
  /** Clamped 0–100 percentage for the progress ring/bar. */
  perc: number;
  /** Dial value, e.g. "60s / 60s". */
  text: string;
  /** Full readout including memory, e.g. "60s / 60s (180 MB)". */
  fullText: string;
  seconds: number;
  maxSeconds: number;
  megabytes: number;
}

const finiteNonNegative = (value: unknown): number => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
};

export const computeDiskUsage = (
  diskStatus?: { usage?: number; limit?: number } | null,
): DiskUsageReadout => {
  const usageGb = Math.round(finiteNonNegative(diskStatus?.usage) / 1024 ** 3);
  const maxGb = Math.round(finiteNonNegative(diskStatus?.limit) / 1024 ** 3);

  let perc = maxGb === 0 ? 100 : (100 * usageGb) / maxGb;
  if (!Number.isFinite(perc)) {
    perc = 100;
  }
  perc = Math.min(100, Math.max(0, perc));

  return {
    perc,
    percent: Math.round(perc),
    text: maxGb === 0 ? `${usageGb}GB / ∞` : `${usageGb}GB / ${maxGb}GB`,
    usageGb,
    maxGb,
    unbounded: maxGb === 0,
  };
};

export const computeReplayBufferUsage = (
  config: {
    customReplayBuffer?: boolean;
    customReplayBufferLength?: number;
  },
  replayBufferSeconds: number,
  replayBufferSizeMb: number,
): ReplayBufferUsageReadout => {
  const fallbackMax = configSchema.customReplayBufferLength.default;
  const maxSeconds = config.customReplayBuffer
    ? finiteNonNegative(config.customReplayBufferLength)
    : fallbackMax;
  const seconds = Math.min(finiteNonNegative(replayBufferSeconds), maxSeconds);
  const megabytes = Math.round(finiteNonNegative(replayBufferSizeMb));

  let perc = maxSeconds > 0 ? (100 * seconds) / maxSeconds : 0;
  if (!Number.isFinite(perc)) {
    perc = 0;
  }
  perc = Math.min(100, Math.max(0, perc));

  const text = `${seconds}s / ${maxSeconds}s`;

  return {
    perc,
    text,
    fullText: `${text} (${megabytes} MB)`,
    seconds,
    maxSeconds,
    megabytes,
  };
};
