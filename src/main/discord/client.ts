/**
 * Discord webhook upload client. Never logs the webhook URL or token.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DiscordUploadResult, DiscordUploadFailure } from './types';

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RETRY_AFTER_MS = 30_000;

export type DiscordUploadRequestOptions = {
  /** Abort an upload attempt after this many milliseconds. */
  timeoutMs?: number;
  /** Never sleep longer than this for a 429 retry. */
  maxRetryAfterMs?: number;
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

/**
 * POST a file to a Discord webhook as a multipart upload. A 429 is retried once
 * after retry_after, capped to a short wait. Never returns or logs the URL.
 */
export async function sendFileToDiscordWebhook(
  webhookUrl: string,
  filePath: string,
  options: DiscordUploadRequestOptions = {},
): Promise<DiscordUploadResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  const sleep = options.sleep ?? defaultSleep;
  const fileName = path.basename(filePath);

  let data: Buffer;
  try {
    data = await fs.promises.readFile(filePath);
  } catch {
    return failure('file-not-found', 'The clip file could not be read.');
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const payload: {
      attachments: Array<{ id: number; filename: string }>;
    } = {
      attachments: [{ id: 0, filename: fileName }],
    };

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
    let parsed: { code?: unknown; message?: unknown; retry_after?: unknown } =
      {};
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
      if (attempt === 0) {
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

    return failure(
      'http-error',
      `Discord upload failed (HTTP ${status}). Try again shortly.`,
    );
  }

  return failure(
    'rate-limit',
    'Discord is rate limiting uploads. Try again shortly.',
  );
}
