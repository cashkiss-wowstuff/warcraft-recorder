/**
 * Plain IPC result for one-click clip uploads to Discord.
 * The webhook URL is deliberately never included.
 */
export type DiscordErrorCode =
  | 'no-webhook'
  | 'invalid-webhook'
  | 'not-local'
  | 'file-not-found'
  | 'too-large'
  | 'rate-limit'
  | 'timeout'
  | 'network-error'
  | 'webhook-rejected'
  | 'http-error'
  | 'compression-failed'
  | 'clip-failed'
  | 'invalid-request'
  | 'unknown';

export type DiscordUploadResult =
  | { ok: true }
  | { ok: false; code: string; message?: string };

export type DiscordUploadFailure = Extract<DiscordUploadResult, { ok: false }>;
