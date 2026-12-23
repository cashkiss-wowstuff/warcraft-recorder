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

describe('Discord clip upload', () => {
  let dir: string;
  let originalPath: string;
  let compressedPath: string;
  let fetchMock: jest.Mock;
  let originalFetch: typeof fetch;
  let warnSpy: jest.SpyInstance;
  let infoSpy: jest.SpyInstance;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-discord-upload-'));
    originalPath = path.join(dir, 'clip.mp4');
    compressedPath = path.join(dir, 'compressed.mp4');
    fs.writeFileSync(originalPath, 'original video bytes');
    fs.writeFileSync(compressedPath, 'compressed video bytes');

    originalFetch = global.fetch;
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    mockGetWebhook.mockReset();
    mockGetWebhook.mockReturnValue(WEBHOOK);
    mockCompress.mockReset();
    mockCompress.mockResolvedValue(compressedPath);

    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    warnSpy.mockRestore();
    infoSpy.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('uploads the original untouched when Discord accepts it', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).not.toHaveBeenCalled();
    expect(fs.existsSync(originalPath)).toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(WEBHOOK);
    expect(init.method).toBe('POST');
    const body = init.body as FormData;
    const payload = JSON.parse(String(body.get('payload_json')));
    expect(payload).toEqual({
      attachments: [{ id: 0, filename: 'clip.mp4' }],
    });
    expect(payload.content).toBeUndefined();
    const file = body.get('files[0]') as File;
    expect(file.name).toBe('clip.mp4');
    expect(await file.text()).toBe('original video bytes');
  });

  test('compresses and retries once when Discord rejects the file size', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 40005 }), { status: 413 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockCompress).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledWith(originalPath);

    const firstBody = fetchMock.mock.calls[0][1].body as FormData;
    expect((firstBody.get('files[0]') as File).name).toBe('clip.mp4');
    const secondBody = fetchMock.mock.calls[1][1].body as FormData;
    expect((secondBody.get('files[0]') as File).name).toBe('compressed.mp4');
    expect(
      JSON.parse(String(secondBody.get('payload_json'))).content,
    ).toBeUndefined();

    expect(fs.existsSync(originalPath)).toBe(true);
    expect(fs.existsSync(compressedPath)).toBe(false);
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(
      'secret-webhook-token',
    );
  });

  test('maps Discord file-too-large error codes to compression', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 50045, message: 'too large' }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toEqual({ ok: true });
    expect(mockCompress).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('returns too-large when the compressed retry is still rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 413 }))
      .mockResolvedValueOnce(new Response(null, { status: 413 }));

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toMatchObject({ ok: false, code: 'too-large' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockCompress).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(compressedPath)).toBe(false);
    expect(fs.existsSync(originalPath)).toBe(true);
  });

  test('returns too-large when compression cannot reach the limit', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 413 }));
    mockCompress.mockRejectedValue(new DiscordCompressionTooLargeError());

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toMatchObject({ ok: false, code: 'too-large' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledTimes(1);
  });

  test('returns compression-failed when ffmpeg errors', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 413 }));
    mockCompress.mockRejectedValue(new Error('ffmpeg broken'));

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toMatchObject({ ok: false, code: 'compression-failed' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('does not compress or retry for other failures', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 50006 }), { status: 500 }),
    );

    const result = await uploadFileToDiscord(originalPath, { maxAttempts: 1 });

    expect(result).toMatchObject({ ok: false, code: 'http-error' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCompress).not.toHaveBeenCalled();
  });

  test('includes the caption and avoids ping mentions when provided', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await uploadFileToDiscord(originalPath, {
      content: '**Thrall** died at 01:23 — local POV (Eric)',
    });

    expect(result).toEqual({ ok: true });
    const body = fetchMock.mock.calls[0][1].body as FormData;
    const payload = JSON.parse(String(body.get('payload_json')));
    expect(payload.content).toBe('**Thrall** died at 01:23 — local POV (Eric)');
    expect(payload.allowed_mentions).toEqual({ parse: [] });
  });

  test('returns no-webhook without attempting an upload', async () => {
    mockGetWebhook.mockReturnValue(undefined);

    const result = await uploadFileToDiscord(originalPath);

    expect(result).toMatchObject({ ok: false, code: 'no-webhook' });
    expect(result.ok === false && result.message).toContain(
      'Settings → Application → Deaths panel',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('returns file-not-found for a missing clip', async () => {
    const result = await uploadFileToDiscord(path.join(dir, 'missing.mp4'));

    expect(result).toMatchObject({ ok: false, code: 'file-not-found' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('retries once after a 429 and honours retry_after', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ retry_after: 1.5 }), { status: 429 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const sleep = jest.fn().mockResolvedValue(undefined);

    const result = await uploadFileToDiscord(originalPath, { sleep });

    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledWith(1500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('returns rate-limit when the single 429 retry is also limited', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ retry_after: 5 }), { status: 429 }),
    );
    const sleep = jest.fn().mockResolvedValue(undefined);

    const result = await uploadFileToDiscord(originalPath, { sleep });

    expect(result).toMatchObject({ ok: false, code: 'rate-limit' });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(
      'secret-webhook-token',
    );
  });
});

describe('Discord webhook client', () => {
  let dir: string;
  let filePath: string;
  let fetchMock: jest.Mock;
  let originalFetch: typeof fetch;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-discord-client-'));
    filePath = path.join(dir, 'clip.mp4');
    fs.writeFileSync(filePath, 'video bytes');
    originalFetch = global.fetch;
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    warnSpy.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('uses the Retry-After header and caps the wait', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ retry_after: 0 }), {
          status: 429,
          headers: { 'Retry-After': '120' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const sleep = jest.fn().mockResolvedValue(undefined);

    const result = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      sleep,
      maxRetryAfterMs: 30000,
    });

    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledWith(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('uses Retry-After when retry_after is absent', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response('', {
          status: 429,
          headers: { 'Retry-After': '2' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const sleep = jest.fn().mockResolvedValue(undefined);

    const result = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      sleep,
    });

    expect(result).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  test('maps rejected webhooks to webhook-rejected', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 50027 }), { status: 401 }),
    );

    const result = await sendFileToDiscordWebhook(WEBHOOK, filePath);

    expect(result).toMatchObject({ ok: false, code: 'webhook-rejected' });
    expect(result.ok === false && result.message).not.toContain(
      'secret-webhook-token',
    );
  });

  test('maps network errors and timeouts without leaking the URL', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const network = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      maxAttempts: 1,
    });
    expect(network).toMatchObject({ ok: false, code: 'network-error' });

    fetchMock.mockReset();

    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );
    const timeout = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      timeoutMs: 5,
      maxAttempts: 1,
    });
    expect(timeout).toMatchObject({ ok: false, code: 'timeout' });

    const logged = JSON.stringify([...warnSpy.mock.calls, network, timeout]);
    expect(logged).not.toContain('secret-webhook-token');
  });

  test('retries transient server failures with bounded exponential backoff', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }));
    const sleep = jest.fn().mockResolvedValue(undefined);
    const exhausted = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      maxAttempts: 5,
      retryBaseDelayMs: 100,
      sleep,
    });
    expect(exhausted).toMatchObject({ ok: false, code: 'http-error' });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([100, 200, 400, 800]);

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const recovered = await sendFileToDiscordWebhook(WEBHOOK, filePath, {
      maxAttempts: 5,
      sleep,
    });
    expect(recovered).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
