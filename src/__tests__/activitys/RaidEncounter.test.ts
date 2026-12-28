jest.mock('electron', () => ({
  app: { getVersion: jest.fn(() => '9.8.7-test') },
}));

jest.mock('config/ConfigService', () => ({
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

import RaidEncounter from '../../activitys/RaidEncounter';
import CoiledAltar from '../../activitys/encounters/CoiledAltar';
import CrownOfTheCosmos from '../../activitys/encounters/CrownOfTheCosmos';
import { Phrase } from '../../localisation/phrases';
import Combatant from '../../main/Combatant';
import { Flavour, PlayerDeathType } from '../../main/types';
import LogLine from '../../parsing/LogLine';
import { VideoCategory } from '../../types/VideoCategory';

const START_ISO = '2022-12-25T12:00:00.000Z';
const END_ISO = '2022-12-25T12:10:00.000Z';
const START_MS = 1671969600000;
const PLAYER_GUID = 'Player-1329-09C34603';

const creatureGuid = (npcId: number) =>
  `Creature-0-4244-2913-38715-${npcId}-000073A7B0`;

const OTHER_NPC_GUID = creatureGuid(999999);
const SECOND_NPC_GUID = creatureGuid(888888);

const createEncounter = (
  encounterID = 2607,
  encounterName = 'Raszageth',
  difficultyID = 16,
  flavour = Flavour.Retail,
): RaidEncounter =>
  new RaidEncounter(
    new Date(START_ISO),
    encounterID,
    encounterName,
    difficultyID,
    flavour,
  );

const addPlayer = (encounter: RaidEncounter): Combatant => {
  const player = new Combatant(PLAYER_GUID, 0, 253);
  player.name = 'Alexsmite-Area52';
  encounter.addCombatant(player);
  encounter.playerGUID = player.GUID;
  return player;
};

const bossPercentOf = (encounter: RaidEncounter): number | undefined => {
  if (!encounter.playerGUID) {
    addPlayer(encounter);
  }

  encounter.end(new Date(END_ISO), true);
  return encounter.getMetadata().bossPercent;
};

const makeSpellDamage = (
  destGuid: string,
  currentHp: number,
  maxHp: number,
): LogLine => {
  const parts = new Array<string>(16).fill('0');
  parts[0] = 'SPELL_DAMAGE';
  parts[5] = destGuid;
  parts[14] = String(currentHp);
  parts[15] = String(maxHp);
  return new LogLine(`12/25/2022 12:00:00.000+0  ${parts.join(',')}`);
};

describe('RaidEncounter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('preserves baseline known raid kill behavior', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const encounter = createEncounter();
    encounter.end(new Date(END_ISO), true);

    expect(encounter.duration).toBe(603);
    expect(encounter.getFileName()).toBe(
      'Vault of the Incarnates, Raszageth [M] (Kill)',
    );
    expect(encounter.difficulty).toStrictEqual({
      difficultyID: 'mythic',
      difficulty: 'M',
      partyType: 'raid',
      phrase: Phrase.Mythic,
    });
    expect(encounter.resultInfo).toBe('Kill');
    expect(encounter.raid.name).toBe('Vault of the Incarnates');
    expect(encounter.zoneID).toBe(14030);
    expect(encounter.encounterName).toBe('Raszageth');
  });

  test('formats wipe filename with player prefix', () => {
    const encounter = createEncounter();
    addPlayer(encounter);
    encounter.end(new Date(END_ISO), false);

    expect(encounter.resultInfo).toBe('Wipe');
    expect(encounter.getFileName()).toBe(
      'Alexsmite-Area52 - Vault of the Incarnates, Raszageth [M] (Wipe)',
    );
  });

  test('handles unknown raid without zone or raid name', () => {
    const encounter = createEncounter(9999, 'Mystery Boss');
    addPlayer(encounter);
    encounter.end(new Date(END_ISO), true);

    expect(encounter.raid).toStrictEqual({
      zoneId: 0,
      name: 'Unknown Raid',
      shortName: 'Unknown Raid',
      encounters: {},
    });
    expect(encounter.zoneID).toBe(0);
    expect(encounter.getFileName()).toBe(
      'Alexsmite-Area52 - Mystery Boss [M] (Kill)',
    );
  });

  test('warns and returns zero zone id when encounter id is missing', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const encounter = createEncounter(0, 'No Encounter');

    expect(encounter.zoneID).toBe(0);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  test('throws on unknown difficulty id', () => {
    const encounter = createEncounter(2607, 'Raszageth', 999);

    expect(() => encounter.difficulty).toThrow(
      new Error('[RaidEncounters] Unknown difficulty ID: 999'),
    );
  });

  test('returns exact metadata with real combatants and deaths', () => {
    const encounter = createEncounter();
    const player = new Combatant(PLAYER_GUID, 0, 253);
    player.name = 'Alexsmite-Area52';
    player.realm = 'Area52';

    const ally = new Combatant('Player-1084-08A89569', 0, 256);
    ally.name = 'Thrall-Area52';

    encounter.addCombatant(player);
    encounter.addCombatant(ally);
    encounter.playerGUID = player.GUID;

    const death: PlayerDeathType = {
      name: 'Alexsmite-Area52',
      specId: 253,
      date: new Date('2022-12-25T12:05:00.000Z'),
      timestamp: 300,
      friendly: true,
    };

    encounter.addDeath(death);
    encounter.end(new Date(END_ISO), true);

    expect(encounter.getMetadata()).toStrictEqual({
      category: VideoCategory.Raids,
      zoneID: 14030,
      zoneName: 'Vault',
      flavour: Flavour.Retail,
      encounterID: 2607,
      encounterName: 'Raszageth',
      difficultyID: 16,
      difficulty: 'M',
      duration: 603,
      result: true,
      player: {
        _GUID: PLAYER_GUID,
        _teamID: 0,
        _specID: 253,
        _name: 'Alexsmite-Area52',
        _realm: 'Area52',
      },
      deaths: [death],
      overrun: 3,
      combatants: [
        {
          _GUID: PLAYER_GUID,
          _teamID: 0,
          _specID: 253,
          _name: 'Alexsmite-Area52',
          _realm: 'Area52',
        },
        {
          _GUID: 'Player-1084-08A89569',
          _teamID: 0,
          _specID: 256,
          _name: 'Thrall-Area52',
        },
      ],
      start: START_MS,
      uniqueHash: 'b2aa35e37c65c1e1876d892a508c22b1',
      bossPercent: 100,
      appVersion: '9.8.7-test',
    });
  });

  test('ignores retail damage below the 100 million boss HP threshold', () => {
    const encounter = createEncounter();
    encounter.onSpellDamage(
      makeSpellDamage(OTHER_NPC_GUID, 9_000_000, 99_999_999),
    );

    expect(bossPercentOf(encounter)).toBe(100);
  });

  test('accepts retail boss damage at the 100 million threshold and rounds', () => {
    const encounter = createEncounter();
    encounter.onSpellDamage(
      makeSpellDamage(OTHER_NPC_GUID, 66_666_667, 100_000_000),
    );

    expect(bossPercentOf(encounter)).toBe(67);
  });

  test('tracks the highest max HP unit and ignores lower max HP units', () => {
    const encounter = createEncounter();
    encounter.onSpellDamage(
      makeSpellDamage(OTHER_NPC_GUID, 150_000_000, 200_000_000),
    );
    encounter.onSpellDamage(
      makeSpellDamage(SECOND_NPC_GUID, 1_000_000, 199_999_999),
    );

    expect(bossPercentOf(encounter)).toBe(75);
  });

  test('updates progress when another unit ties the highest max HP', () => {
    const encounter = createEncounter();
    encounter.onSpellDamage(
      makeSpellDamage(OTHER_NPC_GUID, 150_000_000, 200_000_000),
    );
    encounter.onSpellDamage(
      makeSpellDamage(SECOND_NPC_GUID, 100_000_000, 200_000_000),
    );

    expect(bossPercentOf(encounter)).toBe(50);
  });

  test('accepts low max HP damage for non-retail flavours', () => {
    const encounter = createEncounter(2607, 'Raszageth', 16, Flavour.Classic);
    encounter.onSpellDamage(makeSpellDamage(OTHER_NPC_GUID, 2500, 5000));

    expect(bossPercentOf(encounter)).toBe(50);
  });

  test('tracks configured boss unit regardless of retail threshold', () => {
    const encounter = new CrownOfTheCosmos(
      new Date(START_ISO),
      'Alleria',
      16,
      Flavour.Retail,
    );
    encounter.onSpellDamage(makeSpellDamage(creatureGuid(244300), 500, 1000));
    encounter.onSpellDamage(makeSpellDamage(OTHER_NPC_GUID, 0, 200_000_000));

    expect(bossPercentOf(encounter)).toBe(50);
  });

  test('complex encounter progress rounds and never backtracks', () => {
    const encounter = new CoiledAltar(
      new Date(START_ISO),
      'Coiled Altar',
      16,
      Flavour.Retail,
    );
    encounter.onSpellDamage(makeSpellDamage(creatureGuid(257911), 50, 100));
    encounter.onSpellDamage(makeSpellDamage(creatureGuid(257911), 75, 100));

    expect(bossPercentOf(encounter)).toBe(83);
  });

  test('throws exact errors when required end date or player is missing', () => {
    const encounter = createEncounter();

    expect(() => encounter.duration).toThrow(
      new Error('Failed to get duration of in-progress activity'),
    );
    expect(() => encounter.player).toThrow(
      new Error('Failed to get player combatant, playerGUID not set'),
    );

    encounter.playerGUID = 'Player-missing';
    expect(() => encounter.player).toThrow(
      new Error('Player not found in combatants'),
    );
  });
});
