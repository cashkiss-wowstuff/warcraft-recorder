/**
 * Discord webhook upload client. Never logs the webhook URL or token.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DiscordUploadResult, DiscordUploadFailure } from './types';

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RETRY_AFTER_MS = 30_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 1000;

export type DiscordUploadRequestOptions = {
  /** Abort an upload attempt after this many milliseconds. */
  timeoutMs?: number;
  /** Never sleep longer than this for a 429 retry. */
  maxRetryAfterMs?: number;
  /** Total attempts for transient failures (includes the first attempt). */
  maxAttempts?: number;
  /** Base delay for exponential backoff between transient retries. */
  retryBaseDelayMs?: number;
  /** Optional caption posted with the file. */
  content?: string;
  /** Test seam; defaults to setTimeout. */
  sleep?: (ms: number) => Promise<void>;
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function failure(code: string, message: string): DiscordUploadFailure {
  return { ok: false, code, message };
}

function retryAfterMs(
  retryAfterBody: unknown,
  retryAfterHeader: string | null,
  maxRetryAfterMs: number,
): number {
  let seconds: number | undefined;

  if (typeof retryAfterBody === 'number' && Number.isFinite(retryAfterBody)) {
    seconds = retryAfterBody;
  } else if (
    typeof retryAfterBody === 'string' &&
    retryAfterBody.trim() !== ''
  ) {
    const parsed = Number(retryAfterBody);
    if (Number.isFinite(parsed)) {
      seconds = parsed;
    }
  }

  if (seconds === undefined && retryAfterHeader !== null) {
    const parsed = Number(retryAfterHeader);
    if (Number.isFinite(parsed)) {
      seconds = parsed;
    }
  }

  const ms = seconds === undefined ? 1000 : Math.max(0, seconds * 1000);
  return Math.min(ms, Math.max(0, maxRetryAfterMs));
}

function isSizeRejection(status: number, errorCode: unknown): boolean {
  return (
    status === 413 ||
    errorCode === 40005 ||
    errorCode === 50045 ||
    errorCode === '40005' ||
    errorCode === '50045'
  );
}

function retrySettings(options: DiscordUploadRequestOptions): {
  maxAttempts: number;
  maxRetryAfterMs: number;
  retryBaseDelayMs: number;
  sleep: (ms: number) => Promise<void>;
} {
  return {
    maxAttempts: Math.max(
      1,
      Math.floor(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS),
    ),
    maxRetryAfterMs: options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS,
    retryBaseDelayMs: options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
    sleep: options.sleep ?? defaultSleep,
  };
}

function backoffMs(attempt: number, baseDelayMs: number): number {
  return Math.min(30_000, Math.max(0, baseDelayMs) * 2 ** attempt);
}

async function readErrorBody(
  response: Response,
): Promise<{ code?: unknown; message?: unknown; retry_after?: unknown }> {
  let parsed: { code?: unknown; message?: unknown; retry_after?: unknown } = {};
  try {
    const text = await response.text();
    if (text) {
      const candidate = JSON.parse(text);
      if (candidate && typeof candidate === 'object') {
        parsed = candidate as typeof parsed;
      }
    }
  } catch {
    // Discord sometimes returns an empty or non-JSON body.
  }
  return parsed;
}

/**
 * POST a file to a Discord webhook as a multipart upload. Size, auth and
 * webhook rejections are not retried. Rate limits and transient network or
 * server failures use bounded retries. Never returns or logs the URL.
 */
export async function sendFileToDiscordWebhook(
  webhookUrl: string,
  filePath: string,
  options: DiscordUploadRequestOptions = {},
): Promise<DiscordUploadResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const { maxAttempts, maxRetryAfterMs, retryBaseDelayMs, sleep } =
    retrySettings(options);
  const fileName = path.basename(filePath);

  let data: Buffer;
  try {
    data = await fs.promises.readFile(filePath);
  } catch {
    return failure('file-not-found', 'The clip file could not be read.');
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const payload: {
      attachments: Array<{ id: number; filename: string }>;
      content?: string;
      allowed_mentions?: { parse: string[] };
    } = {
      attachments: [{ id: 0, filename: fileName }],
    };
    if (options.content !== undefined && options.content !== '') {
      payload.content = options.content;
      payload.allowed_mentions = { parse: [] };
    }

    const form = new FormData();
    form.append('payload_json', JSON.stringify(payload));
    form.append(
      'files[0]',
      new Blob([new Uint8Array(data)], { type: 'video/mp4' }),
      fileName,
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(webhookUrl, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
    } catch (err) {
      if (attempt < maxAttempts - 1) {
        await sleep(backoffMs(attempt, retryBaseDelayMs));
        continue;
      }
      if (controller.signal.aborted) {
        return failure(
          'timeout',
          'Discord did not respond before the upload timed out.',
        );
      }
      console.warn(
        '[Discord] Upload request failed:',
        err instanceof Error ? err.name : 'network error',
      );
      return failure(
        'network-error',
        'Could not reach Discord. Check your connection and try again.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (response.ok) {
      return { ok: true };
    }

    const status = response.status;
    const retryAfterHeader = response.headers.get('Retry-After');
    const parsed = await readErrorBody(response);

    console.warn('[Discord] Webhook upload rejected:', {
      status,
      code: parsed.code,
    });

    if (isSizeRejection(status, parsed.code)) {
      return failure(
        'too-large',
        'Discord rejected the clip because the file is too large.',
      );
    }

    if (status === 429) {
      if (attempt < maxAttempts - 1) {
        const waitMs = retryAfterMs(
          parsed.retry_after,
          retryAfterHeader,
          maxRetryAfterMs,
        );
        await sleep(waitMs);
        continue;
      }
      return failure(
        'rate-limit',
        'Discord is rate limiting uploads. Try again shortly.',
      );
    }

    if (status === 401 || status === 403 || status === 404) {
      return failure(
        'webhook-rejected',
        'Discord rejected the webhook. Check the webhook URL in Settings.',
      );
    }

    if (status >= 500 && status <= 599 && attempt < maxAttempts - 1) {
      const hasRetryHeader = retryAfterHeader !== null;
      const waitMs = hasRetryHeader
        ? retryAfterMs(parsed.retry_after, retryAfterHeader, maxRetryAfterMs)
        : backoffMs(attempt, retryBaseDelayMs);
      await sleep(waitMs);
      continue;
    }

    return failure(
      'http-error',
      `Discord upload failed (HTTP ${status}). Try again shortly.`,
    );
  }

  return failure('unknown', 'Discord upload failed after retrying.');
}

/**
 * Send a plain test message to a Discord webhook, used by the settings test
 * button. Uses the same bounded retry policy as uploads.
 */
export async function sendMessageToDiscordWebhook(
  webhookUrl: string,
  content: string,
  options: DiscordUploadRequestOptions = {},
): Promise<DiscordUploadResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const { maxAttempts, maxRetryAfterMs, retryBaseDelayMs, sleep } =
    retrySettings(options);

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          allowed_mentions: { parse: [] },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (attempt < maxAttempts - 1) {
        await sleep(backoffMs(attempt, retryBaseDelayMs));
        continue;
      }
      if (controller.signal.aborted) {
        return failure(
          'timeout',
          'Discord did not respond before the test message timed out.',
        );
      }
      console.warn(
        '[Discord] Test message request failed:',
        err instanceof Error ? err.name : 'network error',
      );
      return failure(
        'network-error',
        'Could not reach Discord. Check your connection and try again.',
      );
    } finally {
      clearTimeout(timeout);
    }

    if (response.ok) {
      return { ok: true };
    }

    const status = response.status;
    const retryAfterHeader = response.headers.get('Retry-After');
    const parsed = await readErrorBody(response);

    console.warn('[Discord] Test message rejected:', {
      status,
      code: parsed.code,
    });

    if (status === 429) {
      if (attempt < maxAttempts - 1) {
        await sleep(
          retryAfterMs(parsed.retry_after, retryAfterHeader, maxRetryAfterMs),
        );
        continue;
      }
      return failure(
        'rate-limit',
        'Discord is rate limiting requests. Try again shortly.',
      );
    }

    if (status === 401 || status === 403 || status === 404) {
      return failure(
        'webhook-rejected',
        'Discord rejected the webhook. Check the webhook URL in Settings.',
      );
    }

    if (status >= 500 && status <= 599 && attempt < maxAttempts - 1) {
      const waitMs =
        retryAfterHeader !== null
          ? retryAfterMs(parsed.retry_after, retryAfterHeader, maxRetryAfterMs)
          : backoffMs(attempt, retryBaseDelayMs);
      await sleep(waitMs);
      continue;
    }

    return failure(
      'http-error',
      `Discord test message failed (HTTP ${status}).`,
    );
  }

  return failure('unknown', 'Discord test message failed after retrying.');
}
