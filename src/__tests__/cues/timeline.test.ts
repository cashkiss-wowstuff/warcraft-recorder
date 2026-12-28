import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  analyzeTimelineLogFile,
  computePullWindow,
  parseTimelineFromLines,
} from 'main/cues/timeline';
import {
  ALLY,
  BOSS,
  OWN,
  SPELL_BARRIER,
  SPELL_BIG_HIT,
  SPELL_HEALTHSTONE,
  START,
  absorbLine,
  auraLine,
  castLine,
  diedLine,
  healLine,
  identity,
  line,
  missLine,
  spellDamage,
  syntheticLines,
  timelineFromLines,
} from 'testFixtures/cueFixtures';

function rawLine(
  sec: number,
  entries: Record<number, string>,
  size = 36,
  ms = 0,
): string {
  const parts = new Array<string>(size).fill('');
  for (const [index, value] of Object.entries(entries)) {
    parts[Number(index)] = value;
  }
  return line(sec, parts.join(','), ms);
}

const DAMAGE_CASES: {
  name: string;
  fields: Record<number, string>;
  expected: Record<string, number | string>;
}[] = [
  {
    name: 'SWING_DAMAGE',
    fields: {
      0: 'SWING_DAMAGE',
      1: BOSS,
      2: 'Boss',
      5: OWN,
      6: 'Norm',
      11: '60',
      12: '100',
      28: '25',
      30: '5',
    },
    expected: {
      abilityId: 0,
      abilityName: 'Melee',
      amount: 25,
      overkill: 5,
      hpAfter: 60,
      maxHp: 100,
    },
  },
  {
    name: 'RANGE_DAMAGE',
    fields: {
      0: 'RANGE_DAMAGE',
      1: BOSS,
      2: 'Boss',
      5: OWN,
      6: 'Norm',
      9: '900010',
      10: 'Aimed Shot',
      14: '70',
      15: '100',
      31: '30',
      33: '7',
    },
    expected: {
      abilityId: 900010,
      abilityName: 'Aimed Shot',
      amount: 30,
      overkill: 7,
      hpAfter: 70,
      maxHp: 100,
    },
  },
];

describe('timeline extraction and grouping', () => {
  it('extracts own death only, collapses duplicate UNIT_DIED, and ignores unconscious deaths', () => {
    const other = 'Player-1-aaaaaaaa';
    const timeline = timelineFromLines([
      spellDamage(4.8, BOSS, 900000, 'Open Hit', 1, 99, 100),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(3, OWN, 'Norm', '1', 0),
      diedLine(5, OWN, 'Norm', '0', 500),
      diedLine(5, OWN, 'Norm', '0', 1500),
      diedLine(6, ALLY, 'Ally', '0', 100),
      diedLine(25, other, 'Other', '1', 0),
    ]);

    const ownDeaths = timeline.deaths.filter((d) => d.isOwn);
    expect(ownDeaths).toHaveLength(1);
    const death = ownDeaths[0];
    expect(death.ts).toBe(START + 5_500);
    expect(death.killingBlow?.abilityName).toBe('Big Hit');
    expect(death.killingBlow?.amount).toBe(100);
    expect(death.hpBefore).toBe(99);
    expect(death.maxHp).toBe(100);

    expect(timeline.deaths).toHaveLength(2);
    expect(timeline.deaths.some((d) => d.guid === ALLY && !d.isOwn)).toBe(true);
    expect(timeline.deaths.some((d) => d.guid === other)).toBe(false);
  });

  it('extracts auras, heals, absorbs, misses, casts, and damage with relative timestamps', () => {
    const timeline = timelineFromLines([
      auraLine(1, 'SPELL_AURA_APPLIED', BOSS, 777, 'Doom', OWN, 'DEBUFF'),
      healLine(2, OWN, OWN, SPELL_HEALTHSTONE, 'Healthstone', 40, 5, 55, 100),
      absorbLine(
        2.5,
        OWN,
        OWN,
        SPELL_BARRIER,
        'Prismatic Barrier',
        30,
        70,
        100,
      ),
      missLine(3, BOSS, OWN, SPELL_BIG_HIT, 'Big Hit', 'MISS'),
      castLine(3.5, OWN, 116, 'Frostbolt', 'SPELL_CAST_START'),
      castLine(4, OWN, 116, 'Frostbolt', 'SPELL_CAST_SUCCESS'),
      castLine(5, OWN, 5143, 'Arcane Missiles', 'SPELL_CHANNEL_START'),
      castLine(6, OWN, 2139, 'Counterspell', 'SPELL_INTERRUPT'),
      spellDamage(7, BOSS, SPELL_BIG_HIT, 'Big Hit', 20, 50, 100, 0, OWN, 250),
    ]);

    expect(timeline.auras).toHaveLength(1);
    expect(timeline.auras[0]).toMatchObject({
      at: 1,
      spellId: 777,
      abilityName: 'Doom',
      auraType: 'DEBUFF',
      applied: true,
      targetGuid: OWN,
      sourceGuid: BOSS,
    });
    expect(timeline.heals[0]).toMatchObject({
      at: 2,
      abilityId: SPELL_HEALTHSTONE,
      amount: 40,
      overheal: 5,
      hpAfter: 55,
      maxHp: 100,
      isOwn: true,
    });
    expect(timeline.absorbs[0]).toMatchObject({
      at: 2.5,
      abilityId: SPELL_BARRIER,
      amount: 30,
      hpAfter: 70,
      maxHp: 100,
      isOwn: true,
    });
    expect(timeline.misses[0]).toMatchObject({
      at: 3,
      abilityId: SPELL_BIG_HIT,
      missType: 'MISS',
      isOwn: true,
    });
    expect(timeline.casts.map((c) => c.kind)).toEqual([
      'start',
      'success',
      'channel',
      'interrupt',
    ]);
    expect(timeline.casts.every((c) => c.own)).toBe(true);
    expect(timeline.casts.map((c) => c.at)).toEqual([3.5, 4, 5, 6]);
    expect(timeline.damage[0]).toMatchObject({
      at: 7.25,
      amount: 20,
      hpBefore: 70,
      hpAfter: 50,
      isOwn: true,
    });
    expect(timeline.identity.start).toBe(START);
  });

  it.each(DAMAGE_CASES)(
    'parses $name damage fields with event-specific offsets',
    ({ fields, expected }) => {
      const timeline = timelineFromLines([rawLine(1.25, fields)]);
      expect(timeline.damage).toHaveLength(1);
      expect(timeline.damage[0]).toStrictEqual({
        ts: START + 1_250,
        at: 1.25,
        sourceGuid: BOSS,
        sourceName: 'Boss',
        targetGuid: OWN,
        targetName: 'Norm',
        hpBefore: undefined,
        isOwn: true,
        ...expected,
      });
    },
  );

  it('extracts base fields from a retail-shaped ENVIRONMENTAL_DAMAGE line', () => {
    const timeline = timelineFromLines([
      rawLine(1.25, {
        0: 'ENVIRONMENTAL_DAMAGE',
        1: BOSS,
        2: 'Boss',
        5: OWN,
        6: 'Norm',
        11: '40',
        12: '100',
        26: 'Falling',
        27: '18',
        28: '3',
      }),
    ]);
    expect(timeline.damage).toHaveLength(1);
    expect(timeline.damage[0]).toMatchObject({
      ts: START + 1_250,
      at: 1.25,
      sourceGuid: BOSS,
      sourceName: 'Boss',
      targetGuid: OWN,
      targetName: 'Norm',
      hpAfter: 40,
      maxHp: 100,
      isOwn: true,
    });
    expect(timeline.damage[0].hpBefore).toBeUndefined();
  });

  it('marks aura refresh and dose events as applied and removals as not applied', () => {
    const aura = (
      sec: number,
      event: string,
      extra: Record<number, string> = {},
    ) =>
      rawLine(
        sec,
        {
          0: event,
          1: BOSS,
          2: 'Boss',
          5: OWN,
          6: 'Norm',
          9: '777',
          10: 'Doom',
          12: 'DEBUFF',
          ...extra,
        },
        15,
      );
    const timeline = timelineFromLines([
      aura(1, 'SPELL_AURA_REFRESH'),
      aura(2, 'SPELL_AURA_APPLIED_DOSE', { 11: '0x8', 13: '3' }),
      aura(3, 'SPELL_AURA_REMOVED'),
      aura(4, 'SPELL_AURA_REMOVED_DOSE', { 11: '0x1', 13: '2' }),
    ]);
    expect(timeline.auras).toHaveLength(4);
    expect(timeline.auras.map(({ applied }) => applied)).toStrictEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(
      timeline.auras.map(
        ({
          ts,
          at,
          spellId,
          abilityName,
          auraType,
          sourceGuid,
          targetGuid,
        }) => [ts, at, spellId, abilityName, auraType, sourceGuid, targetGuid],
      ),
    ).toStrictEqual([
      [START + 1_000, 1, 777, 'Doom', 'DEBUFF', BOSS, OWN],
      [START + 2_000, 2, 777, 'Doom', 'DEBUFF', BOSS, OWN],
      [START + 3_000, 3, 777, 'Doom', 'DEBUFF', BOSS, OWN],
      [START + 4_000, 4, 777, 'Doom', 'DEBUFF', BOSS, OWN],
    ]);
  });

  it('records an own death without a killing blow when own damage is outside the lookback window', () => {
    const timeline = timelineFromLines([
      spellDamage(2, BOSS, SPELL_BIG_HIT, 'Big Hit', 50, 50, 100),
      diedLine(8, OWN, 'Norm', '0', 0),
    ]);
    expect(timeline.deaths).toHaveLength(1);
    expect(timeline.deaths[0]).toStrictEqual({
      ts: START + 8_000,
      at: 8,
      guid: OWN,
      name: 'Norm',
      isOwn: true,
      killingBlow: undefined,
      hpBefore: undefined,
      maxHp: 100,
    });
  });

  it('bounds pull windows around the second-precision start and keeps fractional event timing', () => {
    const window = computePullWindow(START, START + 60_000);
    expect(window).toEqual({
      windowStartMs: START - 10_000,
      windowEndMs: START + 63_000,
    });

    const id = identity();
    const timeline = parseTimelineFromLines({
      identity: id,
      window,
      ownGuid: OWN,
      ownName: 'Norm',
      specId: 62,
      lines: [
        spellDamage(-10.5, BOSS, 900001, 'Too Early', 1, 99, 100, 0, OWN, 0),
        spellDamage(-9.5, BOSS, 900002, 'Lead Hit', 1, 98, 100, 0, OWN, 0),
        spellDamage(5, BOSS, 900003, 'Mid Hit', 2, 96, 100, 0, OWN, 0),
        spellDamage(5, BOSS, 900004, 'Fractional Hit', 2, 94, 100, 0, OWN, 600),
        spellDamage(63, BOSS, 900005, 'Tail Boundary', 1, 93, 100, 0, OWN, 0),
        spellDamage(63, BOSS, 900006, 'Too Late', 1, 92, 100, 0, OWN, 1),
        spellDamage(100, BOSS, 900007, 'Next Pull', 1, 91, 100, 0, OWN, 0),
      ],
    });

    expect(timeline.damage.map((d) => d.abilityName)).toEqual([
      'Lead Hit',
      'Mid Hit',
      'Fractional Hit',
      'Tail Boundary',
    ]);
    expect(timeline.damage[0].at).toBe(-9.5);
    expect(timeline.damage[2].at).toBe(5.6);
    expect(timeline.identity.start).toBe(START);
  });

  it('reports an explicit error when the pull window has no lines or cannot be read', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wcr-timeline-'));
    try {
      const empty = path.join(dir, 'empty.txt');
      fs.writeFileSync(empty, '');
      const args = {
        identity: identity(),
        window: computePullWindow(START, START + 60_000),
        ownGuid: OWN,
        ownName: 'Norm',
        specId: 62,
      };
      const emptyTimeline = await analyzeTimelineLogFile({
        ...args,
        logFile: empty,
      });
      expect(emptyTimeline.error).toBe('Pull window has no combat log lines.');
      expect(emptyTimeline.damage).toEqual([]);
      expect(emptyTimeline.deaths).toEqual([]);

      const missingPath = path.join(dir, 'missing.txt');
      const missing = await analyzeTimelineLogFile({
        ...args,
        logFile: missingPath,
      });
      expect(missing.error).toContain('ENOENT');
      expect(missing.error).toContain(missingPath);
      expect(missing.occurrences).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('groups anchored bursts, long periodic ticks as background, and unanchored ticks by 1s', () => {
    const burst = timelineFromLines([
      castLine(4, BOSS, 900001, 'Bolt'),
      spellDamage(5, BOSS, 900001, 'Bolt', 30, 70, 100),
      spellDamage(5.5, BOSS, 900001, 'Bolt', 30, 40, 100),
      spellDamage(5.9, BOSS, 900001, 'Bolt', 30, 10, 100),
    ]).occurrences;
    expect(burst).toHaveLength(1);
    expect(burst[0].key).toBe(`burst:${BOSS}|900001:${START + 4_000}`);
    expect(burst[0].burst).toBe(true);
    expect(burst[0].background).toBe(false);
    expect(burst[0].startAt).toBe(5);
    expect(burst[0].endAt).toBe(5.9);
    expect(burst[0].ticks).toHaveLength(3);
    expect(burst[0].ticks.map((t) => [t.ts, t.at])).toStrictEqual([
      [START + 5_000, 5],
      [START + 5_500, 5.5],
      [START + 5_900, 5.9],
    ]);

    const periodic = timelineFromLines([
      castLine(20, BOSS, 900001, 'Bolt'),
      spellDamage(20.5, BOSS, 900001, 'Bolt', 10, 90, 100),
      spellDamage(26, BOSS, 900001, 'Bolt', 10, 80, 100),
      spellDamage(32, BOSS, 900001, 'Bolt', 10, 70, 100),
    ]).occurrences;
    expect(periodic).toHaveLength(1);
    expect(periodic[0].key).toBe(`background:${BOSS}|900001:${START + 20_000}`);
    expect(periodic[0].background).toBe(true);
    expect(periodic[0].burst).toBe(false);
    expect(periodic[0].startAt).toBe(20.5);
    expect(periodic[0].endAt).toBe(32);
    expect(periodic[0].ticks).toHaveLength(3);
    expect(periodic[0].ticks.map((t) => [t.ts, t.at])).toStrictEqual([
      [START + 20_500, 20.5],
      [START + 26_000, 26],
      [START + 32_000, 32],
    ]);

    const unanchored = timelineFromLines([
      spellDamage(10, BOSS, 900001, 'Bolt', 10, 90, 100),
      spellDamage(10.6, BOSS, 900001, 'Bolt', 10, 80, 100),
      spellDamage(12, BOSS, 900001, 'Bolt', 10, 70, 100),
    ]).occurrences;
    expect(unanchored).toHaveLength(2);
    expect(unanchored.map((o) => o.key)).toStrictEqual([
      `fallback:${BOSS}|900001:${START + 10_000}`,
      `fallback:${BOSS}|900001:${START + 12_000}`,
    ]);
    expect(unanchored.every((o) => o.burst && !o.background)).toBe(true);
    expect(unanchored.every((o) => o.key.startsWith('fallback:'))).toBe(true);
    expect(unanchored[0].ticks).toHaveLength(2);
    expect(unanchored[1].ticks).toHaveLength(1);
    expect(
      unanchored.map((o) => o.ticks.map((t) => [t.ts, t.at])),
    ).toStrictEqual([
      [
        [START + 10_000, 10],
        [START + 10_600, 10.6],
      ],
      [[START + 12_000, 12]],
    ]);
    expect(
      unanchored.map((o) => [o.startAt, o.endAt, o.burst, o.background]),
    ).toStrictEqual([
      [10, 10.6, true, false],
      [12, 12, true, false],
    ]);
  });

  it('keeps the 1s fallback clustering boundary inclusive and splits just after it', () => {
    const occurrences = timelineFromLines([
      spellDamage(10, BOSS, 900001, 'Bolt', 10, 90, 100, 0, OWN, 0),
      spellDamage(11, BOSS, 900001, 'Bolt', 10, 80, 100, 0, OWN, 0),
      spellDamage(11, BOSS, 900001, 'Bolt', 10, 70, 100, 0, OWN, 1),
    ]).occurrences;
    expect(occurrences).toHaveLength(2);
    expect(occurrences.map((o) => o.key)).toStrictEqual([
      `fallback:${BOSS}|900001:${START + 10_000}`,
      `fallback:${BOSS}|900001:${START + 11_001}`,
    ]);
    expect(
      occurrences.map((o) => [
        o.startAt,
        o.endAt,
        o.burst,
        o.background,
        o.ticks.map((t) => [t.ts, t.at]),
      ]),
    ).toStrictEqual([
      [
        10,
        11,
        true,
        false,
        [
          [START + 10_000, 10],
          [START + 11_000, 11],
        ],
      ],
      [11, 11, true, false, [[START + 11_001, 11]]],
    ]);
  });

  it('keeps unrelated own damage in HP context but out of the boss occurrence ticks', () => {
    const timeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(4.5, BOSS, 900002, 'Raid Pulse', 15, 85, 100),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 25, 100),
      spellDamage(5.5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 35),
    ]);
    const bigHit = timeline.occurrences.find(
      (o) => o.spellId === SPELL_BIG_HIT,
    );
    expect(bigHit).toBeDefined();
    expect(bigHit!.ticks).toHaveLength(2);
    expect(bigHit!.ticks[0].hpBefore).toBe(85);
    expect(bigHit!.ticks[0].hpAfter).toBe(25);
    expect(timeline.damage).toHaveLength(3);
    expect(timeline.damage.map((d) => d.abilityName)).toEqual([
      'Raid Pulse',
      'Big Hit',
      'Big Hit',
    ]);
  });

  it('reads equipped trinket item IDs from the last 19 COMBATANT_INFO gear tuples', () => {
    const gear = (base: number) =>
      Array.from({ length: 19 }, (_, i) => `(${base + i},0,0)`).join('');
    const combatantInfo = (guid: string, items: string) =>
      `12/22/2026 20:00:00.000+0  COMBATANT_INFO,${guid},1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,${items},`;
    const lines = [
      combatantInfo(ALLY, gear(2000)),
      combatantInfo(OWN, `(999,0,0)${gear(1000)}`),
      combatantInfo(OWN, gear(3000)),
      ...syntheticLines(),
    ];
    const timeline = parseTimelineFromLines({
      identity: identity(),
      window: computePullWindow(START, START + 40_000),
      ownGuid: OWN,
      lines,
    });
    expect(timeline.equippedItemIds).toEqual([1012, 1013]);
  });
});
