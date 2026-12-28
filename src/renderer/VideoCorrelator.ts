import { VideoCategory } from 'types/VideoCategory';
import { RendererVideo } from '../main/types';
import { areDatesWithinSeconds } from './rendererutils';

/**
 * The video state, and utility mutation methods.
 */
export default class VideoCorrelator {
  // Some clients uploaded with their local clock an hour ahead after a DST
  // change. A matching pull from another player is still within a few seconds,
  // so only accept a tight match when shifting the candidate back by an hour.
  private static readonly CLOCK_SKEW_MS = 60 * 60 * 1000;
  private static readonly CLOCK_SKEW_TOLERANCE_MS = 10 * 1000;
  private static readonly CLOCK_SKEW_DURATION_TOLERANCE_SECONDS = 2;
  private static readonly CLOCK_SKEW_SESSION_WINDOW_MS = 12 * 60 * 60 * 1000;

  /**
   * Walk the raw video list and correlate them into a single list. This is
   * done by looking for videos with the same hash and start time, and
   * linking them together.
   */
  public static correlate(raw: RendererVideo[]) {
    raw.forEach((rv) => {
      rv.multiPov = [];
    });

    // Correct skewed cloud uploaders from their first affected session
    // onwards, without mutating the original video objects in app state.
    const skewedPlayers = VideoCorrelator.detectSkewedPlayers(raw);
    const prepared = raw.map((rv) => {
      const playerName = rv.player?._name?.toLowerCase();
      const skewFrom = playerName ? skewedPlayers.get(playerName) : undefined;
      if (
        !rv.cloud ||
        rv.start === undefined ||
        skewFrom === undefined ||
        rv.start < skewFrom
      ) {
        return rv;
      }

      return {
        ...rv,
        start: rv.start - VideoCorrelator.CLOCK_SKEW_MS,
        multiPov: [],
      };
    });

    const correlated: RendererVideo[] = [];
    const disk = prepared.filter((rv) => !rv.cloud);
    const cloud = prepared.filter((rv) => rv.cloud);

    disk.forEach((rv) => VideoCorrelator.correlateVideo(rv, correlated));
    cloud.forEach((rv) => VideoCorrelator.correlateVideo(rv, correlated));
    correlated.sort(VideoCorrelator.reverseChronologicalVideoSort);

    return correlated;
  }

  /**
   * Find cloud uploaders whose timestamps run exactly one hour ahead of
   * another player's copy of the same pull. The shared hash, encounter,
   * result, start offset and near-identical duration make this unambiguous.
   * Return the timestamp from which their uploads are skewed, so solo pulls
   * and future uploads are corrected while earlier pre-skew videos are not.
   */
  private static detectSkewedPlayers(
    raw: RendererVideo[],
  ): Map<string, number> {
    const skewedFrom = new Map<string, number>();
    const byHash = new Map<string, RendererVideo[]>();

    for (const rv of raw) {
      if (
        !rv.cloud ||
        rv.category !== VideoCategory.Raids ||
        !rv.player?._GUID ||
        !rv.uniqueHash ||
        rv.start === undefined ||
        rv.duration === undefined
      ) {
        continue;
      }

      const key = `${rv.category}|${rv.uniqueHash}`;
      const group = byHash.get(key);
      if (group) {
        group.push(rv);
      } else {
        byHash.set(key, [rv]);
      }
    }

    for (const group of byHash.values()) {
      for (const candidate of group) {
        // Key on the character name so a server transfer or GUID change
        // inherits the same skew window.
        const candidatePlayer = candidate.player?._name?.toLowerCase();
        if (!candidatePlayer) {
          continue;
        }

        let matched = false;
        for (const reference of group) {
          if (reference.player?._name?.toLowerCase() === candidatePlayer) {
            continue;
          }

          if (
            reference.encounterID !== candidate.encounterID ||
            reference.difficultyID !== candidate.difficultyID ||
            reference.result !== candidate.result
          ) {
            continue;
          }

          const startDelta = candidate.start! - reference.start!;
          if (
            Math.abs(startDelta - VideoCorrelator.CLOCK_SKEW_MS) >
            VideoCorrelator.CLOCK_SKEW_TOLERANCE_MS
          ) {
            continue;
          }

          const durationDelta = Math.abs(
            candidate.duration! - reference.duration!,
          );
          if (
            durationDelta >
            VideoCorrelator.CLOCK_SKEW_DURATION_TOLERANCE_SECONDS
          ) {
            continue;
          }

          matched = true;
          break;
        }

        if (!matched) {
          continue;
        }

        const skewFrom =
          candidate.start! - VideoCorrelator.CLOCK_SKEW_SESSION_WINDOW_MS;
        const existing = skewedFrom.get(candidatePlayer);
        if (existing === undefined || skewFrom < existing) {
          skewedFrom.set(candidatePlayer, skewFrom);
        }
      }
    }

    return skewedFrom;
  }

  private static correlateVideo(video: RendererVideo, videos: RendererVideo[]) {
    if (video.uniqueHash === undefined || video.start === undefined) {
      // We don't have the fields required to correlate this video to
      // any other so just add it and move on.
      videos.push(video);

      return;
    }

    // We might be able to correlate this, so loop over each of the videos we
    // already know about and look for a match. If several match, take the
    // one with the closest start time, so back to back pulls from multiple
    // players line up correctly.
    let bestMatch: RendererVideo | undefined;
    let bestDiff = Infinity;

    for (let i = 0; i < videos.length; i++) {
      const videoToCompare = videos[i];
      const sameHash = videoToCompare.uniqueHash === video.uniqueHash;

      const isEitherClip =
        video.category === VideoCategory.Clips ||
        videoToCompare.category === VideoCategory.Clips;

      const isEitherShuffle =
        video.category === VideoCategory.SoloShuffle ||
        videoToCompare.category === VideoCategory.SoloShuffle;

      const isEitherManual =
        video.category === VideoCategory.Manual ||
        videoToCompare.category === VideoCategory.Manual;

      if (
        (isEitherClip || isEitherShuffle || isEitherManual) &&
        video.videoName !== videoToCompare.videoName
      ) {
        // Only correlate clips if they are the literally the same video
        // with different storage. Otherwise we end up grouping from the
        // parent hash which is confusing.
        //
        // Same deal for solo shuffle. For solo shuffle correlation to
        // be relevant, we would need to have two users of the same guild
        // playing the same solo shuffle game, and uploading. Which is
        // entirely unlikely.
        //
        // ...and the same deal for manual too. It is impossible to
        // correlate manual clips between users as they have no combat
        // log basis.
        continue;
      }

      if (!sameHash || videoToCompare.start === undefined) {
        // Mismatching hash or no start time so either these videos or
        // not correlated or we can't prove they are these are correlated.
        continue;
      }

      // The hash is the same, but it could still be similar pull from a
      // different time so check the date. Don't look for an exact match
      // here as I'm not sure how accurate the start event in the combat log
      // is between players; surely it can vary slightly depending on local
      // system clock etc.
      const d1 = new Date(video.start);
      const d2 = new Date(videoToCompare.start);
      const closeStartTime = areDatesWithinSeconds(d1, d2, 60);

      if (!closeStartTime) {
        continue;
      }

      if (VideoCorrelator.hasOtherVideoFromSamePlayer(video, videoToCompare)) {
        // The hash doesn't change between pulls, so quick back to back
        // pulls (e.g. calibration chamber) can land inside the time window.
        // A player can't have two different videos of the same pull, so
        // this must be a different pull.
        continue;
      }

      const diff = Math.abs(d1.getTime() - d2.getTime());

      if (diff < bestDiff) {
        bestDiff = diff;
        bestMatch = videoToCompare;
      }
    }

    if (bestMatch) {
      // The video is a different POV of the same activity, link them. We
      // will never have more than one "parent" video.
      bestMatch.multiPov.push(video);
      return;
    }

    // We didn't correlate this video with another so just add it like
    // it is a normal video, this is the fallback case.
    videos.push(video);
  }

  /**
   * Check if the group headed by parent already contains a different video
   * from the same player as video. The same video stored on both disk and
   * in the cloud shares a name, so that doesn't count.
   */
  private static hasOtherVideoFromSamePlayer(
    video: RendererVideo,
    parent: RendererVideo,
  ) {
    const guid = video.player?._GUID;

    if (!guid) {
      return false;
    }

    return [parent, ...parent.multiPov].some(
      (rv) => rv.player?._GUID === guid && rv.videoName !== video.videoName,
    );
  }

  private static reverseChronologicalVideoSort(
    A: RendererVideo,
    B: RendererVideo,
  ) {
    let metricA;
    let metricB;

    if (A.clippedAt) {
      metricA = A.clippedAt;
    } else if (A.start) {
      metricA = A.start;
    } else {
      metricA = A.mtime;
    }

    if (B.clippedAt) {
      metricB = B.clippedAt;
    } else if (B.start) {
      metricB = B.start;
    } else {
      metricB = B.mtime;
    }

    return metricB - metricA;
  }
}
