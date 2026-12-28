import { buildAnnotationsFromRecord } from 'main/deaths/deathAnnotations';
import {
  ALLY,
  BOSS,
  OWN,
  SPELL_BIG_HIT,
  START,
  castLine,
  diedLine,
  identity,
  makeCard,
  makeRecord,
  makeTimeline,
  spellDamage,
  syntheticLines,
  timelineFromLines,
} from 'testFixtures/cueFixtures';

const MAGE_DEFENSIVE_OPTIONS = [
  { id: 45438, name: 'Ice Block', cooldownSec: 240, state: 'available' },
  { id: 342245, name: 'Alter Time', cooldownSec: 60, state: 'available' },
  { id: 55342, name: 'Mirror Image', cooldownSec: 120, state: 'available' },
  {
    id: 235450,
    name: 'Prismatic Barrier',
    cooldownSec: 30,
    state: 'available',
  },
];

describe('deaths panel annotation bridge', () => {
  it('shares cue cards and maps complete timeline deaths to death facts', () => {
    const timeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(5, OWN, 'Norm', '0', 100),
      diedLine(6, ALLY, 'Ally', '0', 0),
    ]);
    const record = makeRecord(timeline, {
      logFile: 'WoWCombatLog-122226.txt',
    });
    const cards = [
      makeCard({ id: 'card-1', primary: 'First cue' }),
      makeCard({ id: 'card-2', primary: 'Second cue' }),
    ];

    const annotations = buildAnnotationsFromRecord(record, cards);
    expect(annotations).toMatchObject({
      encounterId: 3421,
      encounterName: 'Test Boss',
      encounterStartMs: START,
      logFile: 'WoWCombatLog-122226.txt',
    });
    expect(annotations.error).toBeUndefined();
    expect(annotations.cues).toBe(cards);
    expect(annotations.cues?.map((c) => c.id)).toEqual(['card-1', 'card-2']);
    expect(annotations.deaths).toHaveLength(2);

    const own = annotations.deaths.find((d) => d.guid === OWN)!;
    expect(own).toMatchObject({
      name: 'Norm',
      guid: OWN,
      timestamp: 5.1,
      isOwn: true,
      hpBefore: 0,
      maxHp: 100,
      killingBlow: { abilityName: 'Big Hit', at: 5 },
      defensives: [],
      debuffs: [],
      nearbyDeaths: [{ name: 'Ally', delta: 0.9 }],
      castsLast15s: [],
    });
    expect(own.defensiveOptions).toEqual(MAGE_DEFENSIVE_OPTIONS);
    expect(own.lastDefensiveCast).toBeUndefined();
    expect(own.bossPercent).toBeUndefined();

    const ally = annotations.deaths.find((d) => d.guid === ALLY)!;
    expect(ally).toMatchObject({
      name: 'Ally',
      guid: ALLY,
      timestamp: 6,
      isOwn: false,
      defensives: [],
      debuffs: [],
      nearbyDeaths: [{ name: 'Norm', delta: -0.9 }],
      castsLast15s: [],
    });
    expect(ally.killingBlow).toBeUndefined();
    expect(ally.defensiveOptions).toEqual(MAGE_DEFENSIVE_OPTIONS);
  });

  it('maps unavailable known own deaths to fallback facts with timeline error and name fallbacks', () => {
    const timeline = makeTimeline({
      error: 'Pull window has no combat log lines.',
    });
    const record = makeRecord(timeline, {
      logStatus: 'unavailable',
      timeline,
      knownOwnDeaths: [
        { guid: OWN, timestamp: 12 },
        { guid: ALLY, name: 'Ally', timestamp: 20 },
      ],
    });
    const cards = [
      makeCard({ id: 'fallback-card', primary: 'Log unavailable' }),
    ];

    const annotations = buildAnnotationsFromRecord(record, cards);
    expect(annotations.error).toBe('Pull window has no combat log lines.');
    expect(annotations.cues).toBe(cards);
    expect(annotations.cues).toHaveLength(1);
    expect(annotations.deaths).toHaveLength(2);
    expect(annotations.deaths).toMatchObject([
      {
        name: 'Norm',
        guid: OWN,
        timestamp: 12,
        isOwn: true,
        defensives: [],
        defensiveOptions: [],
        debuffs: [],
        nearbyDeaths: [],
        castsLast15s: [],
      },
      {
        name: 'Ally',
        guid: ALLY,
        timestamp: 20,
        isOwn: true,
        defensives: [],
        defensiveOptions: [],
        debuffs: [],
        nearbyDeaths: [],
        castsLast15s: [],
      },
    ]);
    for (const death of annotations.deaths) {
      expect(death.killingBlow).toBeUndefined();
      expect(death.hpBefore).toBeUndefined();
      expect(death.maxHp).toBeUndefined();
      expect(death.lastDefensiveCast).toBeUndefined();
      expect(death.bossPercent).toBeUndefined();
      expect(death.selfResurrection).toBeUndefined();
    }
  });

  it('falls back to an empty fallback death name when death and identity names are absent', () => {
    const timeline = makeTimeline({
      identity: identity({ playerName: undefined }),
    });
    const record = makeRecord(timeline, {
      logStatus: 'unavailable',
      timeline,
      knownOwnDeaths: [{ guid: OWN, timestamp: 12 }],
    });
    const annotations = buildAnnotationsFromRecord(record, []);
    expect(annotations.deaths).toMatchObject([
      { name: '', guid: OWN, timestamp: 12, isOwn: true },
    ]);
  });

  it.each([
    { name: 'missing', error: undefined },
    { name: 'empty', error: '' },
  ])(
    'uses the default unavailable error when timeline.error is $name',
    ({ error }) => {
      const timeline = makeTimeline({ error });
      const record = makeRecord(timeline, {
        logStatus: 'unavailable',
        timeline,
        knownOwnDeaths: [],
      });
      const annotations = buildAnnotationsFromRecord(record, []);
      expect(annotations.error).toBe('Combat log unavailable for this pull.');
      expect(annotations.logFile).toBe('');
      expect(annotations.deaths).toEqual([]);
      expect(annotations.cues).toEqual([]);
    },
  );

  it('returns empty complete annotations without an error and defaults logFile to empty', () => {
    const timeline = makeTimeline();
    const record = makeRecord(timeline, { timeline, logStatus: 'complete' });
    const annotations = buildAnnotationsFromRecord(record, []);
    expect(annotations.error).toBeUndefined();
    expect(annotations.logFile).toBe('');
    expect(annotations.deaths).toEqual([]);
    expect(annotations.cues).toEqual([]);
  });

  it('keeps synthetic own deaths visible alongside cards without mutating the record or cards', () => {
    const timeline = timelineFromLines(syntheticLines());
    const record = makeRecord(timeline);
    const cards = [makeCard()];
    const recordBefore = JSON.stringify(record);
    const cardsBefore = JSON.stringify(cards);

    const annotations = buildAnnotationsFromRecord(record, cards);
    expect(annotations.cues).toBe(cards);
    expect(annotations.cues).toHaveLength(1);
    expect(annotations.cues?.[0]).toBe(cards[0]);
    expect(annotations.deaths).toHaveLength(1);
    const [own] = annotations.deaths;
    expect(own).toMatchObject({
      name: 'Norm',
      guid: OWN,
      timestamp: 5.7,
      isOwn: true,
      hpBefore: 40,
      maxHp: 100,
      killingBlow: {
        abilityId: SPELL_BIG_HIT,
        abilityName: 'Big Hit',
        amount: 60,
        overkill: 20,
        hpAfter: 0,
        maxHp: 100,
        sourceGuid: BOSS,
        sourceName: 'Boss',
        at: 5.6,
      },
      defensives: [],
      debuffs: [],
      nearbyDeaths: [],
      castsLast15s: [],
    });
    expect(own.defensiveOptions).toEqual(MAGE_DEFENSIVE_OPTIONS);
    expect(own.lastDefensiveCast).toBeUndefined();
    expect(JSON.stringify(record)).toBe(recordBefore);
    expect(JSON.stringify(cards)).toBe(cardsBefore);
  });

  it('includes an exactly 3s nearby death, excludes outside and same-guid duplicate deaths', () => {
    const timeline = timelineFromLines([
      diedLine(7, 'Player-1-00000002', 'Earlier', '0', 0),
      diedLine(10, OWN, 'Norm', '0', 0),
      diedLine(12, OWN, 'Norm Duplicate', '0', 0),
      diedLine(13, ALLY, 'Ally', '0', 0),
      diedLine(13, 'Player-1-00000003', 'Outside', '0', 1),
    ]);
    const annotations = buildAnnotationsFromRecord(makeRecord(timeline), []);
    expect(annotations.deaths).toHaveLength(5);
    const ownFacts = annotations.deaths.find((d) => d.name === 'Norm')!;
    expect(ownFacts.nearbyDeaths).toEqual([
      { name: 'Earlier', delta: -3 },
      { name: 'Ally', delta: 3 },
    ]);
  });
});
