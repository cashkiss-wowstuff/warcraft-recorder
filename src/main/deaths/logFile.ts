/**
 * Helpers for locating and streaming WoW advanced combat log files.
 *
 * WoW writes plain text lines of the form:
 *   12/8/2026 20:41:36.916-5  SPELL_DAMAGE,...
 * Logs are large (up to several GB), so we binary-search to an approximate
 * byte offset and stream only the pull window.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export type LogFileInfo = {
  path: string;
  /** File creation/rotation time in local time, epoch ms. */
  startMs: number;
};

const LOG_FILE_PATTERN = /(\d{6})_(\d{6})/;

/** Parse the local start time encoded in a WoWCombatLog filename. */
export function parseLogFileName(name: string): number | undefined {
  const m = LOG_FILE_PATTERN.exec(name);
  if (!m) {
    return undefined;
  }
  const mo = Number(m[1].slice(0, 2));
  const d = Number(m[1].slice(2, 4));
  const y = Number(m[1].slice(4, 6)) + 2000;
  const hh = Number(m[2].slice(0, 2));
  const mm = Number(m[2].slice(2, 4));
  const ss = Number(m[2].slice(4, 6));
  if (!mo || !d) {
    return undefined;
  }
  return new Date(y, mo - 1, d, hh, mm, ss).getTime();
}

/** List combat log files (live + archive) sorted by start time. */
export function listCombatLogFiles(logsDir: string): LogFileInfo[] {
  const dirs = [logsDir, path.join(logsDir, 'warcraftlogsarchive')];
  const out: LogFileInfo[] = [];
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/WoWCombatLog.*\.txt$/i.test(name)) {
        continue;
      }
      const startMs = parseLogFileName(name);
      if (startMs === undefined) {
        continue;
      }
      out.push({ path: path.join(dir, name), startMs });
    }
  }
  out.sort((a, b) => a.startMs - b.startMs);
  return out;
}

/** Pick the combat log file that covers the pull start. */
export function findLogFileForPull(
  logsDir: string,
  pullStartMs: number,
): string | undefined {
  const files = listCombatLogFiles(logsDir);
  let candidate: LogFileInfo | undefined;
  for (const f of files) {
    if (f.startMs <= pullStartMs) {
      candidate = f;
    } else {
      break;
    }
  }
  return candidate?.path;
}

/**
 * Parse the leading timestamp of a log line into epoch ms.
 * Returns undefined for continuation lines (no timestamp prefix).
 */
export function parseLogTimestamp(line: string): number | undefined {
  const m =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})\.(\d{3})([+-]\d+)/.exec(
      line,
    );
  if (!m) {
    return undefined;
  }
  const utc = Date.UTC(
    Number(m[3]),
    Number(m[1]) - 1,
    Number(m[2]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6]),
    Number(m[7]),
  );
  return utc - Number(m[8]) * 3600000;
}

/** Strip the timestamp prefix and return the event payload (starts with event name). */
export function stripLogTimestamp(line: string): string {
  const m = /^\d{1,2}\/\d{1,2}\/\d{4} \d{2}:\d{2}:\d{2}\.\d{3}[+-]\d+ {2}/.exec(
    line,
  );
  return m ? line.slice(m[0].length) : line;
}

const CHUNK = 16384;

/** Find the byte offset of the line start at or after `pos`. */
function nextLineStart(fd: number, size: number, pos: number): number {
  if (pos <= 0) {
    return 0;
  }
  if (pos >= size) {
    return size;
  }
  const one = Buffer.alloc(1);
  fs.readSync(fd, one, 0, 1, pos - 1);
  if (one[0] === 0x0a) {
    return pos; // already at a line start
  }
  const chunk = Buffer.alloc(CHUNK);
  let cur = pos;
  while (cur < size) {
    const n = fs.readSync(fd, chunk, 0, CHUNK, cur);
    if (n <= 0) {
      break;
    }
    const idx = chunk.subarray(0, n).indexOf(0x0a);
    if (idx >= 0) {
      return cur + idx + 1;
    }
    cur += n;
  }
  return size;
}

/** Read the full line starting at `pos` (assumed to be a line start). */
function readLineAt(
  fd: number,
  size: number,
  pos: number,
): { line: string; next: number } {
  const chunk = Buffer.alloc(CHUNK);
  const parts: Buffer[] = [];
  let cur = pos;
  while (cur < size) {
    const n = fs.readSync(fd, chunk, 0, CHUNK, cur);
    if (n <= 0) {
      break;
    }
    const slice = chunk.subarray(0, n);
    const idx = slice.indexOf(0x0a);
    if (idx >= 0) {
      parts.push(Buffer.from(slice.subarray(0, idx)));
      cur += idx + 1;
      return {
        line: Buffer.concat(parts).toString('utf8').replace(/\r$/, ''),
        next: cur,
      };
    }
    parts.push(Buffer.from(slice));
    cur += n;
  }
  return {
    line: Buffer.concat(parts).toString('utf8').replace(/\r$/, ''),
    next: cur,
  };
}

/**
 * Binary search for the byte offset of a line whose timestamp is at or after
 * targetMs. Returns 0 when the target is before the file start and the file
 * size when no such line exists.
 */
export function findOffsetAtOrAfter(file: string, targetMs: number): number {
  const size = fs.statSync(file).size;
  if (size === 0) {
    return 0;
  }
  const fd = fs.openSync(file, 'r');
  try {
    let lo = 0;
    let hi = size;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const pos = nextLineStart(fd, size, mid);
      if (pos >= size) {
        lo = size;
        break;
      }
      const { line, next } = readLineAt(fd, size, pos);
      const ts = parseLogTimestamp(line);
      if (ts === undefined) {
        lo = Math.max(next, mid + 1);
      } else if (ts < targetMs) {
        lo = Math.max(next, mid + 1);
      } else {
        hi = mid;
      }
    }
    return nextLineStart(fd, size, lo);
  } finally {
    fs.closeSync(fd);
  }
}

/** Stream lines from byte offset, stopping when the timestamp exceeds endMs. */
export async function* streamLogLines(
  file: string,
  startOffset: number,
  endMs: number,
): AsyncGenerator<string> {
  const stream = fs.createReadStream(file, {
    start: startOffset,
    encoding: 'utf8',
  });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const ts = parseLogTimestamp(line);
      if (ts !== undefined && ts > endMs) {
        break;
      }
      yield line;
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}
