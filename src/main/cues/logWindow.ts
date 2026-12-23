import { findOffsetAtOrAfter, streamLogLines } from '../deaths/logFile';

export const PULL_WINDOW_LEAD_MS = 10_000;
export const PULL_WINDOW_TAIL_MS = 3_000;

export type PullLogWindow = {
  windowStartMs: number;
  windowEndMs: number;
};

/** Stream only the bounded pull window from a WoW combat log. */
export async function* streamPullWindowLines(
  logFile: string,
  window: PullLogWindow,
): AsyncGenerator<string> {
  const startOffset = findOffsetAtOrAfter(logFile, window.windowStartMs);
  yield* streamLogLines(logFile, startOffset, window.windowEndMs);
}

export async function readPullWindowLines(
  logFile: string,
  window: PullLogWindow,
): Promise<string[]> {
  const lines: string[] = [];
  for await (const line of streamPullWindowLines(logFile, window)) {
    lines.push(line);
  }
  return lines;
}

export function getPullWindow(startMs: number, endMs: number): PullLogWindow {
  return {
    windowStartMs: startMs - PULL_WINDOW_LEAD_MS,
    windowEndMs: endMs + PULL_WINDOW_TAIL_MS,
  };
}
