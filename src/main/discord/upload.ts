/**
 * One-click clip upload to Discord. Tries the untouched original file first;
 * only a Discord size rejection triggers compression and one retry.
 */

import fs from 'node:fs';
import {
  sendFileToDiscordWebhook,
  type DiscordUploadRequestOptions,
} from './client';
import {
  compressForDiscord,
  DiscordCompressionTooLargeError,
} from './compress';
import type { DiscordUploadResult } from './types';
import { getDiscordWebhook } from './webhookStore';

export const NO_WEBHOOK_MESSAGE =
  'Set your Discord webhook URL in Settings → Application → Deaths panel.';

export type UploadClipOptions = DiscordUploadRequestOptions;

/**
 * Upload an existing local file to the configured Discord webhook. Tries the
 * original file first, then compresses and retries once only when Discord
 * rejects it for size. The temporary compressed file is always removed.
 */
export async function uploadFileToDiscord(
  filePath: string,
  options: UploadClipOptions = {},
): Promise<DiscordUploadResult> {
  const webhook = getDiscordWebhook();
  if (!webhook) {
    return { ok: false, code: 'no-webhook', message: NO_WEBHOOK_MESSAGE };
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return {
      ok: false,
      code: 'file-not-found',
      message: 'The clip file no longer exists on this computer.',
    };
  }
  if (!stat.isFile()) {
    return {
      ok: false,
      code: 'file-not-found',
      message: 'The clip file no longer exists on this computer.',
    };
  }

  const original = await sendFileToDiscordWebhook(
    webhook,
    filePath,
    options,
  );
  if (original.ok || original.code !== 'too-large') {
    return original;
  }

  console.info('[Discord] Clip too large; compressing before one retry');
  let compressedPath: string | undefined;
  try {
    try {
      compressedPath = await compressForDiscord(filePath);
    } catch (err) {
      if (err instanceof DiscordCompressionTooLargeError) {
        return {
          ok: false,
          code: 'too-large',
          message:
            'Clip is too large to upload to Discord even after compression.',
        };
      }
      console.warn(
        '[Discord] Clip compression failed:',
        err instanceof Error ? err.name : 'unknown error',
      );
      return {
        ok: false,
        code: 'compression-failed',
        message: 'Could not compress the clip for Discord.',
      };
    }

    const retry = await sendFileToDiscordWebhook(
      webhook,
      compressedPath,
      options,
    );
    if (retry.ok) {
      return retry;
    }
    if (retry.code === 'too-large') {
      return {
        ok: false,
        code: 'too-large',
        message: 'Clip is still too large for Discord after compression.',
      };
    }
    return retry;
  } finally {
    if (compressedPath) {
      await fs.promises
        .rm(compressedPath, { force: true })
        .catch(() => undefined);
    }
  }
}
