/**
 * Compress an oversized clip for Discord with the bundled ffmpeg.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'fluent-ffmpeg';
import { ffmpegPathAbs } from '../VideoProcessQueue';

export const DISCORD_MAX_FILE_BYTES = 20 * 1024 * 1024;

export class DiscordCompressionTooLargeError extends Error {
  constructor() {
    super('Clip is still too large for Discord after compression.');
    this.name = 'DiscordCompressionTooLargeError';
  }
}

type CompressionProfile = {
  crf: number;
  maxHeight: number;
  audioBitrate: string;
};

const PROFILES: CompressionProfile[] = [
  { crf: 26, maxHeight: 720, audioBitrate: '96k' },
  { crf: 30, maxHeight: 480, audioBitrate: '64k' },
];

function runFfmpeg(
  inputPath: string,
  outputPath: string,
  profile: CompressionProfile,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const command = ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .audioBitrate(profile.audioBitrate)
      .videoFilters(`scale=-2:'min(${profile.maxHeight},ih)'`)
      .outputOptions([
        '-preset fast',
        `-crf ${profile.crf}`,
        '-pix_fmt yuv420p',
        '-movflags +faststart',
        '-y',
      ])
      .output(outputPath);

    command
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}

function tempOutputPath(): string {
  const random = Math.random().toString(36).slice(2);
  return path.join(
    os.tmpdir(),
    `wcr-discord-${process.pid}-${Date.now()}-${random}.mp4`,
  );
}

/**
 * Create a temporary compressed copy of a clip. Uses at most two bounded
 * encoding passes (720p CRF 26, then 480p CRF 30 if still too large). The
 * caller owns the returned temporary path and must remove it in a finally
 * block. On failure or if still too large, this function removes the temp
 * file itself.
 */
export async function compressForDiscord(inputPath: string): Promise<string> {
  ffmpeg.setFfmpegPath(ffmpegPathAbs);
  const outputPath = tempOutputPath();

  try {
    let lastSize = 0;
    for (const profile of PROFILES) {
      await runFfmpeg(inputPath, outputPath, profile);
      const stat = await fs.promises.stat(outputPath);
      lastSize = stat.size;
      if (stat.size <= DISCORD_MAX_FILE_BYTES) {
        return outputPath;
      }
    }

    console.warn(
      '[Discord] Compressed clip still exceeds size limit:',
      lastSize,
    );
    throw new DiscordCompressionTooLargeError();
  } catch (err) {
    await fs.promises.rm(outputPath, { force: true }).catch(() => undefined);
    throw err;
  }
}
