/**
 * Queue a clip of an existing recording. Shared by the regular clip action and
 * the one-click Discord clip-and-upload action so metadata is identical.
 */

import type {
  RendererVideo,
  VideoQueueCompletion,
  VideoQueueItem,
} from './types';
import {
  buildClipMetadata,
  getOBSFormattedDate,
  rendererVideoToMetadata,
} from './util';
import VideoProcessQueue from './VideoProcessQueue';

export function queueClipVideo(
  video: RendererVideo,
  offset: number,
  duration: number,
  onComplete?: VideoQueueCompletion,
): void {
  const sourceMetadata = rendererVideoToMetadata({ ...video });
  const now = new Date();
  const clipMetadata = buildClipMetadata(
    sourceMetadata,
    duration,
    now,
    offset,
    video.videoName,
  );

  const clipQueueItem: VideoQueueItem = {
    name: video.videoName,
    source: video.videoSource,
    suffix: `Clipped at ${getOBSFormattedDate(now)}`,
    offset,
    duration,
    clip: true,
    metadata: clipMetadata,
    onComplete,
  };

  VideoProcessQueue.getInstance().queueVideo(clipQueueItem);
}
