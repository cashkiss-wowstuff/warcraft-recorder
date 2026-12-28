jest.mock('config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      get: () => 'English',
    }),
  },
}));

jest.mock('electron', () => ({
  app: {
    getVersion: () => 'test',
  },
}));

jest.mock('storage/CloudClient', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      getKeystoneTimers: () => Promise.reject(new Error('offline')),
    }),
  },
}));

import ChallengeModeDungeon from '../../activitys/ChallengeModeDungeon';
import Combatant from '../../main/Combatant';
import { Flavour } from '../../main/types';

const START_DATE = '2022-12-25T12:00:00.000Z';

const getRelativeDate = (initialDate: Date, secs: number) =>
  new Date(initialDate.getTime() + 1000 * secs);

const createDungeon = (
  startDate: Date,
  zoneID: number,
  mapID: number,
  level: number,
  affixes: number[],
) =>
  new ChallengeModeDungeon(
    startDate,
    zoneID,
    mapID,
    level,
    affixes,
    Flavour.Retail,
  );

const createCombatants = () => [
  new Combatant('Player-1329-09C34603', 0, 253),
  new Combatant('Player-1084-08A89569', 0, 256),
  new Combatant('Player-1092-0A70E103', 0, 557),
  new Combatant('Player-5810-0A3E1BD5', 0, 105),
  new Combatant('Player-5810-0A3E1BD6', 0, 107),
];

const addCombatantsAndPlayer = (dungeon: ChallengeModeDungeon) => {
  const combatants = createCombatants();

  for (const combatant of combatants) {
    dungeon.addCombatant(combatant);
  }

  dungeon.playerGUID = combatants[0].GUID;
};

const addDeaths = (
  dungeon: ChallengeModeDungeon,
  startDate: Date,
  relatives: number[],
) => {
  for (const relative of relatives) {
    dungeon.addDeath({
      name: 'Alexsmite',
      specId: 253,
      date: getRelativeDate(startDate, relative),
      timestamp: relative,
      friendly: false,
    });
  }
};

describe('ChallengeModeDungeon', () => {
  test('Basic Challenge Mode', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T12:30:00.000Z');
    const dungeon = createDungeon(startDate, 1822, 353, 10, [159, 10, 152, 9]);

    addCombatantsAndPlayer(dungeon);
    addDeaths(dungeon, startDate, [60, 120, 180, 240, 300]);
    dungeon.endChallengeMode(endDate, 1825, true);

    expect(dungeon.duration).toBe(1800);
    expect(dungeon.deaths.length).toBe(5);
    expect(dungeon.CMDuration).toBe(1825);
    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(1);
  });

  test('Hard Depleted Challenge Mode', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T13:00:00.000Z');
    const dungeon = createDungeon(startDate, 1822, 353, 10, [159, 10, 152, 9]);

    addCombatantsAndPlayer(dungeon);
    addDeaths(dungeon, startDate, [60, 120, 180, 240, 300]);
    dungeon.endChallengeMode(endDate, 3625, true);

    expect(dungeon.duration).toBe(3600);
    expect(dungeon.deaths.length).toBe(5);
    expect(dungeon.CMDuration).toBe(3625);
    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(0);
  });

  test('Peril Does Not Extend Timer', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T12:34:00.000Z');
    const dungeon = createDungeon(startDate, 1822, 353, 10, [159, 10, 152, 9]);

    addCombatantsAndPlayer(dungeon);
    dungeon.endChallengeMode(endDate, 2040, true);

    expect(dungeon.duration).toBe(2040);
    expect(dungeon.deaths.length).toBe(0);
    expect(dungeon.CMDuration).toBe(2040);
    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(0);
  });

  test('Peril Depleted Challenge Mode', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T12:34:00.000Z');
    const dungeon = createDungeon(startDate, 1822, 353, 10, [159, 10, 152, 9]);

    addCombatantsAndPlayer(dungeon);
    addDeaths(dungeon, startDate, [60, 120, 180]);
    dungeon.endChallengeMode(endDate, 2085, true);

    expect(dungeon.duration).toBe(2040);
    expect(dungeon.deaths.length).toBe(3);
    expect(dungeon.CMDuration).toBe(2085);
    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(0);
  });

  test('Retail Challenge Mode Allows Timer Grace', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T12:34:00.999Z');
    const dungeon = createDungeon(startDate, 2875, 558, 20, []);

    dungeon.endChallengeMode(endDate, 2040.999, true);

    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(1);
  });

  test('Retail Challenge Mode Depletes At One Second Over Timer', () => {
    const startDate = new Date(START_DATE);
    const endDate = new Date('2022-12-25T12:34:01.000Z');
    const dungeon = createDungeon(startDate, 2875, 558, 20, []);

    dungeon.endChallengeMode(endDate, 2041, true);

    expect(dungeon.result).toBe(true);
    expect(dungeon.upgradeLevel).toBe(0);
  });
});
