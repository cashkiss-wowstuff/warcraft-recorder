import { VideoCategory } from '../../types/VideoCategory';
import type {
  DeathFacts,
  DiscordDeathUploadFilter,
} from '../../main/deaths/types';
import {
  buildCloudCaption,
  buildLocalCaption,
  createCloudDeathClipJob,
  createLocalDeathClipJob,
  DEFAULT_DISCORD_CLIP_TIMING,
  DEFAULT_MAX_AUTO_UPLOADS_PER_PULL,
  deathMatchesUploadFilter,
  findCloudPovForJob,
  formatFightTime,
  MAX_AUTO_UPLOADS_PER_PULL,
  MAX_FILTER_PLAYERS,
  MIN_AUTO_UPLOADS_PER_PULL,
  normalizeDeathUploadFilter,
  normalizeFilterPlayerNames,
  selectAutoUploadDeaths,
  selectEligibleDeaths,
  shortPlayerName,
} from '../../main/deaths/discordClipRules';

const NOW = 1_700_000_000_000;

function death(
  name: string,
  timestamp: number,
  extra: Partial<DeathFacts> = {},
): DeathFacts {
  return {
    name,
    guid: `Player-1-${name}`,
    timestamp,
    isOwn: false,
    maxHp: 100,
    defensives: [],
    defensiveOptions: [],
    debuffs: [],
    nearbyDeaths: [],
    castsLast15s: [],
    ...extra,
  };
}

function names(entries: Array<{ fact: { name: string } }>): string[] {
  return entries.map((entry) => entry.fact.name);
}

function eligible(
  deaths: DeathFacts[],
  args: {
    encounterDurationSec?: number;
    recordingDurationSec?: number;
    timing?: { clipBeforeSec: number; clipAfterSec: number };
  } = {},
) {
  return selectEligibleDeaths({
    deaths,
    encounterDurationSec: 100,
    recordingDurationSec: 110,
    ...args,
  });
}

describe('Discord death clip rules', () => {
  test('uses 10s before and 5s after by default, with the +2s video sync', () => {
    expect(DEFAULT_DISCORD_CLIP_TIMING).toEqual({
      clipBeforeSec: 10,
      clipAfterSec: 5,
    });
    const [entry] = eligible([death('Thrall', 20)]);
    expect(entry.clipOffsetSec).toBe(12);
    expect(entry.clipDurationSec).toBe(15);
  });

  test('uses explicit WCR timing and clamps clips to the recording', () => {
    const [early, late] = eligible([death('Thrall', 5), death('Jaina', 22)], {
      recordingDurationSec: 25,
      timing: { clipBeforeSec: 20, clipAfterSec: 4 },
    });
    expect(early.clipOffsetSec).toBe(0);
    expect(early.clipDurationSec).toBe(24);
    expect(late.clipOffsetSec).toBe(4);
    expect(late.clipDurationSec).toBe(21);
  });

  test('skips self-resurrection deaths before counting mass deaths', () => {
    const deaths = [
      death('Priest', 10, { selfResurrection: 'restitution' }),
      death('Shaman', 10.5, { selfResurrection: 'reincarnation' }),
      death('A', 10.1),
      death('B', 10.2),
    ];
    // Only 2 eligible deaths remain, below the 3-death mass-death threshold.
    expect(names(eligible(deaths))).toEqual(['A', 'B']);
  });

  test('auto upload defaults to the first 3 eligible deaths and honors a custom cap', () => {
    expect(DEFAULT_MAX_AUTO_UPLOADS_PER_PULL).toBe(3);
    expect(MIN_AUTO_UPLOADS_PER_PULL).toBe(1);
    expect(MAX_AUTO_UPLOADS_PER_PULL).toBe(50);
    const deaths = [
      death('Fourth', 40),
      death('Third', 30),
      death('Second', 20),
      death('First', 10),
      death('Fifth', 50),
      death('SelfRes', 1, { selfResurrection: 'restitution' }),
      death('LastFiveSec', 96),
    ];
    const base = {
      deaths,
      encounterDurationSec: 100,
      recordingDurationSec: 110,
    };
    expect(names(selectAutoUploadDeaths(base))).toEqual([
      'First',
      'Second',
      'Third',
    ]);
    expect(names(selectAutoUploadDeaths({ ...base, maxDeaths: 1 }))).toEqual([
      'First',
    ]);
    expect(names(selectAutoUploadDeaths({ ...base, maxDeaths: 4 }))).toEqual([
      'First',
      'Second',
      'Third',
      'Fourth',
    ]);
    expect(
      selectAutoUploadDeaths({
        deaths: Array.from({ length: 55 }, (_, i) =>
          death(`Player${i + 1}`, 10 + i * 8),
        ),
        encounterDurationSec: 1000,
        recordingDurationSec: 1010,
        maxDeaths: 999,
      }).length,
    ).toBe(MAX_AUTO_UPLOADS_PER_PULL);
    expect(
      selectAutoUploadDeaths({ ...base, maxDeaths: MIN_AUTO_UPLOADS_PER_PULL })
        .length,
    ).toBe(1);
    expect(names(selectAutoUploadDeaths({ ...base, maxDeaths: 0 }))).toEqual([
      'First',
    ]);
  });

  test('filters deaths by configured audience before applying the per-pull cap', () => {
    const deaths = [
      death('Alice-Area52', 10),
      death('Eric-Realm', 20, { isOwn: true }),
      death('Bob', 30),
      death('Carol', 40),
    ];
    const base = {
      deaths,
      encounterDurationSec: 100,
      recordingDurationSec: 110,
      maxDeaths: 2,
    };
    const autoNames = (filter?: DiscordDeathUploadFilter) =>
      names(selectAutoUploadDeaths({ ...base, filter }));

    expect(autoNames()).toEqual(['Alice-Area52', 'Eric-Realm']);
    expect(autoNames({ mode: 'own', players: [] })).toEqual(['Eric-Realm']);
    expect(
      autoNames({ mode: 'specific', players: ['alice', 'CAROL-Realm'] }),
    ).toEqual(['Alice-Area52', 'Carol']);
    expect(autoNames({ mode: 'specific', players: ['!Alice'] })).toEqual([
      'Eric-Realm',
      'Bob',
    ]);
    expect(autoNames({ mode: 'specific', players: ['me'] })).toEqual([
      'Eric-Realm',
    ]);
    expect(autoNames({ mode: 'specific', players: ['!me'] })).toEqual([
      'Alice-Area52',
      'Bob',
    ]);
    expect(autoNames({ mode: 'specific', players: [] })).toEqual([]);
  });

  test('normalizes player names, exclusions, me alias, and legacy filters', () => {
    expect(
      normalizeFilterPlayerNames([
        ' Thrall-Area52 ',
        'thrall',
        '!Jaina',
        'me',
        '!Me-Realm',
        42,
        '',
        '!',
      ]),
    ).toEqual(['Thrall', '!Jaina', 'me', '!me']);
    expect(MAX_FILTER_PLAYERS).toBe(100);
    expect(
      normalizeFilterPlayerNames(
        Array.from({ length: MAX_FILTER_PLAYERS + 5 }, (_, i) => `P${i}`),
      ),
    ).toHaveLength(MAX_FILTER_PLAYERS);
    expect(normalizeDeathUploadFilter(undefined)).toEqual({
      mode: 'everyone',
      players: [],
    });
    expect(
      normalizeDeathUploadFilter({
        mode: 'own',
        specificMode: 'bogus',
        players: 'nope',
      }),
    ).toEqual({
      mode: 'own',
      players: [],
    });
    expect(
      normalizeDeathUploadFilter({
        mode: 'specific',
        specificMode: 'exclude',
        players: ['Thrall', '!Jaina'],
      }),
    ).toEqual({
      mode: 'specific',
      players: ['!Thrall', '!Jaina'],
    });

    const matches = (name: string, players: string[], isOwn = false) =>
      deathMatchesUploadFilter(death(name, 10, { isOwn }), {
        mode: 'specific',
        players,
      });

    expect(matches('Thrall-Area52', ['thrall'])).toBe(true);
    expect(matches('Thrall', ['!thrall'])).toBe(false);
    expect(matches('Other', ['!thrall'])).toBe(true);
    expect(matches('Other', ['me'], true)).toBe(true);
    expect(matches('Other', ['me'])).toBe(false);
    expect(matches('Other', ['!me'], true)).toBe(false);
    expect(matches('Alice', ['Alice', '!alice'])).toBe(false);
    expect(matches('Bob', ['Alice', '!alice'])).toBe(false);
  });

  test('ignores every death in a 3+ death group spanning at most 3s', () => {
    expect(
      names(
        eligible([
          death('A', 10),
          death('B', 11),
          death('C', 13), // 10..13 is exactly 3s inclusive
          death('D', 20.1), // outside that group
        ]),
      ),
    ).toEqual(['D']);

    expect(
      eligible([
        death('A', 10),
        death('B', 11),
        death('C', 13.01), // span 3.01s, not a mass death
      ]),
    ).toHaveLength(3);
  });

  test('drops deaths in the last 5s of the encounter and outside it', () => {
    const entries = eligible(
      [
        death('Before', -0.1),
        death('Early', 94.99),
        death('Edge', 95),
        death('Late', 99),
        death('After', 101),
      ],
      { recordingDurationSec: 120 },
    );
    expect(names(entries)).toEqual(['Early']);
  });

  test('formats in-fight time and captions by POV', () => {
    expect(formatFightTime(5)).toBe('00:05');
    expect(formatFightTime(83)).toBe('01:23');
    expect(formatFightTime(3723)).toBe('1:02:03');
    expect(shortPlayerName('Thrall-Area52-US')).toBe('Thrall');
    expect(buildLocalCaption('Thrall', 83, 'Eric')).toBe(
      '**Thrall** died at 01:23 — local POV (Eric)',
    );
    expect(buildCloudCaption('Thrall', 83, 'Thrall')).toBe(
      '**Thrall** died at 01:23 — cloud POV (Thrall)',
    );
  });

  test('builds deterministic local/cloud jobs and matches only the dead player cloud POV', () => {
    const [entry] = eligible([death('Thrall-Area52-US', 83)], {
      encounterDurationSec: 200,
      recordingDurationSec: 220,
    });
    const localArgs = {
      pullVideoName: 'Raid 2026-12-22',
      pullUniqueHash: 'pull-hash',
      pullStartMs: 1000,
      pullDurationSec: 220,
      localVideoPath: 'C:/videos/Raid.mp4',
      localPlayerName: 'Eric',
      death: entry,
    };
    const local = createLocalDeathClipJob({
      ...localArgs,
      encounterName: 'Test Boss',
      now: NOW,
    });
    expect(local.id).toBe(
      createLocalDeathClipJob({ ...localArgs, now: NOW + 500 }).id,
    );
    expect(local.status).toBe('pending');
    expect(local.povOwnerName).toBe('Eric');
    expect(local.playerName).toBe('Thrall');

    const cloudPov = {
      videoName: 'Thrall Raid',
      cloud: true,
      category: VideoCategory.Raids,
      uniqueHash: 'pull-hash',
      start: 1000,
      player: { _name: 'Thrall-Area52-US' },
    };
    const wrongPlayer = {
      ...cloudPov,
      videoName: 'Jaina Raid',
      player: { _name: 'Jaina' },
    };
    const wrongCategory = {
      ...cloudPov,
      category: VideoCategory.MythicPlus,
    };
    expect(
      findCloudPovForJob(local, [wrongPlayer, wrongCategory, cloudPov]),
    ).toBe(cloudPov);

    const cloud = createCloudDeathClipJob(local, cloudPov, NOW);
    expect(cloud.status).toBe('available');
    expect(cloud.povSource).toBe('cloud');
    expect(cloud.povOwnerName).toBe('Thrall');
    expect(cloud.caption).toBe('**Thrall** died at 01:23 — cloud POV (Thrall)');
    expect(
      findCloudPovForJob({ ...local, povSource: 'cloud' }, [cloudPov]),
    ).toBeUndefined();
  });
});
