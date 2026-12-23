/**
 * Render a temporary clip for an automatic Discord death upload. The temp file
 * never enters the WCR clip library; the caller removes it after the upload.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'fluent-ffmpeg';
import { ffmpegPathAbs } from '../VideoProcessQueue';

const REMOTE_INPUT_OPTIONS = [
  '-reconnect 1',
  '-reconnect_on_network_error 1',
  '-reconnect_on_http_error 5xx',
  '-reconnect_delay_max 7',
  '-rw_timeout 15000000',
];

function isRemoteSource(source: string): boolean {
  return /^https?:\/\//i.test(source);
}

export async function renderDeathClipToTemp(args: {
  source: string;
  offsetSec: number;
  durationSec: number;
}): Promise<string> {
  ffmpeg.setFfmpegPath(ffmpegPathAbs);
  const outputPath = path.join(
    os.tmpdir(),
    `wcr-discord-death-${process.pid}-${Date.now()}-${crypto
      .randomBytes(4)
      .toString('hex')}.mp4`,
  );

  try {
    await new Promise<void>((resolve, reject) => {
      const command = ffmpeg(args.source);
      if (isRemoteSource(args.source)) {
        command.inputOptions(REMOTE_INPUT_OPTIONS);
      }
      command
        .setStartTime(Math.max(0, args.offsetSec))
        .setDuration(args.durationSec)
        .withVideoCodec('copy')
        .withAudioCodec('copy')
        .outputOptions([
          '-map 0',
          '-avoid_negative_ts make_zero',
          '-movflags +faststart',
        ])
        .on('end', () => resolve())
        .on('error', (err: Error) => reject(err))
        .output(outputPath)
        .run();
    });
    return outputPath;
  } catch (err) {
    await fs.promises.rm(outputPath, { force: true }).catch(() => undefined);
    throw err;
  }
}
