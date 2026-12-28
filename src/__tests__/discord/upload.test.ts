import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.mock('main/discord/webhookStore', () => ({
  getDiscordWebhook: jest.fn(),
}));

jest.mock('main/discord/compress', () => {
  class DiscordCompressionTooLargeError extends Error {
    constructor() {
      super('Clip is still too large for Discord after compression.');
      this.name = 'DiscordCompressionTooLargeError';
    }
  }
  return {
    DISCORD_MAX_FILE_BYTES: 20 * 1024 * 1024,
    DiscordCompressionTooLargeError,
    compressForDiscord: jest.fn(),
  };
});

import {
  compressForDiscord,
  DiscordCompressionTooLargeError,
} from 'main/discord/compress';
import { getDiscordWebhook } from 'main/discord/webhookStore';
import { sendFileToDiscordWebhook } from 'main/discord/client';
import { uploadFileToDiscord } from 'main/discord/upload';

const mockGetWebhook = getDiscordWebhook as jest.Mock;
const mockCompress = compressForDiscord as jest.Mock;
const WEBHOOK =
  'https://discord.com/api/webhooks/123456789/secret-webhook-token';
const tempDirs: string[] = [];

let fetchMock: jest.Mock;
let warnSpy: jest.SpyInstance;
let dir: string;
let originalPath: string;
let compressedPath: string;

function response(
  status: number,
  body: unknown = null,
  headers?: HeadersInit,
): Response {
  const payload =
    body === null || typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(payload, { status, headers });
}

function fetchCall(index = 0) {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  const body = init.body as FormData;
  return {
    url,
    init,
    payload: JSON.parse(String(body.get('payload_json'))),
    file: body.get('files[0]') as File,
  };
}

function expectFailure(result: unknown, code: string, message: string): void {
  expect(result).toEqual({ ok: false, code, message });
}

function expectNoToken(...values: unknown[]): void {
  expect(JSON.stringify(values)).not.toContain('secret-webhook-token');
}

beforeEach(() => {
  mockGetWebhook.mockReset();
  mockCompress.mockReset();
  fetchMock = jest.fn();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'info').mockImplementation(() => {});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-discord-'));
  tempDirs.push(dir);
  originalPath = path.join(dir, 'clip.mp4');
  compressedPath = path.join(dir, 'compressed.mp4');
  fs.writeFileSync(originalPath, 'original video bytes');
  fs.writeFileSync(compressedPath, 'compressed video bytes');
  mockGetWebhook.mockReturnValue(WEBHOOK);
  mockCompress.mockResolvedValue(compressedPath);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  for (const tmp of tempDirs.splice(0)) {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

describe('Discord clip upload', () => {
  test('uploads the original untouched when Discord accepts it', async () => {
    fetchMock.mockResolvedValue(response(204));
    const result = await uploadFileToDiscord(originalPath);
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).not.toHaveBeenCalled();
    expect(fs.existsSync(originalPath)).toBe(true);
    const { url, init, payload, file } = fetchCall();
    expect(url).toBe(WEBHOOK);
    expect(init.method).toBe('POST');
    expect(payload).toEqual({
      attachments: [{ id: 0, filename: 'clip.mp4' }],
    });
    expect(payload.content).toBeUndefined();
    expect(file.name).toBe('clip.mp4');
    expect(await file.text()).toBe('original video bytes');
  });

  test.each([
    { name: 'HTTP 413 with code 40005', status: 413, code: 40005 },
    { name: 'numeric code 40005', status: 400, code: 40005 },
    { name: 'numeric code 50045', status: 400, code: 50045 },
    { name: 'string code 40005', status: 400, code: '40005' },
    { name: 'string code 50045', status: 400, code: '50045' },
  ])(
    'compresses and retries once for size rejection: $name',
    async ({ status, code }) => {
      fetchMock
        .mockResolvedValueOnce(response(status, { code }))
        .mockResolvedValueOnce(response(204));
      const result = await uploadFileToDiscord(originalPath);
      expect(result).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(mockCompress).toHaveBeenCalledTimes(1);
      expect(mockCompress).toHaveBeenCalledWith(originalPath);
      const first = fetchCall(0);
      expect(first.file.name).toBe('clip.mp4');
      const second = fetchCall(1);
      expect(second.file.name).toBe('compressed.mp4');
      expect(second.payload.content).toBeUndefined();
      expect(fs.existsSync(originalPath)).toBe(true);
      expect(fs.existsSync(compressedPath)).toBe(false);
      expectNoToken(warnSpy.mock.calls);
    },
  );

  test('returns too-large when the compressed retry is still rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(response(413))
      .mockResolvedValueOnce(response(413));
    const result = await uploadFileToDiscord(originalPath);
    expectFailure(
      result,
      'too-large',
      'Clip is still too large for Discord after compression.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockCompress).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(compressedPath)).toBe(false);
    expect(fs.existsSync(originalPath)).toBe(true);
  });

  test('returns too-large when compression cannot reach the limit', async () => {
    fetchMock.mockResolvedValue(response(413));
    mockCompress.mockRejectedValue(new DiscordCompressionTooLargeError());
    const result = await uploadFileToDiscord(originalPath);
    expectFailure(
      result,
      'too-large',
      'Clip is too large to upload to Discord even after compression.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledTimes(1);
  });

  test('returns compression-failed when ffmpeg errors', async () => {
    fetchMock.mockResolvedValue(response(413));
    mockCompress.mockRejectedValue(new Error('ffmpeg broken'));
    const result = await uploadFileToDiscord(originalPath);
    expectFailure(
      result,
      'compression-failed',
      'Could not compress the clip for Discord.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledTimes(1);
  });

  test('does not compress or retry for other failures', async () => {
    fetchMock.mockResolvedValue(response(400, { code: 50006 }));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await uploadFileToDiscord(originalPath, { sleep });
    expectFailure(
      result,
      'http-error',
      'Discord upload failed (HTTP 400). Try again shortly.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(mockCompress).not.toHaveBeenCalled();
  });

  test('retries transient HTTP 500 without compressing', async () => {
    fetchMock.mockResolvedValue(response(500, { code: 50006 }));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await uploadFileToDiscord(originalPath, { sleep });
    expectFailure(
      result,
      'http-error',
      'Discord upload failed (HTTP 500). Try again shortly.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(mockCompress).not.toHaveBeenCalled();
  });

  test('includes the caption and avoids ping mentions when provided', async () => {
    fetchMock.mockResolvedValue(response(204));
    const result = await uploadFileToDiscord(originalPath, {
      content: '**Thrall** died at 01:23 — local POV (Eric)',
    });
    expect(result).toEqual({ ok: true });
    const { payload } = fetchCall();
    expect(payload.content).toBe('**Thrall** died at 01:23 — local POV (Eric)');
    expect(payload.allowed_mentions).toEqual({ parse: [] });
  });

  test('returns no-webhook without attempting an upload', async () => {
    mockGetWebhook.mockReturnValue(undefined);
    const result = await uploadFileToDiscord(originalPath);
    expectFailure(
      result,
      'no-webhook',
      'Set your Discord webhook URL in Settings → Application → Deaths panel.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCompress).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'missing path', target: 'missing.mp4' },
    { name: 'directory path', target: '' },
  ])('returns file-not-found for a $name', async ({ target }) => {
    const missingPath = target ? path.join(dir, target) : dir;
    const result = await uploadFileToDiscord(missingPath);
    expectFailure(
      result,
      'file-not-found',
      'The clip file no longer exists on this computer.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockCompress).not.toHaveBeenCalled();
  });

  test('retries once after a 429 and honours retry_after', async () => {
    fetchMock
      .mockResolvedValueOnce(response(429, { retry_after: 1.5 }))
      .mockResolvedValueOnce(response(204));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await uploadFileToDiscord(originalPath, { sleep });
    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(1500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('returns rate-limit when the single 429 retry is also limited', async () => {
    fetchMock.mockResolvedValue(response(429, { retry_after: 5 }));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await uploadFileToDiscord(originalPath, { sleep });
    expectFailure(
      result,
      'rate-limit',
      'Discord is rate limiting uploads. Try again shortly.',
    );
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(5000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expectNoToken(warnSpy.mock.calls);
  });
});

describe('Discord webhook client', () => {
  beforeEach(() => {
    fs.writeFileSync(originalPath, 'video bytes');
  });

  test('uses default options when called without them', async () => {
    fetchMock.mockResolvedValue(response(204));
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath);
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('uses the Retry-After header and caps the wait', async () => {
    fetchMock
      .mockResolvedValueOnce(response(429, null, { 'Retry-After': '120' }))
      .mockResolvedValueOnce(response(204));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      sleep,
      maxRetryAfterMs: 30000,
    });
    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(30000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('prefers body retry_after over the Retry-After header', async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(429, { retry_after: 0 }, { 'Retry-After': '120' }),
      )
      .mockResolvedValueOnce(response(204));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      sleep,
      maxRetryAfterMs: 30000,
    });
    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(0);
  });

  test('uses Retry-After when retry_after is absent', async () => {
    fetchMock
      .mockResolvedValueOnce(response(429, '', { 'Retry-After': '2' }))
      .mockResolvedValueOnce(response(204));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      sleep,
    });
    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  test.each([401, 403, 404])(
    'maps HTTP %i webhook rejections to webhook-rejected',
    async (status) => {
      fetchMock.mockResolvedValue(response(status, { code: 50027 }));
      const sleep = jest.fn().mockResolvedValue(undefined);
      const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
        sleep,
      });
      expectFailure(
        result,
        'webhook-rejected',
        'Discord rejected the webhook. Check the webhook URL in Settings.',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
      expectNoToken(result);
    },
  );

  test('maps network errors without leaking the URL', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      maxAttempts: 1,
    });
    expectFailure(
      result,
      'network-error',
      'Could not reach Discord. Check your connection and try again.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectNoToken(warnSpy.mock.calls, result);
  });

  test('maps timeouts without leaking the URL', async () => {
    jest.useFakeTimers();
    let fetchStarted = () => {};
    const started = new Promise<void>((resolve) => {
      fetchStarted = resolve;
    });
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          fetchStarted();
          init.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );
    const pending = sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      timeoutMs: 5,
      maxAttempts: 1,
    });
    await started;
    await jest.advanceTimersByTimeAsync(5);
    const result = await pending;
    expectFailure(
      result,
      'timeout',
      'Discord did not respond before the upload timed out.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    expectNoToken(warnSpy.mock.calls, result);
  });

  test('retries transient server failures with bounded exponential backoff', async () => {
    fetchMock.mockResolvedValue(response(503, '{}'));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      maxAttempts: 5,
      retryBaseDelayMs: 100,
      sleep,
    });
    expectFailure(
      result,
      'http-error',
      'Discord upload failed (HTTP 503). Try again shortly.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([100, 200, 400, 800]);
  });

  test('recovers after a transient server failure', async () => {
    fetchMock
      .mockResolvedValueOnce(response(500, '{}'))
      .mockResolvedValueOnce(response(204));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const result = await sendFileToDiscordWebhook(WEBHOOK, originalPath, {
      maxAttempts: 5,
      sleep,
    });
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(1000);
  });
});
