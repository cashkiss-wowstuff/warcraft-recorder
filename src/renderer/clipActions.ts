import { RendererClip } from 'main/types';
import { toast } from './components/Toast/useToast';
import { discordUploadErrorMessage, isLocalDiscordClip } from './discord';

export const isLocalCopyClip = (clip: RendererClip): boolean => {
  if (clip.cloud === true) {
    return false;
  }
  const source = clip.videoSource;
  if (typeof source !== 'string' || !source.trim()) {
    return false;
  }
  return !/^[a-z][a-z0-9+.-]*:\/\//i.test(source);
};

export const copyClipToClipboard = async (clip: RendererClip) => {
  if (!isLocalCopyClip(clip)) {
    return;
  }

  try {
    const result = await window.electron.ipcRenderer.copyFileToClipboard(
      clip.videoSource,
    );
    if (result.ok) {
      toast({
        title: 'Copied to clipboard',
        duration: 5000,
      });
    } else {
      toast({
        title: 'Copy failed',
        description: result.error,
        variant: 'destructive',
        duration: 6000,
      });
    }
  } catch {
    toast({
      title: 'Copy failed',
      description: 'Could not copy the clip to the clipboard.',
      variant: 'destructive',
      duration: 6000,
    });
  }
};

export const uploadClipToDiscord = async (clip: RendererClip) => {
  if (!isLocalDiscordClip(clip)) {
    return;
  }

  try {
    const result = await window.electron.ipcRenderer.uploadClipToDiscord(clip);
    if (result.ok) {
      toast({
        title: 'Uploaded to Discord',
        duration: 5000,
      });
    } else {
      toast({
        title: 'Discord upload failed',
        description: discordUploadErrorMessage(result),
        variant: 'destructive',
        duration: 6000,
      });
    }
  } catch {
    toast({
      title: 'Discord upload failed',
      description: 'Could not upload the clip to Discord.',
      variant: 'destructive',
      duration: 6000,
    });
  }
};
