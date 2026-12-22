/**
 * Main-process IPC handlers for one-click Discord clip uploads.
 */

import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { IConfigService } from '../../config/ConfigService';
import { queueClipVideo } from '../clipQueue';
import type { RendererClip, RendererVideo } from '../types';
import { uploadFileToDiscord, NO_WEBHOOK_MESSAGE } from './upload';
import { getDiscordWebhook } from './webhookStore';
import type { DiscordUploadFailure, DiscordUploadResult } from './types';

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

function notLocalResult(): DiscordUploadFailure {
  return {
    ok: false,
    code: 'not-local',
    message: 'Only clips saved on this computer can be uploaded to Discord.',
  };
}

function isLocalSource(source: unknown): source is string {
  if (typeof source !== 'string' || !source.trim()) {
    return false;
  }
  if (URL_SCHEME.test(source)) {
    return false;
  }
  return path.isAbsolute(source);
}

function isInsideStorage(cfg: IConfigService, localPath: string): boolean {
  const storagePath = cfg.get<string>('storagePath');
  if (!storagePath) {
    return true;
  }
  const root = path.resolve(storagePath);
  const target = path.resolve(localPath);
  const relative = path.relative(root, target);
  return (
    relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  );
}

type ResolvedClip =
  | { ok: true; path: string }
  | Extract<DiscordUploadResult, { ok: false }>;

async function resolveLocalClip(
  cfg: IConfigService,
  video: RendererClip | undefined,
): Promise<ResolvedClip> {
  if (
    !video ||
    typeof video !== 'object' ||
    video.cloud === true ||
    !isLocalSource(video.videoSource)
  ) {
    return notLocalResult();
  }

  const localPath = path.resolve(video.videoSource);
  if (!isInsideStorage(cfg, localPath)) {
    return notLocalResult();
  }

  try {
    const stat = await fs.promises.stat(localPath);
    if (!stat.isFile()) {
      return {
        ok: false,
        code: 'file-not-found',
        message: 'The clip file no longer exists on this computer.',
      };
    }
  } catch {
    return {
      ok: false,
      code: 'file-not-found',
      message: 'The clip file no longer exists on this computer.',
    };
  }

  return { ok: true, path: localPath };
}

function errorResult(message: string, code = 'unknown'): DiscordUploadResult {
  return { ok: false, code, message };
}

/** Register Discord-related IPC handlers. Call once from Manager setup. */
export function registerDiscordIpc(cfg: IConfigService): void {
  ipcMain.handle(
    'discord:uploadClip',
    async (_event, video: RendererClip): Promise<DiscordUploadResult> => {
      try {
        const resolved = await resolveLocalClip(cfg, video);
        if (!resolved.ok) {
          return {
            ok: false,
            code: resolved.code,
            message: resolved.message,
          };
        }
        return await uploadFileToDiscord(resolved.path);
      } catch (err) {
        console.warn(
          '[Discord] uploadClip failed:',
          err instanceof Error ? err.name : 'unknown error',
        );
        return errorResult('Could not upload the clip to Discord.');
      }
    },
  );

  ipcMain.handle(
    'discord:clipAndUpload',
    async (
      _event,
      video: RendererVideo,
      offset: number,
      duration: number,
    ): Promise<DiscordUploadResult> => {
      try {
        if (
          !video ||
          typeof video !== 'object' ||
          video.cloud === true ||
          !isLocalSource(video.videoSource)
        ) {
          return notLocalResult();
        }

        const clipOffset = Number(offset);
        const clipDuration = Number(duration);
        if (
          !Number.isFinite(clipOffset) ||
          clipOffset < 0 ||
          !Number.isFinite(clipDuration) ||
          clipDuration <= 0
        ) {
          return errorResult('The clip timing is invalid.', 'invalid-request');
        }

        if (!getDiscordWebhook()) {
          return {
            ok: false,
            code: 'no-webhook',
            message: NO_WEBHOOK_MESSAGE,
          };
        }

        return await new Promise<DiscordUploadResult>((resolve) => {
          let settled = false;
          const settle = (result: DiscordUploadResult) => {
            if (!settled) {
              settled = true;
              resolve(result);
            }
          };

          try {
            queueClipVideo(video, clipOffset, clipDuration, (result) => {
              if (!result.ok) {
                const message =
                  result.error instanceof Error
                    ? result.error.message
                    : 'Could not create the clip.';
                settle({
                  ok: false,
                  code: 'clip-failed',
                  message,
                });
                return;
              }
              uploadFileToDiscord(result.videoPath)
                .then(settle)
                .catch(() => {
                  settle(errorResult('Could not upload the clip to Discord.'));
                });
            });
          } catch (err) {
            console.warn(
              '[Discord] clipAndUpload could not queue the clip:',
              err instanceof Error ? err.name : 'unknown error',
            );
            settle({
              ok: false,
              code: 'clip-failed',
              message: 'Could not create the clip.',
            });
          }
        });
      } catch (err) {
        console.warn(
          '[Discord] clipAndUpload failed:',
          err instanceof Error ? err.name : 'unknown error',
        );
        return errorResult('Could not upload the clip to Discord.');
      }
    },
  );
}
