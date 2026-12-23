import type { CueCard as CueCardData } from 'main/cues/types';
import type { AppState, RendererVideo } from 'main/types';

export type PendingCueJump = NonNullable<AppState['cueJump']>;

export interface CueSurfaceControls {
  cards: CueCardData[];
  bossName: string;
  videoAttached: boolean;
  hidden: boolean;
  onHide: () => void;
  onShow: () => void;
  onJump: (card: CueCardData) => void;
  onFeedback: (card: CueCardData) => Promise<void>;
}

export function findAttachedVideo(
  videos: RendererVideo[],
  videoName: string | undefined,
): RendererVideo | undefined {
  if (!videoName) {
    return undefined;
  }

  const matches = videos.filter((video) => video.videoName === videoName);
  return matches.find((video) => !video.cloud) ?? matches[0];
}

export function deathDomId(guid: string, timestamp: number): string {
  return `${guid}-${timestamp}`;
}

export function cueJumpFor(
  videoName: string,
  guid: string,
  timestamp: number,
  requestId: number,
): PendingCueJump {
  return { requestId, videoName, guid, timestamp };
}
