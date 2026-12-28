import ArenaMatch from '../../activitys/ArenaMatch';
import Combatant from '../../main/Combatant';
import { Flavour } from '../../main/types';
import { VideoCategory } from '../../types/VideoCategory';

jest.mock('../../config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      get: (key: string) => {
        if (key === 'language') {
          return 'English';
        }

        throw new Error(`Unexpected config key: ${key}`);
      },
    }),
  },
}));

jest.mock('electron', () => ({
  app: {
    getVersion: () => 'jest-version',
  },
}));

const START_DATE = '2022-12-25T12:00:00';
const END_DATE = '2022-12-25T12:05:00';

const makeCombatant = (
  guid: string,
  teamID: number,
  specID: number,
  name?: string,
): Combatant => {
  const combatant = new Combatant(guid, teamID, specID);

  if (name !== undefined) {
    combatant.name = name;
  }

  return combatant;
};

interface ArenaOptions {
  category?: VideoCategory;
  zoneID?: number;
  flavour?: Flavour;
}

const makeArena = ({
  category = VideoCategory.TwoVTwo,
  zoneID = 1672,
  flavour = Flavour.Retail,
}: ArenaOptions = {}) =>
  new ArenaMatch(new Date(START_DATE), category, zoneID, flavour);

const endArena = (arena: ArenaMatch, winningTeamID = 0) =>
  arena.endArena(new Date(END_DATE), winningTeamID);

const addPlayer = (
  arena: ArenaMatch,
  guid = 'Player-Player',
  teamID = 0,
  name?: string,
) => {
  const player = makeCombatant(guid, teamID, 253, name);
  arena.addCombatant(player);
  arena.playerGUID = player.GUID;
  return player;
};

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each([
  ['win', 0, true, 'Win', "2v2 Blade's Edge (Win)"],
  ['loss', 1, false, 'Loss', "2v2 Blade's Edge (Loss)"],
] as const)(
  'records a Retail 2v2 %s',
  (_label, winningTeam, result, resultInfo, fileName) => {
    const arenaMatch = makeArena();
    const combatants = [
      makeCombatant('Player-1329-09C34603', 0, 253),
      makeCombatant('Player-1084-08A89569', 0, 256),
      makeCombatant('Player-1092-0A70E103', 1, 557),
      makeCombatant('Player-5810-0A3E1BD5', 1, 105),
    ];

    arenaMatch.playerGUID = combatants[0].GUID;
    combatants.forEach((combatant) => arenaMatch.addCombatant(combatant));
    arenaMatch.endArena(new Date(END_DATE), winningTeam);

    expect(arenaMatch.duration).toBe(303);
    expect(arenaMatch.result).toBe(result);
    expect(arenaMatch.resultInfo).toBe(resultInfo);
    expect(arenaMatch.zoneName).toBe("Blade's Edge");
    expect(arenaMatch.getFileName()).toBe(fileName);
  },
);

test('throws when duration is read before the arena has ended', () => {
  expect(() => makeArena().duration).toThrow();
});

test('prefixes the filename with the player name when available', () => {
  const arenaMatch = makeArena();
  addPlayer(arenaMatch, 'Player-Named', 0, 'Alexsmite');
  endArena(arenaMatch);

  expect(arenaMatch.getFileName()).toBe("Alexsmite - 2v2 Blade's Edge (Win)");
});

test('omits the player prefix and warns when the player is unavailable', () => {
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const arenaMatch = makeArena();
  arenaMatch.result = true;

  expect(arenaMatch.getFileName()).toBe("2v2 Blade's Edge (Win)");
  expect(warnSpy).toHaveBeenCalled();
});

test.each([
  ['2v2', VideoCategory.TwoVTwo, "2v2 Blade's Edge (Win)"],
  ['3v3', VideoCategory.ThreeVThree, "3v3 Blade's Edge (Win)"],
  ['5v5', VideoCategory.FiveVFive, "5v5 Blade's Edge (Win)"],
  ['Skirmish', VideoCategory.Skirmish, "Skirmish Blade's Edge (Win)"],
] as const)('formats the %s filename', (_label, category, fileName) => {
  const arenaMatch = makeArena({ category });
  addPlayer(arenaMatch);
  endArena(arenaMatch);

  expect(arenaMatch.getFileName()).toBe(fileName);
});

test('rejects an unsupported arena category', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const arenaMatch = makeArena({ category: VideoCategory.SoloShuffle });

  expect(() => arenaMatch.getFileName()).toThrow();
});

test.each([
  [Flavour.Retail, 1672, "Blade's Edge"],
  [Flavour.Retail, 617, 'Dalaran Sewers'],
  [Flavour.Classic, 562, "Blade's Edge"],
  [Flavour.Classic, 617, 'Dalaran'],
] as const)('resolves %s zone %i to %s', (flavour, zoneID, zoneName) => {
  const arenaMatch = makeArena({ flavour, zoneID });

  expect(arenaMatch.zoneID).toBe(zoneID);
  expect(arenaMatch.zoneName).toBe(zoneName);
});

test('throws when zoneName is read without a zoneID', () => {
  const arenaMatch = makeArena({ zoneID: 0 });

  expect(() => arenaMatch.zoneName).toThrow();
});

test.each([
  [4, VideoCategory.TwoVTwo, "2v2 Blade's Edge (Win)"],
  [5, VideoCategory.ThreeVThree, "3v3 Blade's Edge (Win)"],
  [6, VideoCategory.ThreeVThree, "3v3 Blade's Edge (Win)"],
  [7, VideoCategory.FiveVFive, "5v5 Blade's Edge (Win)"],
] as const)(
  'Classic %i combatants sets %s',
  (combatants, category, fileName) => {
    const arenaMatch = makeArena({
      category: VideoCategory.Skirmish,
      zoneID: 562,
      flavour: Flavour.Classic,
    });

    for (let i = 0; i < combatants; i++) {
      arenaMatch.addCombatant(makeCombatant(`Player-Classic-${i}`, 0, 253));
    }

    arenaMatch.playerGUID = 'Player-Classic-0';
    endArena(arenaMatch);

    expect(arenaMatch.category).toBe(category);
    expect(arenaMatch.getFileName()).toBe(fileName);
  },
);

test('Retail addCombatant leaves the category unchanged', () => {
  const arenaMatch = makeArena({ category: VideoCategory.Skirmish });

  for (let i = 0; i < 7; i++) {
    arenaMatch.addCombatant(makeCombatant(`Player-Retail-${i}`, 0, 253));
  }

  expect(arenaMatch.category).toBe(VideoCategory.Skirmish);
});

test.each([
  ['no player GUID', undefined],
  ['missing player combatant', 'Player-Missing'],
] as const)('returns false when %s', (_label, playerGUID) => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const arenaMatch = makeArena();
  arenaMatch.addCombatant(makeCombatant('Player-Other', 0, 253));

  if (playerGUID) {
    arenaMatch.playerGUID = playerGUID;
  }

  expect(arenaMatch.determineArenaMatchResult(0)).toBe(false);
});

test.each([
  [0, 0, true],
  [0, 1, false],
  [1, 0, false],
  [1, 1, true],
] as const)(
  'team %i against winner %i reports %s',
  (playerTeam, winningTeam, expected) => {
    const arenaMatch = makeArena();
    addPlayer(arenaMatch, 'Player-Result', playerTeam);

    expect(arenaMatch.determineArenaMatchResult(winningTeam)).toBe(expected);
  },
);

test('getMetadata describes the arena and its deterministic hash', () => {
  const startDate = new Date('2022-12-25T12:00:00.000Z');
  const endDate = new Date('2022-12-25T12:05:00.000Z');
  const arenaMatch = new ArenaMatch(
    startDate,
    VideoCategory.TwoVTwo,
    1672,
    Flavour.Retail,
  );
  const player = makeCombatant('Player-1329-09C34603', 0, 253, 'Alexsmite');
  player.realm = 'Silvermoon';
  player.region = 'EU';
  const teammate = makeCombatant('Player-1084-08A89569', 0, 256);
  const opponent = makeCombatant('Player-1092-0A70E103', 1, 557);

  [player, teammate, opponent].forEach((c) => arenaMatch.addCombatant(c));
  arenaMatch.playerGUID = player.GUID;
  arenaMatch.endArena(endDate, 0);

  const metadata = arenaMatch.getMetadata();

  expect(metadata).toMatchObject({
    category: VideoCategory.TwoVTwo,
    zoneID: 1672,
    zoneName: "Blade's Edge",
    flavour: Flavour.Retail,
    duration: 303,
    result: true,
    deaths: [],
    overrun: 3,
    start: startDate.getTime(),
    appVersion: 'jest-version',
  });
  expect(metadata.player).toEqual(player.getRaw());
  expect(metadata.combatants).toEqual([
    player.getRaw(),
    teammate.getRaw(),
    opponent.getRaw(),
  ]);
  expect(metadata.uniqueHash).toMatch(/^[0-9a-f]{32}$/);
  expect(metadata.uniqueHash).toBe(arenaMatch.getMetadata().uniqueHash);
});
