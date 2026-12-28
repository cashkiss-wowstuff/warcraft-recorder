export type CueTimelinePoint = {
  at: number;
  amount: number;
};

export type CueTimelineSeries = {
  lineD: string;
  areaD: string;
  peak: number;
  buckets: number[];
};

export const TIMELINE_SERIES_BUCKETS = 40;
const CHART_TOP = 2;
const CHART_BOTTOM = 24;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Turn individual log events into one continuous line over the window.
 * Events in the same time bucket are summed so a burst of hits reads as a
 * curve instead of a field of overlapping markers.
 */
export function buildTimelineSeries(
  events: CueTimelinePoint[],
  startAt: number,
  endAt: number,
  bucketCount = TIMELINE_SERIES_BUCKETS,
  scalePeak?: number,
): CueTimelineSeries {
  const count = Math.max(2, Math.floor(bucketCount));
  const span = Math.max(0.001, endAt - startAt);
  const buckets = Array.from({ length: count }, () => 0);

  for (const event of events) {
    if (event.amount <= 0) {
      continue;
    }
    const ratio = (event.at - startAt) / span;
    const index = Math.max(0, Math.min(count - 1, Math.floor(ratio * count)));
    buckets[index] += event.amount;
  }

  const rawPeak = Math.max(...buckets);
  const peak = Math.max(rawPeak, scalePeak ?? 0);
  const coords = buckets.map((amount, index) => {
    const x = round2((index / (count - 1)) * 100);
    const y =
      peak > 0
        ? round2(CHART_TOP + (1 - amount / peak) * (CHART_BOTTOM - CHART_TOP))
        : CHART_BOTTOM;
    return { x, y };
  });

  const lineD = coords
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');
  const areaD = `${lineD} L 100 ${CHART_BOTTOM} L 0 ${CHART_BOTTOM} Z`;

  return { lineD, areaD, peak: rawPeak, buckets };
}

export function incomingChunkRangeAt(
  at: number,
  startAt: number,
  endAt: number,
  chunkSec = 1.5,
): { startAt: number; endAt: number } {
  const span = Math.max(0.001, endAt - startAt);
  const duration = Math.max(0.1, chunkSec);
  const maxChunks = Math.ceil(span / duration);
  const rawIndex = Math.floor((at - startAt) / duration + 1e-9);
  const index = Math.max(0, Math.min(maxChunks - 1, rawIndex));
  const start = startAt + index * duration;
  return {
    startAt: round2(start),
    endAt: round2(Math.min(endAt, start + duration)),
  };
}
