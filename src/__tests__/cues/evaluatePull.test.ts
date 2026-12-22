import { evaluatePull, unavailableFallbackCards } from 'main/cues/evaluatePull';
import { makeCatalogAbility } from 'main/cues/kitCatalog';
import { parsePlanInputs, parsePriorityInput } from 'main/cues/planInputs';
import { buildSurvivalKit } from 'main/cues/survivalKit';
import { ownKillingBlows } from 'main/cues/repeat';
import {
  FINDING_KEYS,
  type DeathEvent,
  type PlanInputs,
  type SurvivalKit,
  type Timeline,
} from 'main/cues/types';
import {
  BOSS,
  OWN,
  SPELL_BIG_HIT,
  SPELL_ICE_BLOCK,
  START,
  castLine,
  diedLine,
  makeManualDeath,
  makeTimeline,
  manualCast,
  manualHit,
  parseLogTimestamp,
  spellDamage,
  syntheticTimeline,
  timelineFromLines,
} from 'testFixtures/cueFixtures';

const EMPTY_COMPLETE_KIT: SurvivalKit = {
  specId: 62,
  race: 'Dwarf',
  complete: true,
  abilities: [],
};

function planFrom(nsrtText: string, priorityText: string): PlanInputs {
  const parsed = parsePlanInputs(nsrtText, priorityText, 'Norm');
  return {
    nsrtText: parsed.nsrtText,
    priorityText: parsed.priorityText,
    reminders: parsed.reminders,
    priority: parsed.priority,
  };
}

function deathAt(sec: number, overrides: Partial<DeathEvent> = {}): DeathEvent {
  const ts = START + Math.round(sec * 1000);
  const base = makeManualDeath({ ts, at: sec });
  return {
    ...base,
    ts,
    at: sec,
    ...overrides,
    killingBlow: {
      ...base.killingBlow!,
      ts,
      at: sec,
    },
    ...(overrides.killingBlow ? { killingBlow: overrides.killingBlow } : {}),
  };
}

function timelineWithDeath(
  death: DeathEvent,
  overrides: Partial<Timeline> = {},
): Timeline {
  return makeTimeline({
    deaths: [death],
    damage: [
      manualHit({
        ts: death.killingBlow!.ts,
        at: death.killingBlow!.at,
        amount: death.killingBlow!.amount,
        overkill: death.killingBlow!.overkill,
        hpAfter: death.killingBlow!.hpAfter,
        hpBefore: death.hpBefore,
        maxHp: death.killingBlow!.maxHp,
      }),
    ],
    ...overrides,
  });
}

describe('evaluatePull confident findings', () => {
  it('returns no cards for a pull without an own death', () => {
    const timeline = makeTimeline();
    expect(
      evaluatePull({
        timeline,
        kit: buildSurvivalKit({ timeline, race: 'Dwarf' }),
      }),
    ).toEqual([]);
  });

  it('emits one missed-cover card with default/backup names and no invented percentages', () => {
    const timeline = syntheticTimeline();
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    const cards = evaluatePull({ timeline, kit });
    expect(cards).toHaveLength(1);
    const card = cards[0];
    expect(card.finding).toBe('missedCover');
    expect(card.findingLabel).toBe('Missed cover');
    expect(card.primary).toContain('If Big Hit hits again, press ');
    expect(card.primary).toContain('for every hit.');
    expect(card.primary).not.toMatch(/\d+%/);
    expect(card.defaultButton?.name).toBeTruthy();
    expect(card.backupButton?.name).toBeTruthy();
    expect(card.defaultButton?.name).not.toBe(card.backupButton?.name);
    expect(card.repeat).toBe(false);
    expect(card.fallback).toBe(false);
    expect(card.watch).toBe(false);
    expect(card.planGap).toBeUndefined();
    expect(card.timestamp).toBe(5.6);
    expect(card.deathKey).toBe(`${OWN}-${START + 5_700}`);
  });

  it('orders cards by own death order when the timeline lists deaths out of order', () => {
    const early = deathAt(5, { hpBefore: 80 });
    const late = deathAt(12, { hpBefore: 80 });
    const timeline = makeTimeline({ deaths: [late, early] });
    const cards = evaluatePull({ timeline, kit: EMPTY_COMPLETE_KIT });
    expect(cards.map((c) => c.timestamp)).toEqual([5, 12]);
    expect(cards.map((c) => c.deathKey)).toEqual([
      `${OWN}-${START + 5_000}`,
      `${OWN}-${START + 12_000}`,
    ]);
  });

  it('respects finding precedence when both missed cover and early cooldown exist', () => {
    const timeline = timelineFromLines([
      castLine(1, OWN, 990101, 'Early Wall'),
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(5, OWN, 'Norm', '0', 50),
    ]);
    const kit: SurvivalKit = {
      specId: 62,
      race: 'Dwarf',
      complete: true,
      abilities: [
        makeCatalogAbility(
          { id: 990101, name: 'Early Wall', cooldownSec: 60, durationSec: 1 },
          'spec',
        ),
        makeCatalogAbility(
          { id: 990102, name: 'Late Wall', cooldownSec: 90, durationSec: 8 },
          'spec',
        ),
      ],
    };
    const defaultCard = evaluatePull({ timeline, kit })[0];
    expect(defaultCard.finding).toBe('missedCover');
    expect(defaultCard.primary).toBe(
      'If Big Hit hits again, press Late Wall for every hit.',
    );
    expect(defaultCard.defaultButton).toMatchObject({
      id: 990102,
      name: 'Late Wall',
    });
    expect(defaultCard.backupButton).toBeUndefined();

    const reordered = evaluatePull({
      timeline,
      kit,
      settings: {
        precedence: [
          'cooldownSpentTooEarly',
          ...FINDING_KEYS.filter((k) => k !== 'cooldownSpentTooEarly'),
        ],
        damageSequence: ['setupHit', 'lowHp', 'debuff', 'castLock'],
      },
    })[0];
    expect(reordered.finding).toBe('cooldownSpentTooEarly');
    expect(reordered.findingLabel).toBe('Cooldown spent too early');
    expect(reordered.primary).toBe(
      'If Big Hit is coming, hold Early Wall for it instead of spending it early.',
    );
    expect(reordered.defaultButton?.name).toBe('Late Wall');
  });

  it('adds plan gaps as a secondary note on a confident finding', () => {
    const timeline = syntheticTimeline();
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    const plan = planFrom('time:2;tag:Norm;spellID:45438;ph:1', '');
    const card = evaluatePull({ timeline, kit, plan })[0];
    expect(card.finding).toBe('missedCover');
    expect(card.primary).toMatch(/^If Big Hit hits again, press /);
    expect(card.planGap).toBe(
      'Plan gap: the plan spends Ice Block earlier, leaving Big Hit uncovered.',
    );
  });

  it('shows No cover for [event] with the plan-gap line when only the plan is at fault', () => {
    const timeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      castLine(4, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
      castLine(4.2, BOSS, 900002, 'Echo Hit'),
      spellDamage(4.8, BOSS, 900002, 'Echo Hit', 10, 90, 100),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(5, OWN, 'Norm', '0', 100),
    ]);
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    const priority = parsePriorityInput('big hit\necho hit').entries;
    const plan: PlanInputs = {
      nsrtText: '',
      priorityText: 'big hit\necho hit',
      reminders: [],
      priority,
    };
    const card = evaluatePull({ timeline, kit, plan })[0];
    expect(card.finding).toBe('missedCover');
    expect(card.primary).toBe('No cover for Big Hit');
    expect(card.planGap).toBe(
      'Plan gap: Big Hit and Echo Hit collide for the same response.',
    );
    expect(card.defaultButton).toBeUndefined();
    expect(card.backupButton).toBeUndefined();
    expect(card.fallback).toBe(false);
    expect(card.watch).toBe(false);
  });
});

describe('evaluatePull damage-sequence fallbacks', () => {
  const death = deathAt(10, { hpBefore: 30 });
  const setupHit = manualHit({
    ts: START + 8_000,
    at: 8,
    abilityId: 900003,
    abilityName: 'Open Hit',
    amount: 40,
    overkill: 0,
    hpAfter: 60,
    hpBefore: 100,
  });
  const allCandidatesTimeline = makeTimeline({
    deaths: [death],
    damage: [
      setupHit,
      manualHit({
        ts: START + 10_000,
        at: 10,
        amount: 100,
        overkill: 70,
        hpAfter: 0,
        hpBefore: 30,
      }),
    ],
    auras: [
      {
        ts: START + 9_000,
        at: 9,
        spellId: 777,
        abilityName: 'Doom',
        auraType: 'DEBUFF',
        applied: true,
        sourceGuid: BOSS,
        sourceName: 'Boss',
        targetGuid: OWN,
        targetName: 'Norm',
      },
    ],
    casts: [
      manualCast({
        ts: START + 8_500,
        at: 8.5,
        abilityId: 116,
        abilityName: 'Frostbolt',
        kind: 'start',
      }),
    ],
  });

  it('uses default fallback order setupHit → lowHp → debuff → castLock', () => {
    const card = evaluatePull({
      timeline: allCandidatesTimeline,
      kit: EMPTY_COMPLETE_KIT,
    })[0];
    expect(card.finding).toBe('damageSequence');
    expect(card.findingLabel).toBe('Damage sequence');
    expect(card.primary).toBe(
      'If Open Hit lands first again, cover or recover before Big Hit finishes it about 2s later.',
    );
    expect(card.fallback).toBe(true);
    expect(card.watch).toBe(false);
    expect(card.defaultButton).toBeUndefined();
  });

  it('uses the configured damage-sequence order', () => {
    const card = evaluatePull({
      timeline: allCandidatesTimeline,
      kit: EMPTY_COMPLETE_KIT,
      settings: {
        precedence: [...FINDING_KEYS],
        damageSequence: ['castLock', 'debuff', 'lowHp', 'setupHit'],
      },
    })[0];
    expect(card.primary).toBe(
      'If you are casting Frostbolt when Big Hit lands, move or cancel sooner.',
    );
  });

  it('selects lowHp, debuff, and castLock when they are the only available fallback', () => {
    const lowHpCard = evaluatePull({
      timeline: timelineWithDeath(deathAt(10, { hpBefore: 30 })),
      kit: EMPTY_COMPLETE_KIT,
    })[0];
    expect(lowHpCard.primary).toBe(
      'If you are low again before Big Hit, recover before it lands.',
    );

    const debuffTimeline = makeTimeline({
      deaths: [deathAt(10, { hpBefore: 80 })],
      damage: [
        manualHit({
          ts: START + 10_000,
          at: 10,
          amount: 100,
          overkill: 20,
          hpAfter: 0,
          hpBefore: 80,
        }),
      ],
      auras: [
        {
          ts: START + 9_000,
          at: 9,
          spellId: 777,
          abilityName: 'Doom',
          auraType: 'DEBUFF',
          applied: true,
          sourceGuid: BOSS,
          sourceName: 'Boss',
          targetGuid: OWN,
          targetName: 'Norm',
        },
      ],
    });
    expect(
      evaluatePull({ timeline: debuffTimeline, kit: EMPTY_COMPLETE_KIT })[0]
        .primary,
    ).toBe(
      'If Doom is still on you when Big Hit hits, clear or avoid it first.',
    );

    const castTimeline = makeTimeline({
      deaths: [deathAt(10, { hpBefore: 80 })],
      damage: [
        manualHit({
          ts: START + 10_000,
          at: 10,
          amount: 100,
          overkill: 20,
          hpAfter: 0,
          hpBefore: 80,
        }),
      ],
      casts: [
        manualCast({
          ts: START + 8_500,
          at: 8.5,
          abilityId: 116,
          abilityName: 'Frostbolt',
          kind: 'start',
        }),
      ],
    });
    expect(
      evaluatePull({ timeline: castTimeline, kit: EMPTY_COMPLETE_KIT })[0]
        .primary,
    ).toBe(
      'If you are casting Frostbolt when Big Hit lands, move or cancel sooner.',
    );
  });

  it('falls back to a timed watch card when no damage-sequence detail exists', () => {
    const card = evaluatePull({
      timeline: timelineWithDeath(deathAt(10, { hpBefore: 80 })),
      kit: EMPTY_COMPLETE_KIT,
    })[0];
    expect(card).toMatchObject({
      finding: 'watch',
      findingLabel: 'Watch for',
      primary: 'Watch Big Hit at ~0:10 — have an answer ready before it.',
      fallback: true,
      watch: true,
      repeat: false,
    });
    expect(card.defaultButton).toBeUndefined();
    expect(card.backupButton).toBeUndefined();
  });
});

describe('evaluatePull repeat, gate failures, and unavailable fallback cards', () => {
  it('calls out repeat timing for the same killing blow across both a kill pull and a wipe pull', () => {
    const current = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(5, OWN, 'Norm', '0', 100),
    ]);
    const priorWipe = timelineFromLines([
      castLine(1, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(2, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(2, OWN, 'Norm', '0', 100),
    ]);
    // A kill pull has the same repeat evidence as a wipe pull: the matching
    // own killing blow. The evaluator does not condition repeat timing on the
    // prior pull's kill/wipe outcome.
    const priorKill = timelineFromLines([
      castLine(1, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(2, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
      diedLine(2, OWN, 'Norm', '0', 100),
    ]);
    for (const previousTimeline of [priorWipe, priorKill]) {
      const card = evaluatePull({
        timeline: current,
        kit: {
          specId: 62,
          race: 'Dwarf',
          complete: true,
          abilities: [],
        },
        previous: { ownKillingBlows: ownKillingBlows(previousTimeline) },
      })[0];
      expect(card.repeat).toBe(true);
      expect(card.repeatCallout).toBe(
        'Same killing blow as the last pull: Big Hit at ~0:05.',
      );
      expect(card.finding).toBe('repeatTiming');
      expect(card.findingLabel).toBe('Repeat timing');
      expect(card.primary).toBe(
        'If Big Hit hits again at ~0:05, have your answer ready before it.',
      );
      expect(card.fallback).toBe(true);
      expect(card.watch).toBe(false);
    }

    const differentBlow = evaluatePull({
      timeline: current,
      kit: EMPTY_COMPLETE_KIT,
      previous: {
        ownKillingBlows: [
          { abilityId: 123456, abilityName: 'Other Hit', timestamp: START },
        ],
      },
    })[0];
    expect(differentBlow.repeat).toBe(false);
    expect(differentBlow.repeatCallout).toBeUndefined();
  });

  it('keeps the red repeat callout when a confident finding has higher precedence', () => {
    const timeline = syntheticTimeline();
    const kit = buildSurvivalKit({ timeline, race: 'Dwarf' });
    const card = evaluatePull({
      timeline,
      kit,
      previous: {
        ownKillingBlows: ownKillingBlows(timeline),
      },
    })[0];
    expect(card.finding).toBe('missedCover');
    expect(card.repeat).toBe(true);
    expect(card.repeatCallout).toBe(
      'Same killing blow as the last pull: Big Hit at ~0:06.',
    );
  });

  it('fails closed for an incomplete kit: only repeatTiming or a plain watch card', () => {
    const timeline = syntheticTimeline();
    const incomplete: SurvivalKit = {
      specId: 62,
      complete: false,
      reason: 'character race is not set',
      abilities: [],
    };
    const plan = planFrom('time:2;tag:Norm;spellID:45438', 'Big Hit');

    const plain = evaluatePull({ timeline, kit: incomplete, plan })[0];
    expect(plain).toMatchObject({
      finding: 'watch',
      findingLabel: 'Watch for',
      primary: 'Watch Big Hit at ~0:06 — have an answer ready before it.',
      fallback: true,
      watch: true,
      repeat: false,
    });
    expect(plain.defaultButton).toBeUndefined();
    expect(plain.backupButton).toBeUndefined();
    expect(plain.planGap).toBeUndefined();

    const repeated = evaluatePull({
      timeline,
      kit: incomplete,
      plan,
      previous: { ownKillingBlows: ownKillingBlows(timeline) },
    })[0];
    expect(repeated.finding).toBe('repeatTiming');
    expect(repeated.repeat).toBe(true);
    expect(repeated.repeatCallout).toBe(
      'Same killing blow as the last pull: Big Hit at ~0:06.',
    );
    expect(repeated.primary).toBe(
      'If Big Hit hits again at ~0:06, have your answer ready before it.',
    );
    expect(repeated.defaultButton).toBeUndefined();
    expect(repeated.backupButton).toBeUndefined();
    expect(repeated.planGap).toBeUndefined();
    expect(repeated.fallback).toBe(true);
    expect(repeated.watch).toBe(false);
  });

  it('builds observed-time fallback cards from known deaths when the log is unavailable', () => {
    const known = [
      { guid: OWN, name: 'Norm', timestamp: 65 },
      { guid: 'Player-1-bbbbbbbb', timestamp: 5 },
      { guid: '', timestamp: 1 },
    ];
    const cards = unavailableFallbackCards(known);
    expect(cards.map((c) => c.deathKey)).toEqual([
      `Player-1-bbbbbbbb-5`,
      `${OWN}-65`,
    ]);
    expect(cards[0]).toMatchObject({
      timestamp: 5,
      finding: 'watch',
      findingLabel: 'Watch for',
      fallback: true,
      watch: true,
      repeat: false,
      primary:
        'Log unavailable — an own death was observed at ~0:05. Review when the combat log is readable.',
    });
    expect(cards[1].primary).toBe(
      'Log unavailable — an own death was observed at ~1:05. Review when the combat log is readable.',
    );
    for (const card of cards) {
      expect(card.defaultButton).toBeUndefined();
      expect(card.backupButton).toBeUndefined();
      expect(card.planGap).toBeUndefined();
      expect(card.repeatCallout).toBeUndefined();
    }
    expect(known.map((k) => k.timestamp)).toEqual([65, 5, 1]);
    expect(parseLogTimestamp('12/22/2026 20:00:00.000+0  x')).toBe(START);
  });
});
