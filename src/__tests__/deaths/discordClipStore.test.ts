import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.mock('electron', () => ({
  app: { getPath: jest.fn() },
}));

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
    const everyone = {
      mode: 'everyone',
      players: [],
    } as const;
    expect(getDiscordClipAutoSettings()).toEqual({
      autoUploadEnabled: false,
      debugLogging: false,
      maxAutoUploadsPerPull: 3,
      deathUploadFilter: everyone,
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
    setDiscordMaxAutoUploadsPerPull(5);
    expect(getDiscordClipAutoSettings().deathUploadFilter).toEqual(savedFilter);

    // Invalid stored values fall back to defaults without losing valid fields.
    const file = path.join(userDataDir, 'deaths', 'discord-auto.json');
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

  test('reports unreadable settings so auto-upload fallback can be announced', () => {
    const file = path.join(userDataDir, 'deaths', 'discord-auto.json');
    expect(getDiscordClipAutoSettingsIssue()).toBeUndefined();

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      `\uFEFF${JSON.stringify({ autoUploadEnabled: true })}`,
      'utf8',
    );
    expect(getDiscordClipAutoSettingsIssue()).toContain('could not be parsed');
    expect(getDiscordClipAutoSettings().autoUploadEnabled).toBe(false);

    fs.writeFileSync(file, '{ broken', 'utf8');
    expect(getDiscordClipAutoSettingsIssue()).toContain('could not be parsed');

    fs.writeFileSync(file, '[]', 'utf8');
    expect(getDiscordClipAutoSettingsIssue()).toContain('invalid');

    fs.writeFileSync(
      file,
      JSON.stringify({ autoUploadEnabled: 'yes' }),
      'utf8',
    );
    expect(getDiscordClipAutoSettingsIssue()).toContain('switch is invalid');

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
    const jobs = loadDeathClipJobs(NOW + 5000, (job) => interrupted.push(job));
    const byId = Object.fromEntries(jobs.map((entry) => [entry.id, entry]));
    expect(byId.uploading.status).toBe('needs-check');
    expect(interrupted.map((entry) => entry.id)).toEqual(['uploading']);
    expect(byId.uploading.error).toContain('Check Discord');
    expect(byId.uploading.clippedAt).toBe(NOW + 100);
    expect(byId['failed-clipped'].clippedAt).toBe(NOW + 200);
    expect(byId['local-clipping'].status).toBe('pending');
    expect(byId['cloud-clipping'].status).toBe('available');
    expect(byId['cloud-pending'].status).toBe('available');
    expect(byId.uploaded.status).toBe('uploaded');
    expect(byId.uploaded.completedAt).toBe(NOW + 1000);
  });

  test('prunes old ordinary rows but keeps unresolved failures and retries', () => {
    const old = NOW - DEATH_CLIP_RETENTION_MS - 1;
    const jobs = pruneDeathClipJobs(
      [
        job({ id: 'old-uploaded', status: 'uploaded', createdAt: old }),
        job({ id: 'old-failed', status: 'failed', createdAt: old }),
        job({ id: 'old-needs-check', status: 'needs-check', createdAt: old }),
        job({ id: 'new-uploaded', status: 'uploaded', createdAt: NOW }),
      ],
      NOW,
    );
    expect(jobs.map((entry) => entry.id).sort()).toEqual([
      'new-uploaded',
      'old-failed',
      'old-needs-check',
    ]);

    const many = Array.from(
      { length: DEATH_CLIP_MAX_RESOLVED_ROWS + 15 },
      (_, i) =>
        job({
          id: `job-${i}`,
          status: 'uploaded',
          createdAt: NOW - i,
        }),
    );
    expect(pruneDeathClipJobs(many, NOW)).toHaveLength(
      DEATH_CLIP_MAX_RESOLVED_ROWS,
    );
  });
});
