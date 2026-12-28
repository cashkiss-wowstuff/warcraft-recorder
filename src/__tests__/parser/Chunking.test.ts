import fs from 'fs';
import os from 'os';
import path from 'path';
import CombatLogWatcher from '../../parsing/CombatLogWatcher';

jest.setTimeout(30_000);

jest.mock('../../main/util', () => {
  const realFs = jest.requireActual<typeof import('fs')>('fs');
  const realPath = jest.requireActual<typeof import('path')>('path');
  return {
    getFileInfo: async (file: string) => {
      const fullPath = realPath.resolve(file);
      const stats = await realFs.promises.stat(fullPath);
      return {
        name: fullPath,
        size: stats.size,
        mtime: stats.mtime.getTime(),
        birthTime: stats.birthtime.getTime(),
      };
    },
    getSortedFiles: async () => [],
  };
});

const FIXTURES = ['raid_wipe.txt', 'mythic_plus.txt'];
const FIXTURE_DIR = path.resolve(__dirname, '../../../tests/logs/retail');
const NEWLINE = 0x0a;
const LOG_NAME = 'WoWCombatLog.txt';
const CHUNK_SIZES = [4096, 65536, 131072, 1048576];

const readFixture = (name: string): Buffer => {
  const raw = fs.readFileSync(path.join(FIXTURE_DIR, name));
  return Buffer.from(raw.subarray(0, raw.lastIndexOf(NEWLINE) + 1));
};

const expectedLines = (bytes: Buffer): string[] =>
  bytes
    .toString('utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const toCrlf = (bytes: Buffer): Buffer =>
  Buffer.from(bytes.toString('utf8').replace(/\n/g, '\r\n'), 'utf8');

const createRecorder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-chunks-'));
  const logFile = path.join(dir, LOG_NAME);
  const watcher = new CombatLogWatcher(dir);
  const received: string[] = [];
  const forward = watcher.handleLogLine.bind(watcher);
  watcher.handleLogLine = (line: string) => {
    received.push(line);
    forward(line);
  };
  fs.writeFileSync(logFile, '');
  const append = async (chunk: Buffer) => {
    fs.appendFileSync(logFile, chunk);
    await (
      watcher as unknown as { process: (name: string) => Promise<void> }
    ).process(LOG_NAME);
  };
  return {
    received,
    append,
    async deliver(bytes: Buffer, size: number): Promise<string[]> {
      for (let at = 0; at < bytes.length; at += size) {
        await append(bytes.subarray(at, at + size));
      }
      return received;
    },
    dispose: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
};
type Recorder = ReturnType<typeof createRecorder>;

const withRecorder = async <T>(
  run: (recorder: Recorder) => Promise<T>,
): Promise<T> => {
  const recorder = createRecorder();
  try {
    return await run(recorder);
  } finally {
    recorder.dispose();
  }
};

const deliveryCases = FIXTURES.flatMap((fixture) => {
  const payload = readFixture(fixture);
  const expected = expectedLines(payload);
  return (['LF', 'CRLF'] as const).flatMap((eol) =>
    CHUNK_SIZES.map((size) => ({
      name: `${eol} ${fixture} in ${size}-byte chunks`,
      input: eol === 'CRLF' ? toCrlf(payload) : payload,
      expected,
      size,
    })),
  );
});

describe('chunked combat log ingestion', () => {
  test.each(deliveryCases)('$name', async ({ input, expected, size }) => {
    const received = await withRecorder((recorder) =>
      recorder.deliver(input, size),
    );
    expect(received).toStrictEqual(expected);
  });

  test('buffers a partial trailing line until its newline arrives', async () => {
    const payload = readFixture('raid_wipe.txt');
    const expected = expectedLines(payload);
    const lineStart = payload.lastIndexOf(NEWLINE, payload.length - 2) + 1;
    await withRecorder(async (recorder) => {
      await recorder.append(payload.subarray(0, lineStart + 10));
      expect(recorder.received).toStrictEqual(expected.slice(0, -1));
      await recorder.append(payload.subarray(lineStart + 10));
      expect(recorder.received).toStrictEqual(expected);
    });
  });

  test('logs a malformed line without stopping later lines', async () => {
    const payload = readFixture('raid_wipe.txt');
    let insertAt = 0;
    for (let lines = 0; lines < 100; lines++) {
      insertAt = payload.indexOf(NEWLINE, insertAt) + 1;
    }
    const malformedLine = '8/3 22:12:05.000  )0000000141,junk';
    const spliced = Buffer.concat([
      payload.subarray(0, insertAt),
      Buffer.from(`${malformedLine}\n`, 'utf8'),
      payload.subarray(insertAt),
    ]);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const received = await withRecorder((recorder) =>
        recorder.deliver(spliced, 65536),
      );
      expect(received).toStrictEqual(expectedLines(spliced));
      expect(errorSpy).toHaveBeenCalledWith(
        '[CombatLogWatcher] Failed to handle log line:',
        malformedLine,
        new Error('Unexpected ). No list is open.'),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
