import type { DiscordUploadResult } from 'main/discord/types';

export const DISCORD_NO_WEBHOOK_MESSAGE =
  'Set your Discord webhook URL in Settings → Application → Deaths panel.';

/** Whether a clip points at a local recording rather than the cloud. */
export function isLocalDiscordClip(video: {
  cloud?: boolean;
  videoSource?: string;
}): boolean {
  if (video.cloud === true) {
    return false;
  }
  const source = video.videoSource;
  if (typeof source !== 'string' || !source.trim()) {
    return false;
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(source)) {
    return false;
  }
  return (
    source.startsWith('/') ||
    source.startsWith('\\\\') ||
    /^[a-zA-Z]:[\\/]/.test(source)
  );
}

/** Renderer-side fallback descriptions for failed Discord uploads. */
export function discordUploadErrorMessage(result: DiscordUploadResult): string {
  if (result.ok) {
    return '';
  }
  if (result.message) {
    return result.message;
  }
  switch (result.code) {
    case 'no-webhook':
    case 'invalid-webhook':
      return DISCORD_NO_WEBHOOK_MESSAGE;
    case 'not-local':
      return 'Only clips saved on this computer can be uploaded to Discord.';
    case 'file-not-found':
      return 'The clip file could not be found on this computer.';
    case 'too-large':
      return 'The clip is too large to upload to Discord.';
    case 'rate-limit':
      return 'Discord is rate limiting uploads. Try again shortly.';
    case 'timeout':
      return 'Discord did not respond before the upload timed out.';
    default:
      return 'Could not upload the clip to Discord.';
  }
}
