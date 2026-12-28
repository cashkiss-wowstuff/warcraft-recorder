import LogLine from '../../parsing/LogLine';
import CombatLogWatcher from '../../parsing/CombatLogWatcher';

jest.mock('../../main/util', () => {
  const nodeFs = jest.requireActual<typeof import('fs')>('fs');
  const nodePath = jest.requireActual<typeof import('path')>('path');

  return {
    getFileInfo: async (pathSpec: string) => {
      const filePath = nodePath.resolve(pathSpec);
      const stats = await nodeFs.promises.stat(filePath);

      return {
        name: filePath,
        size: stats.size,
        mtime: stats.mtime.getTime(),
        birthTime: stats.birthtime.getTime(),
      };
    },
    getSortedFiles: async () => [],
  };
});

const ARENA_MATCH_START_LINE =
  '8/3 22:12:04.000  ARENA_MATCH_START,2547,33,5v5,1';

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 28) }));

afterEach(() => jest.useRealTimers());

test('Basic Retail', () => {
  const combatLogParser = new CombatLogWatcher('');
  const received: LogLine[] = [];

  combatLogParser.on('ARENA_MATCH_START', (line: LogLine) => {
    received.push(line);
  });

  combatLogParser.handleLogLine(ARENA_MATCH_START_LINE);

  expect(received).toHaveLength(1);
  const testLogLine = received[0];

  expect(testLogLine.date()).toStrictEqual(new Date(2026, 7, 3, 22, 12, 4));
  expect(testLogLine.type()).toBe('ARENA_MATCH_START');
  expect(testLogLine.arg(1)).toBe('2547');
  expect(testLogLine.arg(2)).toBe('33');
  expect(testLogLine.arg(3)).toBe('5v5');
  expect(testLogLine.arg(4)).toBe('1');
  expect(testLogLine.toString()).toBe(ARENA_MATCH_START_LINE);
});

test('Date Parsing', () => {
  // Pre The War Within expansion there were no years or timezones.
  const parsedPreTWW = new LogLine(ARENA_MATCH_START_LINE);
  expect(parsedPreTWW.date()).toStrictEqual(new Date(2026, 7, 3, 22, 12, 4));

  // Year but no TZ.
  const parsedTwwNoTZ = new LogLine(
    '7/28/2025 17:35:43.4931  ARENA_MATCH_START,2547,33,5v5,1',
  );
  expect(parsedTwwNoTZ.date()).toStrictEqual(new Date(2025, 6, 28, 17, 35, 43));

  // Year and TZ.
  const parsedTwwTz = new LogLine(
    '7/28/2025 14:37:54.790-4  ARENA_MATCH_START,2547,33,5v5,1',
  );
  expect(parsedTwwTz.date()).toStrictEqual(
    new Date('2025-07-28T14:37:54-04:00'),
  );
});
