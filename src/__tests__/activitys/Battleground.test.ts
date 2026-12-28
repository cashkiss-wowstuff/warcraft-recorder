jest.mock('electron', () => ({
  app: {
    getVersion: () => '1.0.0',
  },
}));

jest.mock('config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      get: (key: string) => {
        if (key === 'language') return 'English';
        throw new Error(`Unexpected config key: ${key}`);
      },
    }),
  },
}));

import Battleground from '../../activitys/Battleground';
import { Flavour, PlayerDeathType } from '../../main/types';
import { VideoCategory } from '../../types/VideoCategory';

const START_DATE = new Date('2022-12-25T12:00:00.000Z');
const END_DATE = new Date('2022-12-25T12:10:00.000Z');

const createBattleground = () =>
  new Battleground(
    new Date(START_DATE),
    VideoCategory.Battlegrounds,
    761,
    Flavour.Retail,
  );

const getEnemyDeath = (): PlayerDeathType => ({
  name: 'Alexsmite',
  specId: 253,
  date: new Date('2022-12-25T12:01:00.000Z'),
  timestamp: 60,
  friendly: false,
});

describe('Battleground', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('adds the three second overrun to duration after end', () => {
    const battleground = createBattleground();

    battleground.end(new Date(END_DATE), false);

    expect(battleground.duration).toBe(603);
  });

  test('resolves the retail battleground name from zone ID', () => {
    const battleground = createBattleground();

    expect(battleground.battlegroundName).toBe('The Battle for Gilneas');
  });

  test('formats a win filename when no player combatant is set', () => {
    const battleground = createBattleground();
    battleground.addDeath(getEnemyDeath());

    expect(battleground.getFileName()).toBe('The Battle for Gilneas (Win)');
  });

  test('estimates a win when the only death is an enemy death', () => {
    const battleground = createBattleground();
    battleground.addDeath(getEnemyDeath());

    expect(battleground.estimateResult()).toBe(true);
  });
});
