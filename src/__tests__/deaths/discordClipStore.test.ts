import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.mock('electron', () => ({ app: { getPath: jest.fn() } }));

import { app } from 'electron';
import {
  DEATH_CLIP_MAX_RESOLVED_ROWS,
  DEATH_CLIP_RETENTION_MS,
  getDiscordClipAutoSettings,
  getDiscordClipAutoSettingsIssue,
  loadDeathClipJobs,
  pruneDeathClipJobs,
  saveDeathClipJobs,
  setDiscordAutoUploadEnabled,
  setDiscordDeathUploadFilter,
  setDiscordDebugLogging,
  setDiscordMaxAutoUploadsPerPull,
} from '../../main/deaths/discordClipStore';
import type { DeathClipJob } from '../../main/deaths/types';

const mockGetPath = app.getPath as jest.Mock;
const NOW = 1_700_000_000_000;

function job(overrides: Partial<DeathClipJob> = {}): DeathClipJob {
  return {
    id: 'job-1',
    deathKey: 'death-1',
    povSource: 'local',
    povOwnerName: 'Eric',
    playerName: 'Thrall',
    playerGuid: 'Player-1-Thrall',
    deathTimestamp: 83,
    pullVideoName: 'Raid 2026-12-22',
    pullDurationSec: 220,
    clipOffsetSec: 75,
    clipDurationSec: 15,
    localVideoPath: 'C:/videos/Raid.mp4',
    caption: '**Thrall** died at 01:23 — local POV (Eric)',
    status: 'pending',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('Discord death clip job store', () => {
  let userDataDir: string;
  const autoFile = () => path.join(userDataDir, 'deaths', 'discord-auto.json');
  const jobsFile = () => path.join(userDataDir, 'deaths', 'discord-jobs.json');

  beforeEach(() => {
    userDataDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'wcr-death-clip-store-'),
    );
    mockGetPath.mockReset();
    mockGetPath.mockReturnValue(userDataDir);
  });

  afterEach(() => {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  test('auto upload, debug, max uploads, and audience default and persist independently', () => {
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: false,
      debugLogging: false,
      maxAutoUploadsPerPull: 3,
      deathUploadFilter: { mode: 'everyone', players: [] },
    });

    setDiscordMaxAutoUploadsPerPull(7);
    setDiscordAutoUploadEnabled(true);
    setDiscordDebugLogging(true);
    const savedFilter = setDiscordDeathUploadFilter({
      mode: 'specific',
      players: [' Thrall-Area52 ', 'thrall', '!Jaina', 'me', '!Me-Realm'],
    });
    expect(savedFilter).toEqual({
      mode: 'specific',
      players: ['Thrall', '!Jaina', 'me', '!me'],
    });
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: true,
      debugLogging: true,
      maxAutoUploadsPerPull: 7,
      deathUploadFilter: savedFilter,
    });

    setDiscordAutoUploadEnabled(false);
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: false,
      debugLogging: true,
      maxAutoUploadsPerPull: 7,
      deathUploadFilter: savedFilter,
    });
    setDiscordDebugLogging(false);
    expect(getDiscordClipAutoSettings().maxAutoUploadsPerPull).toBe(7);
    expect(getDiscordClipAutoSettings().deathUploadFilter).toEqual(savedFilter);
    expect(setDiscordMaxAutoUploadsPerPull(5)).toBe(5);
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: false,
      debugLogging: false,
      maxAutoUploadsPerPull: 5,
      deathUploadFilter: savedFilter,
    });

    // Invalid stored values fall back to defaults without losing valid fields.
    const file = autoFile();
    fs.writeFileSync(
      file,
      JSON.stringify({
        autoUploadEnabled: true,
        debugLogging: false,
        maxAutoUploadsPerPull: 999,
        deathUploadFilter: {
          mode: 'bogus',
          specificMode: 'bogus',
          players: ['Thrall', 4, 'thrall', '!Jaina'],
        },
      }),
    );
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: true,
      debugLogging: false,
      maxAutoUploadsPerPull: 3,
      deathUploadFilter: {
        mode: 'everyone',
        players: ['Thrall', '!Jaina'],
      },
    });
    if (process.platform !== 'win32') {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  test.each([
    { name: 'minimum', input: 1, expected: 1 },
    { name: 'maximum', input: 50, expected: 50 },
    { name: 'fractional in range floors down', input: 4.9, expected: 4 },
    { name: 'fractional below minimum', input: 0.5, expected: 3 },
    { name: 'zero', input: 0, expected: 3 },
    { name: 'above maximum', input: 51, expected: 3 },
    { name: 'NaN', input: Number.NaN, expected: 3 },
    { name: 'positive infinity', input: Number.POSITIVE_INFINITY, expected: 3 },
    { name: 'negative infinity', input: Number.NEGATIVE_INFINITY, expected: 3 },
    { name: 'non-number', input: '7' as unknown as number, expected: 3 },
  ])('normalizes max auto uploads per pull: $name', ({ input, expected }) => {
    expect(setDiscordMaxAutoUploadsPerPull(input)).toBe(expected);
    expect(getDiscordClipAutoSettings().maxAutoUploadsPerPull).toBe(expected);
  });

  test('reports unreadable settings so auto-upload fallback can be announced', () => {
    const file = autoFile();
    expect(getDiscordClipAutoSettingsIssue()).toBeUndefined();

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      `\uFEFF${JSON.stringify({ autoUploadEnabled: true })}`,
      'utf8',
    );
    expect(getDiscordClipAutoSettingsIssue()).toBe(
      'The saved Discord auto-upload settings could not be parsed',
    );
    expect(getDiscordClipAutoSettings().autoUploadEnabled).toBe(false);

    fs.writeFileSync(file, '{ broken', 'utf8');
    expect(getDiscordClipAutoSettingsIssue()).toBe(
      'The saved Discord auto-upload settings could not be parsed',
    );

    fs.writeFileSync(file, '[]', 'utf8');
    expect(getDiscordClipAutoSettingsIssue()).toBe(
      'The saved Discord auto-upload settings are invalid',
    );

    fs.writeFileSync(
      file,
      JSON.stringify({ autoUploadEnabled: 'yes' }),
      'utf8',
    );
    expect(getDiscordClipAutoSettingsIssue()).toBe(
      'The saved Discord auto-upload switch is invalid',
    );

    fs.writeFileSync(file, JSON.stringify({ autoUploadEnabled: true }), 'utf8');
    expect(getDiscordClipAutoSettingsIssue()).toBeUndefined();
  });

  test('saves jobs and recovers interrupted states on load', () => {
    saveDeathClipJobs([
      job({ id: 'uploading', status: 'uploading', clippedAt: NOW + 100 }),
      job({ id: 'failed-clipped', status: 'failed', clippedAt: NOW + 200 }),
      job({ id: 'local-clipping', status: 'clipping' }),
      job({
        id: 'cloud-clipping',
        povSource: 'cloud',
        cloudVideoName: 'Cloud Video',
        status: 'clipping',
      }),
      job({ id: 'cloud-pending', povSource: 'cloud', status: 'pending' }),
      job({ id: 'uploaded', status: 'uploaded', completedAt: NOW + 1000 }),
    ]);
    const interrupted: DeathClipJob[] = [];
    const jobs = loadDeathClipJobs(NOW + 5000, (entry) =>
      interrupted.push(entry),
    );
    const byId = Object.fromEntries(jobs.map((entry) => [entry.id, entry]));
    expect(byId.uploading.status).toBe('needs-check');
    expect(interrupted.map((entry) => entry.id)).toEqual(['uploading']);
    expect(byId.uploading.error).toBe(
      'WCR closed during the upload. Check Discord before retrying.',
    );
    expect(byId.uploading.clippedAt).toBe(NOW + 100);
    expect(byId['failed-clipped'].status).toBe('failed');
    expect(byId['failed-clipped'].clippedAt).toBe(NOW + 200);
    expect(byId['local-clipping'].status).toBe('pending');
    expect(byId['cloud-clipping'].status).toBe('available');
    expect(byId['cloud-pending'].status).toBe('available');
    expect(byId.uploaded.status).toBe('uploaded');
    expect(byId.uploaded.completedAt).toBe(NOW + 1000);
  });

  test('skips malformed rows, preserves optionals, fills timestamps, and sorts by createdAt', () => {
    const full = job({
      id: 'full',
      status: 'failed',
      pullUniqueHash: 'hash-1',
      pullStartMs: 12_345,
      encounterName: 'Boss',
      cloudVideoName: 'Cloud clip',
      error: 'Discord rejected the upload',
      clippedAt: NOW - 500,
      createdAt: NOW - 3000,
      updatedAt: NOW - 2000,
      completedAt: NOW - 1000,
    });
    const minimalStored = {
      id: 'minimal',
      deathKey: 'death-1',
      povSource: 'local',
      povOwnerName: 'Eric',
      playerName: 'Thrall',
      playerGuid: 'Player-1-Thrall',
      deathTimestamp: 83,
      pullVideoName: 'Raid 2026-12-22',
      pullDurationSec: 220,
      clipOffsetSec: 75,
      clipDurationSec: 15,
      caption: '**Thrall** died at 01:23 — local POV (Eric)',
      status: 'pending',
      pullUniqueHash: null,
      pullStartMs: null,
      encounterName: 99,
      localVideoPath: null,
      cloudVideoName: false,
      error: '',
      clippedAt: 'yesterday',
      completedAt: null,
      updatedAt: 'yesterday',
    };
    const minimal = job({
      id: 'minimal',
      status: 'pending',
      createdAt: NOW,
      updatedAt: NOW,
    });
    delete minimal.localVideoPath;
    const older = job({
      id: 'older',
      createdAt: NOW - 1000,
      updatedAt: NOW - 900,
    });
    const newer = job({
      id: 'newer',
      createdAt: NOW - 500,
      updatedAt: NOW - 400,
    });
    fs.mkdirSync(path.dirname(jobsFile()), { recursive: true });
    fs.writeFileSync(
      jobsFile(),
      JSON.stringify({
        version: 1,
        jobs: [
          null,
          'not-an-object',
          { id: 'missing-fields', status: 'pending' },
          { ...full, id: 42 },
          { ...full, id: 'unknown-status', status: 'mystery' },
          { ...full, id: 'bad-pov', povSource: 'remote' },
          { ...full, id: 'bad-upload', status: 'uploading', caption: null },
          minimalStored,
          older,
          full,
          newer,
        ],
      }),
    );
    const interrupted = jest.fn();
    expect(loadDeathClipJobs(NOW, interrupted)).toStrictEqual([
      minimal,
      newer,
      older,
      full,
    ]);
    expect(interrupted).not.toHaveBeenCalled();
  });

  test('prunes old ordinary rows but keeps unresolved failures and retries', () => {
    const retention = 90 * 24 * 60 * 60 * 1000;
    expect(DEATH_CLIP_RETENTION_MS).toBe(retention);
    const boundary = NOW - retention;
    const old = boundary - 1;
    const jobs = pruneDeathClipJobs(
      [
        job({ id: 'old-uploaded', status: 'uploaded', createdAt: old }),
        job({ id: 'old-failed', status: 'failed', createdAt: old - 2 }),
        job({
          id: 'old-needs-check',
          status: 'needs-check',
          createdAt: old - 1,
        }),
        job({
          id: 'boundary-uploaded',
          status: 'uploaded',
          createdAt: boundary,
        }),
        job({ id: 'new-uploaded', status: 'uploaded', createdAt: NOW }),
      ],
      NOW,
    );
    expect(jobs.map((entry) => entry.id)).toEqual([
      'new-uploaded',
      'boundary-uploaded',
      'old-needs-check',
      'old-failed',
    ]);

    expect(DEATH_CLIP_MAX_RESOLVED_ROWS).toBe(1000);
    const many = Array.from(
      { length: DEATH_CLIP_MAX_RESOLVED_ROWS + 15 },
      (_, i) =>
        job({
          id: `job-${i}`,
          status: 'uploaded',
          createdAt: NOW - i,
        }),
    );
    expect(pruneDeathClipJobs(many, NOW).map((entry) => entry.id)).toEqual(
      Array.from({ length: 1000 }, (_, i) => `job-${i}`),
    );
  });
});
