import {
  classifyPresses,
  coveringAbilitiesAtTick,
  evaluateOccurrences,
  getPressOutcomeSummary,
} from 'main/cues/coverage';
import { makeCatalogAbility } from 'main/cues/kitCatalog';
import { buildSurvivalKit } from 'main/cues/survivalKit';
import type { SurvivalKit } from 'main/cues/types';
import {
  BOSS,
  OWN,
  SPELL_BARRIER,
  SPELL_BIG_HIT,
  SPELL_HEALTHSTONE,
  SPELL_ICE_BLOCK,
  START,
  castLine,
  healLine,
  makeTimeline,
  manualCast,
  spellDamage,
  syntheticTimeline,
  timelineFromLines,
} from 'testFixtures/cueFixtures';

function syntheticKit(): SurvivalKit {
  return buildSurvivalKit({
    timeline: syntheticTimeline(),
    race: 'Dwarf',
  });
}

describe('occurrence coverage', () => {
  it('detects missed cover on a lethal uncovered burst with a ready button', () => {
    const timeline = syntheticTimeline();
    const reports = evaluateOccurrences(timeline, syntheticKit());
    expect(reports).toHaveLength(1);
    const report = reports[0];
    expect(report.lethal).toBe(true);
    expect(report.missedCover).toBe(true);
    expect(report.insufficientCover).toBe(false);
    expect(report.tickCoverage.map((t) => t.covered)).toEqual([false, false]);
    expect(report.readyAtFirstTick.length).toBeGreaterThan(0);
    expect(
      report.readyAtFirstTick.find((a) => a.id === SPELL_ICE_BLOCK),
    ).toBeDefined();
  });

  it('classifies a partially covered lethal burst as insufficient cover', () => {
    const timeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
      castLine(5.5, OWN, SPELL_ICE_BLOCK, 'Ice Block'),
      spellDamage(5.6, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 20),
    ]);
    const report = evaluateOccurrences(timeline, syntheticKit())[0];
    expect(report.lethal).toBe(true);
    expect(report.tickCoverage.map((t) => t.covered)).toEqual([false, true]);
    expect(report.partiallyCovered).toBe(true);
    expect(report.insufficientCover).toBe(true);
    expect(report.missedCover).toBe(false);
  });

  it('does not flag non-lethal bursts and requires a ready button for missed cover', () => {
    const nonLethal = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 10, 90, 100),
      spellDamage(5.6, BOSS, SPELL_BIG_HIT, 'Big Hit', 10, 80, 100),
    ]);
    const nonLethalReport = evaluateOccurrences(nonLethal, syntheticKit())[0];
    expect(nonLethalReport.lethal).toBe(false);
    expect(nonLethalReport.missedCover).toBe(false);
    expect(nonLethalReport.insufficientCover).toBe(false);

    const cooldownTimeline = timelineFromLines([
      castLine(1, OWN, 880001, 'Long Cooldown'),
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 100, 0, 100, 20),
    ]);
    const cooldownOnlyKit: SurvivalKit = {
      specId: 62,
      race: 'Dwarf',
      complete: true,
      abilities: [
        makeCatalogAbility(
          {
            id: 880001,
            name: 'Long Cooldown',
            cooldownSec: 60,
            durationSec: 1,
          },
          'spec',
        ),
      ],
    };
    const cooldownReport = evaluateOccurrences(
      cooldownTimeline,
      cooldownOnlyKit,
    )[0];
    expect(cooldownReport.lethal).toBe(true);
    expect(cooldownReport.readyAtFirstTick).toEqual([]);
    expect(cooldownReport.missedCover).toBe(false);
  });

  it('counts an instant heal before the hit only when HP remains and prior damage is healed after', () => {
    const coveredTimeline = timelineFromLines([
      castLine(3, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(4, BOSS, SPELL_BIG_HIT, 'Big Hit', 30, 70, 100),
      castLine(4.5, OWN, SPELL_HEALTHSTONE, 'Healthstone'),
      healLine(
        4.6,
        OWN,
        OWN,
        SPELL_HEALTHSTONE,
        'Healthstone',
        30,
        0,
        100,
        100,
      ),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
    ]);
    const covered = evaluateOccurrences(coveredTimeline, syntheticKit())[0];
    expect(covered.tickCoverage[0].covered).toBe(false);
    expect(covered.tickCoverage[1].covered).toBe(true);
    expect(covered.tickCoverage[1].covering.map((a) => a.id)).toContain(
      SPELL_HEALTHSTONE,
    );

    const afterHitTimeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
      castLine(5.2, OWN, SPELL_HEALTHSTONE, 'Healthstone'),
      healLine(5.3, OWN, OWN, SPELL_HEALTHSTONE, 'Healthstone', 30, 0, 70, 100),
    ]);
    const tick = afterHitTimeline.damage[0];
    expect(
      coveringAbilitiesAtTick(afterHitTimeline, syntheticKit(), tick).some(
        (a) => a.id === SPELL_HEALTHSTONE,
      ),
    ).toBe(false);

    const emptyHealTimeline = timelineFromLines([
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      castLine(4.5, OWN, SPELL_HEALTHSTONE, 'Healthstone'),
      healLine(4.6, OWN, OWN, SPELL_HEALTHSTONE, 'Healthstone', 30, 0, 0, 100),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100),
    ]);
    expect(
      coveringAbilitiesAtTick(
        emptyHealTimeline,
        syntheticKit(),
        emptyHealTimeline.damage[0],
      ).some((a) => a.id === SPELL_HEALTHSTONE),
    ).toBe(false);
  });

  it('tracks active barriers for every hit in the burst window', () => {
    const timeline = timelineFromLines([
      castLine(1, OWN, SPELL_BARRIER, 'Prismatic Barrier'),
      castLine(4, BOSS, SPELL_BIG_HIT, 'Big Hit'),
      spellDamage(5, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 40, 100),
      spellDamage(5.6, BOSS, SPELL_BIG_HIT, 'Big Hit', 60, 0, 100, 20),
    ]);
    const report = evaluateOccurrences(timeline, syntheticKit())[0];
    expect(report.covered).toBe(true);
    expect(report.tickCoverage.map((t) => t.covered)).toEqual([true, true]);
    expect(report.missedCover).toBe(false);
    expect(report.insufficientCover).toBe(false);
  });
});

describe('press classification', () => {
  it('classifies absorbed, immunized, stopped, healed, legacy-internal, and wasted presses', () => {
    const t = (sec: number) => START + Math.round(sec * 1000);
    const timeline = makeTimeline({
      casts: [
        manualCast({
          ts: t(1),
          at: 1,
          abilityId: 101,
          abilityName: 'Absorb Defensive',
        }),
        manualCast({
          ts: t(10),
          at: 10,
          abilityId: 102,
          abilityName: 'Immunity',
        }),
        manualCast({
          ts: t(20),
          at: 20,
          abilityId: 103,
          abilityName: 'Stopper',
        }),
        manualCast({
          ts: t(30),
          at: 30,
          abilityId: 104,
          abilityName: 'Legacy Defensive',
        }),
        manualCast({
          ts: t(40),
          at: 40,
          abilityId: 105,
          abilityName: 'Wasted Defensive',
        }),
        manualCast({
          ts: t(50),
          at: 50,
          abilityId: 106,
          abilityName: 'Healthstone',
        }),
        manualCast({
          ts: t(60),
          at: 60,
          abilityId: 107,
          abilityName: 'Healing Potion',
        }),
      ],
      absorbs: [
        {
          ts: t(2),
          at: 2,
          sourceGuid: OWN,
          sourceName: 'Norm',
          abilityId: 101,
          abilityName: 'Absorb Defensive',
          amount: 30,
          hpAfter: 100,
          maxHp: 100,
          isOwn: true,
        },
      ],
      heals: [
        {
          ts: t(50.2),
          at: 50.2,
          sourceGuid: OWN,
          sourceName: 'Norm',
          targetGuid: OWN,
          abilityId: 106,
          abilityName: 'Healthstone',
          amount: 30,
          overheal: 0,
          hpAfter: 80,
          maxHp: 100,
          isOwn: true,
        },
      ],
      damage: [
        {
          ts: t(11),
          at: 11,
          sourceGuid: BOSS,
          sourceName: 'Boss',
          abilityId: SPELL_BIG_HIT,
          abilityName: 'Big Hit',
          amount: 0,
          overkill: 0,
          hpAfter: 100,
          maxHp: 100,
          targetGuid: OWN,
          targetName: 'Norm',
          isOwn: true,
        },
        {
          ts: t(21),
          at: 21,
          sourceGuid: BOSS,
          sourceName: 'Boss',
          abilityId: SPELL_BIG_HIT,
          abilityName: 'Big Hit',
          amount: 0,
          overkill: 0,
          hpAfter: 100,
          maxHp: 100,
          targetGuid: OWN,
          targetName: 'Norm',
          isOwn: true,
        },
        {
          ts: t(31),
          at: 31,
          sourceGuid: BOSS,
          sourceName: 'Boss',
          abilityId: SPELL_BIG_HIT,
          abilityName: 'Big Hit',
          amount: 20,
          overkill: 0,
          hpAfter: 60,
          hpBefore: 80,
          maxHp: 100,
          targetGuid: OWN,
          targetName: 'Norm',
          isOwn: true,
        },
      ],
    });
    const kit: SurvivalKit = {
      specId: 62,
      race: 'Dwarf',
      complete: true,
      abilities: [
        makeCatalogAbility(
          { id: 101, name: 'Absorb Defensive', cooldownSec: 60 },
          'spec',
        ),
        makeCatalogAbility(
          { id: 102, name: 'Immunity', cooldownSec: 120, kind: 'immunity' },
          'spec',
        ),
        makeCatalogAbility(
          { id: 103, name: 'Stopper', cooldownSec: 60 },
          'spec',
        ),
        makeCatalogAbility(
          { id: 104, name: 'Legacy Defensive', cooldownSec: 60 },
          'spec',
        ),
        makeCatalogAbility(
          { id: 105, name: 'Wasted Defensive', cooldownSec: 60 },
          'spec',
        ),
        makeCatalogAbility(
          {
            id: 106,
            name: 'Healthstone',
            cooldownSec: 60,
            durationSec: 0,
            kind: 'selfHeal',
          },
          'healthstone',
        ),
        makeCatalogAbility(
          {
            id: 107,
            name: 'Healing Potion',
            cooldownSec: 60,
            durationSec: 0,
            kind: 'selfHeal',
          },
          'healingPotion',
        ),
      ],
    };

    const outcomes = classifyPresses(timeline, kit);
    const byId = new Map(outcomes.map((o) => [o.ability.id, o]));
    expect(byId.get(101)).toMatchObject({
      didJob: true,
      wasted: false,
      evidence: 'absorbed',
      legacyInternal: false,
    });
    expect(byId.get(102)).toMatchObject({
      didJob: true,
      evidence: 'immunized',
    });
    expect(byId.get(103)).toMatchObject({
      didJob: true,
      evidence: 'stopped-hit',
    });
    expect(byId.get(104)).toMatchObject({
      didJob: true,
      wasted: false,
      evidence: 'legacy-internal',
      legacyInternal: true,
    });
    expect(byId.get(105)).toMatchObject({
      didJob: false,
      wasted: true,
      evidence: 'none',
    });
    expect(byId.get(106)).toMatchObject({
      didJob: true,
      wasted: false,
      evidence: 'healed',
    });
    expect(byId.get(107)).toMatchObject({
      didJob: false,
      wasted: true,
      evidence: 'none',
    });
    expect(getPressOutcomeSummary(outcomes)).toEqual({
      didJob: 5,
      wasted: 2,
      legacyInternalCount: 1,
    });
  });
});
