import { buildAnnotationsFromRecord } from 'main/deaths/deathAnnotations';
import {
  ALLY,
  BOSS,
  OWN,
  SPELL_BIG_HIT,
  START,
  castLine,
  diedLine,
  makeCard,
  makeRecord,
  makeTimeline,
  spellDamage,
  syntheticLines,
  timelineFromLines,
} from 'testFixtures/cueFixtures';

describe('deaths panel annotation bridge', () => {
  it('shares cue cards and maps complete timeline deaths to death facts', () => {
    const timeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(5, OWN, 'Norm', '0', 100),
      diedLine(6, ALLY, 'Ally', '0', 0),
    ]);
    const record = makeRecord(timeline, { logFile: 'WoWCombatLog-122226.txt' });
    const cards = [
      makeCard({ id: 'card-1', primary: 'First cue' }),
      makeCard({ id: 'card-2', primary: 'Second cue' }),
    ];

    const annotations = buildAnnotationsFromRecord(record, cards);
    expect(annotations.error).toBeUndefined();
    expect(annotations.encounterId).toBe(3421);
    expect(annotations.encounterName).toBe('Test Boss');
    expect(annotations.encounterStartMs).toBe(START);
    expect(annotations.logFile).toBe('WoWCombatLog-122226.txt');
    expect(annotations.cues).toBe(cards);
    expect(annotations.cues?.map((c) => c.id)).toEqual(['card-1', 'card-2']);
    expect(annotations.deaths).toHaveLength(2);

    const own = annotations.deaths.find((d) => d.guid === OWN)!;
    expect(own.isOwn).toBe(true);
    expect(own.name).toBe('Norm');
    expect(own.timestamp).toBe(5.1);
    expect(own.killingBlow?.abilityName).toBe('Big Hit');
    expect(own.killingBlow?.at).toBe(5);
    expect(own.defensives).toEqual([]);
    expect(Array.isArray(own.defensiveOptions)).toBe(true);
    expect(Array.isArray(own.debuffs)).toBe(true);
    expect(Array.isArray(own.nearbyDeaths)).toBe(true);
    expect(Array.isArray(own.castsLast15s)).toBe(true);

    const ally = annotations.deaths.find((d) => d.guid === ALLY)!;
    expect(ally.isOwn).toBe(false);
    expect(ally.killingBlow).toBeUndefined();
  });

  it('maps unavailable known own deaths to fallback death facts with an explicit error', () => {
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
    expect(annotations.deaths).toEqual([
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
  });

  it('uses a default unavailable error and passes through empty cue arrays', () => {
    const timeline = makeTimeline();
    const unavailable = makeRecord(timeline, {
      logStatus: 'unavailable',
      timeline,
      knownOwnDeaths: [],
    });
    const annotations = buildAnnotationsFromRecord(unavailable, []);
    expect(annotations.error).toBe('Combat log unavailable for this pull.');
    expect(annotations.deaths).toEqual([]);
    expect(annotations.cues).toEqual([]);

    const complete = buildAnnotationsFromRecord(
      makeRecord(timeline, { timeline, logStatus: 'complete' }),
      [],
    );
    expect(complete.error).toBeUndefined();
    expect(complete.deaths).toEqual([]);
    expect(complete.cues).toEqual([]);
  });

  it('keeps synthetic own deaths visible alongside cards', () => {
    const timeline = timelineFromLines(syntheticLines());
    const record = makeRecord(timeline);
    const cards = [makeCard()];
    const annotations = buildAnnotationsFromRecord(record, cards);
    expect(annotations.deaths).toHaveLength(1);
    expect(annotations.deaths[0].guid).toBe(OWN);
    expect(annotations.cues).toHaveLength(1);
  });
});
