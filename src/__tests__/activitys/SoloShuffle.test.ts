jest.mock('electron', () => ({
  app: {
    getVersion: jest.fn(() => '1.2.3'),
  },
}));

jest.mock('config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: jest.fn(() => ({
      get: jest.fn((key: string) => {
        if (key === 'language') return 'English';
        throw new Error(`Unexpected config key: ${key}`);
      }),
    })),
  },
}));

import { Flavour, PlayerDeathType } from '../../main/types';
import SoloShuffle from '../../activitys/SoloShuffle';
import Combatant from '../../main/Combatant';
import { VideoCategory } from '../../types/VideoCategory';

const START_DATE = new Date('2022-12-25T12:00:00.000Z');
const GAME_END_DATE = new Date('2022-12-25T12:06:00.000Z');

const secondsAfter = (date: Date, seconds: number) =>
  new Date(date.getTime() + seconds * 1000);

const getPlayerDeath = (
  deathDate: Date,
  timestamp: number,
  friendly: boolean,
): PlayerDeathType => ({
  name: 'Alexsmite',
  specId: 253,
  date: deathDate,
  timestamp,
  friendly,
});

const createCombatants = () => [
  new Combatant('Player-1329-09C34603', 0, 253),
  new Combatant('Player-1084-08A89569', 0, 256),
  new Combatant('Player-1092-0A70E103', 0, 557),
  new Combatant('Player-5810-0A3E1BD5', 1, 105),
  new Combatant('Player-5810-0A3E1BD7', 1, 107),
  new Combatant('Player-5810-0A3E1BD8', 1, 104),
];

const createNamedCombatant = (
  GUID: string,
  teamID: number,
  specID: number,
  name: string,
  realm: string,
  region: string,
) => {
  const combatant = new Combatant(GUID, teamID, specID);
  combatant.name = name;
  combatant.realm = realm;
  combatant.region = region;
  return combatant;
};

const createNamedCombatants = () => [
  createNamedCombatant(
    'Player-1329-09C34603',
    0,
    253,
    'Alexsmite',
    'Silvermoon',
    'EU',
  ),
  createNamedCombatant(
    'Player-1084-08A89569',
    1,
    256,
    'Enemy',
    'Stormrage',
    'US',
  ),
];

const addCombatants = (soloShuffle: SoloShuffle, combatants: Combatant[]) => {
  combatants.forEach((combatant) => soloShuffle.addCombatant(combatant));
  soloShuffle.playerGUID = combatants[0].GUID;
};

const createSoloShuffle = () => new SoloShuffle(START_DATE, 1672);

describe('SoloShuffle', () => {
  beforeEach(() => {
    jest.spyOn(console, 'info').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('summarizes a six-round match with duration, result and filename', () => {
    const soloShuffle = createSoloShuffle();

    addCombatants(soloShuffle, createCombatants());
    soloShuffle.addDeath(
      getPlayerDeath(secondsAfter(START_DATE, 45), 45, false),
    );

    for (let round = 2; round <= 6; round++) {
      const roundStartSeconds = (round - 1) * 60;
      soloShuffle.startRound(secondsAfter(START_DATE, roundStartSeconds));

      addCombatants(soloShuffle, createCombatants());
      soloShuffle.addDeath(
        getPlayerDeath(
          secondsAfter(START_DATE, roundStartSeconds + 45),
          roundStartSeconds + 45,
          true,
        ),
      );
    }

    soloShuffle.endGame(GAME_END_DATE);

    expect(soloShuffle.duration).toBe(363);
    expect(soloShuffle.getFileName()).toBe("Solo Shuffle Blade's Edge (1-5)");
    expect(soloShuffle.resultInfo).toBe('1-5');
    expect(soloShuffle.roundsWon).toBe(1);
    expect(soloShuffle.zoneName).toBe("Blade's Edge");
    expect(soloShuffle.deaths).toHaveLength(6);
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: true, duration: 45 },
      { round: 2, timestamp: 60, result: false, duration: 45 },
      { round: 3, timestamp: 120, result: false, duration: 45 },
      { round: 4, timestamp: 180, result: false, duration: 45 },
      { round: 5, timestamp: 240, result: false, duration: 45 },
      { round: 6, timestamp: 300, result: false, duration: 45 },
    ]);
  });

  test('initializes one unended retail round at the game start', () => {
    const soloShuffle = createSoloShuffle();

    expect(soloShuffle.zoneID).toBe(1672);
    expect(soloShuffle.zoneName).toBe("Blade's Edge");
    expect(soloShuffle.flavour).toBe(Flavour.Retail);
    expect(soloShuffle.overrun).toBe(3);
    expect(soloShuffle.resultInfo).toBe('0-1');
    expect(soloShuffle.deaths).toEqual([]);
    expect(soloShuffle.currentRound.startDate.getTime()).toBe(
      START_DATE.getTime(),
    );
    expect(soloShuffle.currentRound.result).toBe(false);
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: false },
    ]);
    expect(soloShuffle.getFileName()).toBe("Solo Shuffle Blade's Edge (0-1)");
  });

  test('records an enemy death as a win for team zero', () => {
    const soloShuffle = createSoloShuffle();
    const combatants = createCombatants();
    addCombatants(soloShuffle, combatants);
    const player = combatants[0];
    const death = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);

    soloShuffle.addDeath(death);

    expect(soloShuffle.player).toBe(player);
    expect(soloShuffle.getCombatant(player.GUID)).toBe(player);
    expect(soloShuffle.currentRound.result).toBe(true);
    expect(soloShuffle.currentRound.resultInfo).toBe('Win');
    expect(soloShuffle.currentRound.endDate?.getTime()).toBe(
      death.date.getTime(),
    );
    expect(soloShuffle.currentRound.deaths).toEqual([death]);
    expect(soloShuffle.resultInfo).toBe('1-0');
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: true, duration: 45 },
    ]);
  });

  test('records a friendly death as a loss for team zero', () => {
    const soloShuffle = createSoloShuffle();
    addCombatants(soloShuffle, createCombatants());
    const death = getPlayerDeath(secondsAfter(START_DATE, 90), 90, true);

    soloShuffle.addDeath(death);

    expect(soloShuffle.currentRound.result).toBe(false);
    expect(soloShuffle.currentRound.resultInfo).toBe('Loss');
    expect(soloShuffle.currentRound.endDate?.getTime()).toBe(
      death.date.getTime(),
    );
    expect(soloShuffle.currentRound.deaths).toEqual([death]);
    expect(soloShuffle.resultInfo).toBe('0-1');
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: false, duration: 90 },
    ]);
  });

  test('records an enemy death as a win for team one', () => {
    const soloShuffle = createSoloShuffle();
    const player = new Combatant('Player-team-one', 1, 256);
    const enemy = new Combatant('Player-team-zero', 0, 253);
    addCombatants(soloShuffle, [player, enemy]);
    const death = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);

    soloShuffle.addDeath(death);

    expect(soloShuffle.player).toBe(player);
    expect(soloShuffle.currentRound.result).toBe(true);
    expect(soloShuffle.currentRound.resultInfo).toBe('Win');
    expect(soloShuffle.resultInfo).toBe('1-0');
  });

  test('records a friendly death as a loss for team one', () => {
    const soloShuffle = createSoloShuffle();
    const player = new Combatant('Player-team-one', 1, 256);
    const enemy = new Combatant('Player-team-zero', 0, 253);
    addCombatants(soloShuffle, [player, enemy]);
    const death = getPlayerDeath(secondsAfter(START_DATE, 60), 60, true);

    soloShuffle.addDeath(death);

    expect(soloShuffle.currentRound.result).toBe(false);
    expect(soloShuffle.currentRound.resultInfo).toBe('Loss');
    expect(soloShuffle.resultInfo).toBe('0-1');
  });

  test('ignores a second death in the same round', () => {
    const soloShuffle = createSoloShuffle();
    addCombatants(soloShuffle, createCombatants());
    const firstDeath = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);
    const secondDeath = getPlayerDeath(
      secondsAfter(START_DATE, 120),
      120,
      true,
    );

    soloShuffle.addDeath(firstDeath);
    soloShuffle.addDeath(secondDeath);

    expect(soloShuffle.currentRound.endDate?.getTime()).toBe(
      firstDeath.date.getTime(),
    );
    expect(soloShuffle.currentRound.result).toBe(true);
    expect(soloShuffle.currentRound.deaths).toEqual([firstDeath]);
    expect(soloShuffle.deaths).toEqual([firstDeath]);
    expect(soloShuffle.resultInfo).toBe('1-0');
  });

  test('does not score a death when the player team is unknown', () => {
    const soloShuffle = createSoloShuffle();
    const player = new Combatant('Player-unknown-team', undefined, 253);
    soloShuffle.addCombatant(player);
    soloShuffle.playerGUID = player.GUID;
    const death = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);

    soloShuffle.addDeath(death);

    expect(soloShuffle.deaths).toEqual([]);
    expect(soloShuffle.currentRound.deaths).toEqual([]);
    expect(soloShuffle.currentRound.endDate).toBeUndefined();
    expect(soloShuffle.resultInfo).toBe('0-1');
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: false },
    ]);
  });

  test('starts a new round with an empty combatant map and player state', () => {
    const soloShuffle = createSoloShuffle();
    const firstRoundCombatants = createCombatants();
    addCombatants(soloShuffle, firstRoundCombatants);
    const firstRound = soloShuffle.currentRound;

    soloShuffle.startRound(secondsAfter(START_DATE, 60));

    expect(firstRound.combatantMap.size).toBe(6);
    expect(soloShuffle.currentRound.startDate.getTime()).toBe(
      secondsAfter(START_DATE, 60).getTime(),
    );
    expect(soloShuffle.currentRound.combatantMap.size).toBe(0);
    expect(soloShuffle.playerGUID).toBeUndefined();
    expect(soloShuffle.resultInfo).toBe('0-2');
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: false },
      { round: 2, timestamp: 60, result: false },
    ]);
  });

  test('ends the current round with the supplied winning team id', () => {
    const soloShuffle = createSoloShuffle();
    addCombatants(soloShuffle, createCombatants());
    const roundEnd = secondsAfter(START_DATE, 75);

    soloShuffle.endRound(roundEnd, 0);

    expect(soloShuffle.currentRound.result).toBe(true);
    expect(soloShuffle.currentRound.resultInfo).toBe('Win');
    expect(soloShuffle.currentRound.endDate?.getTime()).toBe(
      roundEnd.getTime(),
    );
    expect(soloShuffle.resultInfo).toBe('1-0');
    expect(soloShuffle.getTimelineSegments()).toEqual([
      { round: 1, timestamp: 0, result: true, duration: 75 },
    ]);
  });

  test('adds restitution deaths without ending the current round', () => {
    const soloShuffle = createSoloShuffle();
    addCombatants(soloShuffle, createCombatants());
    const death = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);

    soloShuffle.addRestitutionDeath(death);

    expect(soloShuffle.deaths).toEqual([death]);
    expect(soloShuffle.currentRound.deaths).toEqual([]);
    expect(soloShuffle.currentRound.endDate).toBeUndefined();
    expect(soloShuffle.currentRound.result).toBe(false);
    expect(soloShuffle.resultInfo).toBe('0-1');
  });

  test('builds metadata from the final round, timeline and app version', () => {
    const soloShuffle = createSoloShuffle();

    addCombatants(soloShuffle, [
      createNamedCombatant(
        'Player-first-round-player',
        0,
        254,
        'FirstPlayer',
        'FirstRealm',
        'US',
      ),
      createNamedCombatant(
        'Player-first-round-enemy',
        1,
        257,
        'FirstEnemy',
        'OtherRealm',
        'EU',
      ),
    ]);
    const firstDeath = getPlayerDeath(secondsAfter(START_DATE, 45), 45, false);
    soloShuffle.addDeath(firstDeath);

    soloShuffle.startRound(secondsAfter(START_DATE, 60));
    addCombatants(soloShuffle, createNamedCombatants());
    const secondDeath = getPlayerDeath(
      secondsAfter(START_DATE, 105),
      105,
      true,
    );
    soloShuffle.addDeath(secondDeath);

    soloShuffle.endGame(GAME_END_DATE);

    const rawPlayer = {
      _GUID: 'Player-1329-09C34603',
      _teamID: 0,
      _specID: 253,
      _name: 'Alexsmite',
      _realm: 'Silvermoon',
      _region: 'EU',
    };

    const rawEnemy = {
      _GUID: 'Player-1084-08A89569',
      _teamID: 1,
      _specID: 256,
      _name: 'Enemy',
      _realm: 'Stormrage',
      _region: 'US',
    };

    expect(soloShuffle.getMetadata()).toEqual({
      category: VideoCategory.SoloShuffle,
      zoneID: 1672,
      zoneName: "Blade's Edge",
      flavour: Flavour.Retail,
      duration: 363,
      result: true,
      deaths: [firstDeath, secondDeath],
      player: rawPlayer,
      soloShuffleRoundsWon: 1,
      soloShuffleRoundsPlayed: 2,
      soloShuffleTimeline: [
        { round: 1, timestamp: 0, result: true, duration: 45 },
        { round: 2, timestamp: 60, result: false, duration: 45 },
      ],
      combatants: [rawPlayer, rawEnemy],
      overrun: 3,
      start: START_DATE.getTime(),
      uniqueHash: 'cfb89450452c8761266793079a8f9c06',
      appVersion: '1.2.3',
    });
  });

  test('prefixes the filename with the player name when available', () => {
    const soloShuffle = createSoloShuffle();
    const [player] = createNamedCombatants();
    addCombatants(soloShuffle, [player]);
    soloShuffle.addDeath(
      getPlayerDeath(secondsAfter(START_DATE, 45), 45, false),
    );

    expect(soloShuffle.getFileName()).toBe(
      "Alexsmite - Solo Shuffle Blade's Edge (1-0)",
    );
  });

  test('rejects constructing without a zone id', () => {
    expect(() => new SoloShuffle(START_DATE, 0)).toThrow(
      '[Solo Shuffle] No zoneID set',
    );
  });

  test('throws when the player GUID is not set', () => {
    const soloShuffle = createSoloShuffle();

    expect(() => soloShuffle.player).toThrow(
      'Failed to get player combatant, playerGUID not set',
    );
  });

  test('throws when the player GUID is not a combatant in the current round', () => {
    const soloShuffle = createSoloShuffle();
    soloShuffle.playerGUID = 'Player-missing';

    expect(() => soloShuffle.player).toThrow('Player not found in combatants');
  });
});
