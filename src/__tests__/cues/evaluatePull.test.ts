import { evaluatePull, unavailableFallbackCards } from 'main/cues/evaluatePull';
import { buildSurvivalKit } from 'main/cues/survivalKit';
import { timelineFromLines } from 'testFixtures/cueFixtures';
import {
  ALLY,
  BOSS,
  OWN,
  SPELL_BARRIER,
  SPELL_BIG_HIT,
  SPELL_ICE_BLOCK,
  SPELL_OTHER_HIT,
  START,
  auraLine,
  castLine,
  diedLine,
  healLine,
  identity,
  makeRecord,
  spellDamage,
} from 'testFixtures/cueFixtures';
import type {
  CueCard,
  CueDefensiveState,
  PullIdentity,
  PullRecord,
  Timeline,
} from 'main/cues/types';

const EARLIER_START = START - 5 * 60_000;
const OTHER_BOSS = 'Creature-1-88888888';

function stateFor(card: CueCard, abilityName: string): CueDefensiveState {
  const state = card.recap?.defensiveStates.find(
    (entry) => entry.abilityName === abilityName,
  );
  if (!state) {
    throw new Error(`missing defensive state for ${abilityName}`);
  }
  return state;
}

function currentTimeline(
  lines: string[],
  idOverrides: Partial<PullIdentity> = {},
): Timeline {
  const id = identity({ start: START, ...idOverrides });
  return timelineFromLines(lines, {
    id,
    specId: id.specId,
    startMs: START - 10_000,
    endMs: START + 60_000,
  });
}

function currentLines(
  options: { castAt?: number; castMs?: number } = {},
): string[] {
  const castAt = options.castAt ?? 8;
  return [
    castLine(
      castAt,
      OWN,
      SPELL_ICE_BLOCK,
      'Ice Block',
      'SPELL_CAST_SUCCESS',
      options.castMs,
    ),
    spellDamage(10, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 60, 100),
    castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
    spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
    diedLine(17.2, OWN, 'Norm', '0', 50),
  ];
}

function earlierLines(
  overrides: {
    blockRemovedAt?: number;
    meleeHpAfter?: number;
    bigHitAmount?: number;
    bigHitHpAfter?: number;
    base?: number;
  } = {},
): string[] {
  const base = overrides.base ?? EARLIER_START;
  const meleeHpAfter = overrides.meleeHpAfter ?? 80;
  const lines = [
    castLine(
      5,
      OWN,
      SPELL_ICE_BLOCK,
      'Ice Block',
      'SPELL_CAST_SUCCESS',
      0,
      base,
    ),
    auraLine(
      5,
      'SPELL_AURA_APPLIED',
      OWN,
      SPELL_ICE_BLOCK,
      'Ice Block',
      OWN,
      'BUFF',
      0,
      'Norm',
      base,
    ),
  ];
  if (overrides.blockRemovedAt !== undefined) {
    lines.push(
      auraLine(
        overrides.blockRemovedAt,
        'SPELL_AURA_REMOVED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
        0,
        'Norm',
        base,
      ),
    );
  }
  lines.push(
    spellDamage(
      7,
      BOSS,
      SPELL_OTHER_HIT,
      'Melee',
      100 - meleeHpAfter,
      meleeHpAfter,
      100,
      0,
      OWN,
      0,
      base,
    ),
    castLine(
      9.8,
      BOSS,
      SPELL_BIG_HIT,
      'Big Hit',
      'SPELL_CAST_SUCCESS',
      0,
      base,
    ),
    spellDamage(
      10.1,
      BOSS,
      SPELL_BIG_HIT,
      'Big Hit',
      overrides.bigHitAmount ?? 60,
      overrides.bigHitHpAfter ?? 20,
      100,
      0,
      OWN,
      0,
      base,
    ),
  );
  return lines;
}

function makeEarlierRecord(
  lines: string[] = earlierLines(),
  identityOverrides: Partial<PullIdentity> = {},
  recordOverrides: Partial<PullRecord> = {},
): PullRecord {
  const id = identity({ start: EARLIER_START, ...identityOverrides });
  const timeline = timelineFromLines(lines, {
    id,
    specId: id.specId,
    startMs: id.start - 10_000,
    endMs: id.start + 60_000,
  });
  return makeRecord(timeline, { identity: id, ...recordOverrides });
}

function evaluateCurrent(
  lines: string[] = currentLines(),
  options: {
    race?: string;
    previousPulls?: PullRecord[];
    idOverrides?: Partial<PullIdentity>;
  } = {},
): { timeline: Timeline; cards: CueCard[] } {
  const timeline = currentTimeline(lines, options.idOverrides);
  const kit = buildSurvivalKit({
    timeline,
    race: options.race === undefined ? 'Dwarf' : options.race,
  });
  return {
    timeline,
    cards: evaluatePull({
      timeline,
      kit,
      previousPulls: options.previousPulls ?? [],
    }),
  };
}

function recapLines(): string[] {
  return [
    castLine(8, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
    castLine(13.5, OWN, SPELL_BARRIER, 'Prismatic Barrier'),
    auraLine(
      13.5,
      'SPELL_AURA_APPLIED',
      OWN,
      SPELL_BARRIER,
      'Prismatic Barrier',
      OWN,
      'BUFF',
    ),
    castLine(12.8, BOSS, SPELL_BIG_HIT, 'Big Hit'),
    spellDamage(13, BOSS, SPELL_BIG_HIT, 'Big Hit', 30, 70, 100),
    healLine(15.5, ALLY, OWN, 8001, 'Flash Heal', 20, 0, 90, 100),
    spellDamage(16, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 50, 100),
    castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
    spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 10),
    diedLine(17.2, OWN, 'Norm', '0', 50),
  ];
}

describe('evaluatePull death recap', () => {
  it('reports the lethal summary on a first-pull recap without causal claims', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    const card = cards[0];
    const recap = card.recap!;
    expect(card.finding).toBe('recap');
    expect(card.findingLabel).toBe('Death recap');
    expect(recap.nextAction).toBeUndefined();
    expect(card.primary).toBe('Big Hit -60');
    expect(card.primary).not.toMatch(/killed you|Next pull|HP /i);
    expect(recap.lethal).toMatchObject({
      abilityId: SPELL_BIG_HIT,
      abilityName: 'Big Hit',
      sourceName: 'Boss',
      amount: 60,
      overkill: 10,
      hpBeforePct: 50,
      hpAfterPct: 0,
      observed: true,
    });
  });

  it('lists chronological lead-up observations once and excludes the lethal tick', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    const recap = cards[0].recap!;
    expect(recap.leadUp.map((item) => item.at)).toEqual([8, 13.5, 15.5, 16]);
    expect(recap.leadUp.map((item) => item.kind)).toEqual([
      'defensive-cast',
      'defensive-cast',
      'heal',
      'damage',
    ]);
    expect(recap.leadUp.map((item) => item.text)).toEqual([
      'Pressed Ice Block.',
      'Pressed Prismatic Barrier.',
      'Flash Heal healed 20 (HP 90%).',
      'Shadow Bolt hit for 40 (HP 90% → 50%).',
    ]);
    // The applied aura that belongs to the cast is one observed action.
    expect(
      recap.leadUp.filter(
        (item) =>
          item.kind === 'defensive-aura' && item.abilityId === SPELL_BARRIER,
      ),
    ).toHaveLength(0);
  });

  it('summarizes incoming damage in the six seconds before death', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    const incoming = cards[0].recap!.incoming;
    expect(incoming.hitCount).toBe(3);
    expect(incoming.totalAmount).toBe(130);
    expect(incoming.abilities).toEqual(['Big Hit', 'Shadow Bolt']);
    expect(incoming.text).toBe(
      'Incoming in the 6s before death: 3 hits, 130 damage — Big Hit ×2, Shadow Bolt.',
    );
  });

  it('builds compact damage and defensive timeline lanes for the final ten seconds', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    const timeline = cards[0].recap!.timeline;
    expect(timeline.windowSec).toBe(10);
    expect(timeline.startAt).toBe(7.2);
    expect(timeline.endAt).toBe(17.2);
    expect(
      timeline.damage.map((hit) => [hit.at, hit.abilityName, hit.amount]),
    ).toEqual([
      [13, 'Big Hit', 30],
      [16, 'Shadow Bolt', 40],
      [17.2, 'Big Hit', 60],
    ]);
    expect('healing' in timeline).toBe(false);
    expect(
      timeline.defensives.map((entry) => ({
        name: entry.abilityName,
        pressedAt: entry.pressedAt,
        active: [entry.activeFrom, entry.activeTo, entry.activeCertainty],
      })),
    ).toEqual([
      {
        name: 'Ice Block',
        pressedAt: 8,
        active: [8, 16, 'estimated'],
      },
      {
        name: 'Prismatic Barrier',
        pressedAt: 13.5,
        active: [13.5, 17.2, 'observed'],
      },
    ]);
  });

  it('distinguishes observed, estimated, and unknown defensive states', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    const card = cards[0];
    const iceBlock = stateFor(card, 'Ice Block');
    expect(iceBlock).toMatchObject({
      state: 'cooldown',
      certainty: 'estimated',
      basis: 'observed-casts',
      remainingSec: 231,
    });
    expect(iceBlock.text).toContain('estimated cooldown (~231s left)');

    const barrier = stateFor(card, 'Prismatic Barrier');
    expect(barrier).toMatchObject({
      state: 'active',
      certainty: 'observed',
      basis: 'aura',
    });
    expect(barrier.text).toBe('Prismatic Barrier: observed active (aura).');

    for (const name of [
      'Alter Time',
      'Mirror Image',
      'Stoneform',
      'Healthstone',
    ]) {
      const state = stateFor(card, name);
      expect(state.state).toBe('unknown');
      expect(state.certainty).toBe('unknown');
      expect(state.basis).toBe('none');
      expect(state.text).toContain('no cast or aura logged in the window');
    }
  });

  it('reports no notes for a complete survival kit', () => {
    const { cards } = evaluateCurrent(recapLines());
    expect(cards).toHaveLength(1);
    expect(cards[0].recap!.notes).toEqual([]);
  });

  it('summarizes stacked damage from multiple sources without inventing causality', () => {
    const lines = [
      castLine(9.8, BOSS, 900003, 'Crushing Blow'),
      spellDamage(10, BOSS, 900003, 'Crushing Blow', 40, 60, 100),
      spellDamage(
        10,
        OTHER_BOSS,
        900004,
        'Raid Pulse',
        15,
        45,
        100,
        0,
        OWN,
        100,
      ),
      spellDamage(10.5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 15),
      diedLine(10.5, OWN, 'Norm', '0', 60),
    ];
    const { cards } = evaluateCurrent(lines);
    expect(cards).toHaveLength(1);
    const card = cards[0];
    const recap = card.recap!;
    expect(card.finding).toBe('recap');
    expect(recap.nextAction).toBeUndefined();
    expect(recap.incoming.hitCount).toBe(3);
    expect(recap.incoming.totalAmount).toBe(115);
    expect(recap.incoming.abilities).toEqual([
      'Big Hit',
      'Crushing Blow',
      'Raid Pulse',
    ]);
    expect(recap.incoming.text).toBe(
      'Incoming in the 6s before death: 3 hits, 115 damage — Big Hit, Crushing Blow, Raid Pulse.',
    );
    expect(recap.leadUp.map((item) => item.text)).toEqual([
      'Crushing Blow hit for 40 (HP 60%).',
      'Raid Pulse hit for 15 (HP 60% → 45%).',
    ]);
    // The card reports observations only; it never claims survival or cause.
    const text = JSON.stringify(card);
    expect(text).not.toMatch(
      /would have|survived|prevented|guaranteed|caused by|led to/i,
    );
  });

  it('collects active and recently expired debuffs for the card', () => {
    const lines = [
      auraLine(3, 'SPELL_AURA_APPLIED', BOSS, 900010, 'Venom', OWN, 'DEBUFF'),
      auraLine(12, 'SPELL_AURA_APPLIED', BOSS, 900011, 'Bleed', OWN, 'DEBUFF'),
      auraLine(16, 'SPELL_AURA_REMOVED', BOSS, 900011, 'Bleed', OWN, 'DEBUFF'),
      castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
      diedLine(17.2, OWN, 'Norm', '0', 50),
    ];
    const { cards } = evaluateCurrent(lines);
    expect(cards[0].recap!.debuffs).toEqual([
      {
        abilityId: 900010,
        abilityName: 'Venom',
        sourceName: 'Boss',
        selfApplied: false,
        appliedAt: 3,
        removedAt: undefined,
      },
      {
        abilityId: 900011,
        abilityName: 'Bleed',
        sourceName: 'Boss',
        selfApplied: false,
        appliedAt: 12,
        removedAt: 16,
      },
    ]);
  });

  it('treats an estimated active cast as estimated when no ending aura was logged', () => {
    const lines = [
      castLine(16, OWN, SPELL_BARRIER, 'Prismatic Barrier'),
      spellDamage(10, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 60, 100),
      spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
      diedLine(17.2, OWN, 'Norm', '0', 50),
    ];
    const { cards } = evaluateCurrent(lines);
    const state = stateFor(cards[0], 'Prismatic Barrier');
    expect(state).toMatchObject({
      state: 'active',
      certainty: 'estimated',
      basis: 'cast',
    });
    expect(state.text).toBe(
      'Prismatic Barrier: estimated active (logged cast 1.2s ago; no ending aura event).',
    );
  });

  it('never treats full starting charges or missing log history as known readiness', () => {
    const timeline = timelineFromLines(
      [
        spellDamage(4, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
        spellDamage(4.6, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 20),
        diedLine(4.6, OWN, 'Norm', '0', 50),
      ],
      { id: identity({ specId: 63 }), specId: 63 },
    );
    const kit = buildSurvivalKit({ timeline, race: 'Human' });
    expect(kit.complete).toBe(true);
    expect(
      kit.abilities.find((ability) => ability.id === 235313),
    ).toMatchObject({ name: 'Blazing Barrier', charges: 2 });

    const [card] = evaluatePull({ timeline, kit });
    const blazingBarrier = stateFor(card, 'Blazing Barrier');
    expect(blazingBarrier.state).toBe('unknown');
    expect(blazingBarrier.certainty).toBe('unknown');
    expect(blazingBarrier.basis).toBe('none');
    for (const state of card.recap!.defensiveStates) {
      expect(['ready', 'active', 'cooldown']).not.toContain(state.state);
    }
  });

  it('keeps an aura-ended-without-cast defensive unknown and notes an incomplete kit', () => {
    const lines = [
      auraLine(
        1,
        'SPELL_AURA_APPLIED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
      ),
      auraLine(
        3,
        'SPELL_AURA_REMOVED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
      ),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100),
      diedLine(5, OWN, 'Norm', '0', 50),
    ];
    const timeline = currentTimeline(lines);
    // No race profile supplied: the kit is incomplete, but the recap still works.
    const kit = buildSurvivalKit({ timeline });
    expect(kit.complete).toBe(false);
    const [card] = evaluatePull({ timeline, kit });
    expect(card.finding).toBe('recap');
    const iceBlock = stateFor(card, 'Ice Block');
    expect(iceBlock).toMatchObject({
      state: 'unknown',
      certainty: 'unknown',
      basis: 'none',
    });
    expect(iceBlock.text).toContain(
      'aura ended, but its cast is not in the log window',
    );
    expect(card.recap!.notes).toContain(
      'Defensive list incomplete: character race is not set.',
    );
    expect(
      card.recap!.defensiveStates.some((s) => s.abilityName === 'Stoneform'),
    ).toBe(false);
  });

  it('returns no cards when the pull has no own death', () => {
    const timeline = timelineFromLines([], {
      id: identity(),
      specId: 62,
    });
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    expect(evaluatePull({ timeline, kit })).toEqual([]);
  });
});

describe('evaluatePull optional timing cue', () => {
  it('suggests delaying a cast-duration defensive that expired before the lethal hit', () => {
    const earlier = makeEarlierRecord();
    const { cards, timeline } = evaluateCurrent(currentLines(), {
      previousPulls: [earlier],
    });
    expect(cards).toHaveLength(1);
    const card = cards[0];
    const action = card.recap!.nextAction!;
    expect(card.finding).toBe('timingCue');
    expect(card.findingLabel).toBe('Timing cue');
    expect(card.recap!.lethal.abilityName).toBe('Big Hit');
    expect(action).toMatchObject({
      kind: 'delayDefensive',
      abilityId: SPELL_ICE_BLOCK,
      abilityName: 'Ice Block',
      shiftSec: 2,
      shortText: 'Ice Block +2s',
    });
    expect(action.text).toBe(
      'You lived through this 1 pull ago. What changed? Delay Ice Block by 2s, or ask for an external to cover Big Hit.',
    );
    expect(action.evidence).toEqual({
      abilityId: SPELL_ICE_BLOCK,
      abilityName: 'Ice Block',
      castAt: 8,
      coverageEndAt: 16,
      gapSec: 1.2,
      coverageBasis: 'cast-duration',
      earlierPullKey: earlier.pullKey,
      earlierPullNumber: 1,
      earlierPullsAgo: 1,
      earlierPullStart: EARLIER_START,
      occurrenceStartAt: 10.1,
      occurrenceEndAt: 10.1,
      occurrenceDamage: 60,
      occurrenceHpBeforePct: 80,
      samePhase: true,
      sameSpec: true,
      earlierCoverageBeforeHitSec: 5.1,
      earlierCoverageAfterHitSec: 0,
      earlierCoverageCertainty: 'observed',
    });
    expect(card.primary).toBe('Big Hit -60');
    expect(JSON.stringify({ primary: card.primary, action })).not.toMatch(
      /would have|survived|prevented|guaranteed/i,
    );
    // The recap remains alongside the action, not replaced by it.
    const iceBlock = stateFor(card, 'Ice Block');
    expect(iceBlock.state).toBe('cooldown');
    expect(stateFor(card, 'Stoneform').state).toBe('unknown');
    // The current pull is not compared with itself.
    expect(
      evaluatePull({
        timeline,
        kit: buildSurvivalKit({ timeline, race: 'Dwarf' }),
        previousPulls: [makeRecord(timeline)],
      })[0].recap!.nextAction,
    ).toBeUndefined();
  });

  it('uses an observed aura removal as the coverage end when one was logged', () => {
    const currentWithRemoval = [
      castLine(8, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
      auraLine(
        8,
        'SPELL_AURA_APPLIED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
      ),
      auraLine(
        16.2,
        'SPELL_AURA_REMOVED',
        OWN,
        SPELL_ICE_BLOCK,
        'Ice Block',
        OWN,
        'BUFF',
      ),
      spellDamage(10, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 60, 100),
      castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
      diedLine(17.2, OWN, 'Norm', '0', 50),
    ];
    const [card] = evaluateCurrent(currentWithRemoval, {
      previousPulls: [makeEarlierRecord()],
    }).cards;
    const action = card.recap!.nextAction!;
    expect(action.evidence.coverageBasis).toBe('aura-removed');
    expect(action.evidence.coverageEndAt).toBe(16.2);
    expect(action.shiftSec).toBe(2);
    expect(action.text).toBe(
      'You lived through this 1 pull ago. What changed? Delay Ice Block by 2s, or ask for an external to cover Big Hit.',
    );
  });

  const mismatchCases: Array<{
    name: string;
    previousPulls: () => PullRecord[];
    current?: string[];
  }> = [
    {
      name: 'earlier pull with no observed cover at the earlier hit',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ blockRemovedAt: 6 })),
      ],
    },
    {
      name: 'different difficulty',
      previousPulls: () => [makeEarlierRecord(undefined, { difficultyId: 17 })],
    },
    {
      name: 'different encounter',
      previousPulls: () => [
        makeEarlierRecord(undefined, { encounterId: 9999 }),
      ],
    },
    {
      name: 'different spec',
      previousPulls: () => [makeEarlierRecord(undefined, { specId: 63 })],
    },
    {
      name: 'unavailable earlier log',
      previousPulls: () => [
        makeEarlierRecord(undefined, {}, { logStatus: 'unavailable' }),
      ],
    },
    {
      name: 'earlier log capture error',
      previousPulls: () => {
        const record = makeEarlierRecord();
        return [
          {
            ...record,
            timeline: { ...record.timeline, error: 'log parse failed' },
          },
        ];
      },
    },
    {
      name: 'earlier damage is not comparable',
      previousPulls: () => [
        makeEarlierRecord(
          earlierLines().map((line) =>
            line.includes('Big Hit') && line.includes('SPELL_DAMAGE')
              ? spellDamage(
                  10.1,
                  BOSS,
                  SPELL_BIG_HIT,
                  'Big Hit',
                  10,
                  70,
                  100,
                  0,
                  OWN,
                  0,
                  EARLIER_START,
                )
              : line,
          ),
        ),
      ],
    },
    {
      name: 'earlier HP context is not comparable',
      previousPulls: () => [
        makeEarlierRecord(
          earlierLines().map((line) =>
            line.includes('Melee')
              ? spellDamage(
                  7,
                  BOSS,
                  SPELL_OTHER_HIT,
                  'Melee',
                  5,
                  95,
                  100,
                  0,
                  OWN,
                  0,
                  EARLIER_START,
                )
              : line,
          ),
        ),
      ],
    },
    {
      name: 'future pull is not earlier evidence',
      previousPulls: () => [
        makeEarlierRecord(undefined, { start: START + 60_000 }),
      ],
    },
    {
      name: 'current defensive still covered the lethal hit by cast duration',
      previousPulls: () => [makeEarlierRecord()],
      current: [
        castLine(10, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
        spellDamage(10, BOSS, SPELL_OTHER_HIT, 'Shadow Bolt', 40, 60, 100),
        castLine(17, BOSS, SPELL_BIG_HIT, 'Big Hit'),
        spellDamage(17.2, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
        diedLine(17.2, OWN, 'Norm', '0', 50),
      ],
    },
    {
      name: 'current defensive expired too long before the lethal hit',
      previousPulls: () => [makeEarlierRecord()],
      current: currentLines({ castAt: 2 }),
    },
    {
      name: 'different player GUID',
      previousPulls: () => {
        const record = makeEarlierRecord();
        return [
          {
            ...record,
            identity: { ...record.identity, playerGuid: 'Player-2-00000000' },
          },
        ];
      },
    },
    {
      name: 'cast-duration expiry 0.499s before the lethal hit',
      previousPulls: () => [makeEarlierRecord()],
      current: currentLines({ castMs: 701 }),
    },
    {
      name: 'cast-duration expiry 6.001s before the lethal hit',
      previousPulls: () => [makeEarlierRecord()],
      current: currentLines({ castAt: 3, castMs: 199 }),
    },
    {
      name: 'current lethal damage just below half the earlier occurrence',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ bigHitAmount: 121 })),
      ],
    },
    {
      name: 'earlier occurrence damage just below half the current lethal hit',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ bigHitAmount: 29 })),
      ],
    },
    {
      name: 'earlier HP context differs by 26 points',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ meleeHpAfter: 86 })),
      ],
    },
  ];

  it.each(mismatchCases)(
    'does not attach a cue for ambiguous or mismatched evidence: $name',
    ({ previousPulls, current }) => {
      const [card] = evaluateCurrent(current ?? currentLines(), {
        previousPulls: previousPulls(),
      }).cards;
      expect(card.recap!.nextAction).toBeUndefined();
      expect(card.finding).toBe('recap');
      expect(card.primary).not.toContain('Next pull');
    },
  );

  const acceptedBoundaryCases: Array<{
    name: string;
    previousPulls: () => PullRecord[];
    current?: string[];
    evidence: Record<string, unknown>;
    shiftSec: number;
  }> = [
    {
      name: 'expiry gap 0.5s',
      previousPulls: () => [makeEarlierRecord()],
      current: currentLines({ castMs: 700 }),
      evidence: {
        coverageBasis: 'cast-duration',
        coverageEndAt: 16.7,
        gapSec: 0.5,
      },
      shiftSec: 1,
    },
    {
      name: 'expiry gap 6.0s',
      previousPulls: () => [makeEarlierRecord()],
      current: currentLines({ castAt: 3, castMs: 200 }),
      evidence: {
        coverageBasis: 'cast-duration',
        coverageEndAt: 11.2,
        gapSec: 6,
      },
      shiftSec: 7,
    },
    {
      name: 'damage ratio 0.5',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ bigHitAmount: 120 })),
      ],
      evidence: { occurrenceDamage: 120 },
      shiftSec: 2,
    },
    {
      name: 'damage ratio 2.0',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ bigHitAmount: 30 })),
      ],
      evidence: { occurrenceDamage: 30 },
      shiftSec: 2,
    },
    {
      name: 'HP difference 25 points',
      previousPulls: () => [
        makeEarlierRecord(earlierLines({ meleeHpAfter: 85 })),
      ],
      evidence: { occurrenceHpBeforePct: 85 },
      shiftSec: 2,
    },
  ];

  it.each(acceptedBoundaryCases)(
    'accepts inclusive timing and comparability boundary: $name',
    ({ previousPulls, current, evidence, shiftSec }) => {
      const [card] = evaluateCurrent(current ?? currentLines(), {
        previousPulls: previousPulls(),
      }).cards;
      const action = card.recap!.nextAction!;
      expect(card.finding).toBe('timingCue');
      expect(action.kind).toBe('delayDefensive');
      expect(action.evidence).toMatchObject(evidence);
      expect(action.shiftSec).toBe(shiftSec);
    },
  );

  it('selects the newest eligible previous pull and leaves the input array unmodified', () => {
    const olderStart = EARLIER_START - 60_000;
    const older = makeEarlierRecord(earlierLines({ base: olderStart }), {
      start: olderStart,
    });
    const newer = makeEarlierRecord();
    const previousPulls = [older, newer];
    const [card] = evaluateCurrent(currentLines(), { previousPulls }).cards;
    const action = card.recap!.nextAction!;
    expect(action.evidence).toMatchObject({
      earlierPullKey: newer.pullKey,
      earlierPullNumber: 2,
      earlierPullsAgo: 1,
      earlierPullStart: EARLIER_START,
    });
    expect(previousPulls).toHaveLength(2);
    expect(previousPulls[0]).toBe(older);
    expect(previousPulls[1]).toBe(newer);
  });

  it('skips the timing cue when the current spec is unknown', () => {
    const { cards } = evaluateCurrent(currentLines(), {
      race: 'Dwarf',
      idOverrides: { specId: undefined },
      previousPulls: [makeEarlierRecord()],
    });
    expect(cards).toHaveLength(1);
    expect(cards[0].recap!.nextAction).toBeUndefined();
    expect(cards[0].finding).toBe('recap');
    expect(cards[0].recap!.notes.join(' ')).toContain('spec is unknown');
  });

  it('ignores any legacy plan-like input and reports the same cue without it', () => {
    const timeline = currentTimeline(currentLines());
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    const previousPulls = [makeEarlierRecord()];
    const plain = evaluatePull({ timeline, kit, previousPulls });
    const withLegacyPlan = evaluatePull({
      timeline,
      kit,
      previousPulls,
      plan: {
        nsrtText: 'NSRT: press Ice Block at 0:16',
        priorityText: 'Priority: Ice Block, Stoneform',
        reminders: [{ at: 16, text: 'Use Ice Block' }],
        priority: [{ abilityId: SPELL_ICE_BLOCK, name: 'Ice Block' }],
      },
      settings: { precedence: ['missedCover'] },
      previous: { ownKillingBlows: [] },
    } as unknown as Parameters<typeof evaluatePull>[0]);
    expect(withLegacyPlan).toEqual(plain);
    expect(JSON.stringify(withLegacyPlan)).not.toMatch(
      /NSRT|priority|plan gap/i,
    );
  });

  it('keeps the repeat callout factual while the recap remains available', () => {
    const previousWithDeath = makeEarlierRecord([
      castLine(
        20,
        BOSS,
        SPELL_BIG_HIT,
        'Big Hit',
        'SPELL_CAST_SUCCESS',
        0,
        EARLIER_START,
      ),
      spellDamage(
        20.2,
        BOSS,
        SPELL_BIG_HIT,
        'Big Hit',
        100,
        0,
        100,
        0,
        OWN,
        0,
        EARLIER_START,
      ),
      diedLine(20.2, OWN, 'Norm', '0', 50, EARLIER_START),
    ]);
    const [card] = evaluateCurrent(currentLines(), {
      previousPulls: [previousWithDeath],
    }).cards;
    expect(card.repeat).toBe(true);
    expect(card.repeatCallout).toBe(
      'Same killing blow as the last pull: Big Hit at ~0:17.',
    );
    // The earlier pull's death means its Big Hit tick is excluded as evidence.
    expect(card.recap!.nextAction).toBeUndefined();
    expect(card.finding).toBe('recap');
  });
});

describe('unavailableFallbackCards', () => {
  it('emits one watch card per known own death without a recap or action', () => {
    const cards = unavailableFallbackCards([
      { guid: OWN, name: 'Norm', timestamp: 12.2 },
      { guid: OWN, name: 'Norm', timestamp: 4.1 },
    ]);
    expect(cards.map((card) => card.timestamp)).toEqual([4.1, 12.2]);
    expect(cards.map((card) => card.primary)).toEqual([
      'Log unavailable — an own death was observed at ~0:04. Review when the combat log is readable.',
      'Log unavailable — an own death was observed at ~0:12. Review when the combat log is readable.',
    ]);
    for (const card of cards) {
      expect(card.finding).toBe('watch');
      expect(card.findingLabel).toBe('Watch for');
      expect(card.fallback).toBe(true);
      expect(card.watch).toBe(true);
      expect(card.repeat).toBe(false);
      expect(card.recap).toBeUndefined();
    }
  });
});
