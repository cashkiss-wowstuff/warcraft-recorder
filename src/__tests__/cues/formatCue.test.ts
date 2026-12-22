import {
  buttonNames,
  findingLabel,
  formatCueTime,
  formatPlanGapLine,
  formatPrimaryCue,
  formatRepeatCallout,
} from 'main/cues/formatCue';

describe('cue formatting', () => {
  it('formats cue time rounded, clamped, and zero-padded', () => {
    expect(formatCueTime(0)).toBe('0:00');
    expect(formatCueTime(-3)).toBe('0:00');
    expect(formatCueTime(65)).toBe('1:05');
    expect(formatCueTime(59.6)).toBe('1:00');
    expect(formatCueTime(9.4)).toBe('0:09');
  });

  it('labels every finding and watch', () => {
    expect(findingLabel('missedCover')).toBe('Missed cover');
    expect(findingLabel('cooldownSpentTooEarly')).toBe(
      'Cooldown spent too early',
    );
    expect(findingLabel('insufficientCover')).toBe('Insufficient cover');
    expect(findingLabel('repeatTiming')).toBe('Repeat timing');
    expect(findingLabel('damageSequence')).toBe('Damage sequence');
    expect(findingLabel('watch')).toBe('Watch for');
  });

  it('formats missed, insufficient, cooldown, and repeat-timing primary lines', () => {
    expect(
      formatPrimaryCue({
        finding: 'missedCover',
        eventName: 'Big Hit',
        defaultButton: { id: 1, name: 'Ice Block', cooldownSec: 240 },
      }),
    ).toBe('If Big Hit hits again, press Ice Block for every hit.');
    expect(
      formatPrimaryCue({ finding: 'missedCover', eventName: 'Big Hit' }),
    ).toBe('If Big Hit hits again, have a defensive ready for it.');

    expect(
      formatPrimaryCue({
        finding: 'insufficientCover',
        eventName: 'Big Hit',
        defaultButton: { id: 1, name: 'Ice Block', cooldownSec: 240 },
      }),
    ).toBe(
      'If Big Hit hits again, keep a defensive up for every hit — start with Ice Block.',
    );
    expect(
      formatPrimaryCue({ finding: 'insufficientCover', eventName: 'Big Hit' }),
    ).toBe('If Big Hit hits again, keep a defensive up for every hit.');

    expect(
      formatPrimaryCue({
        finding: 'cooldownSpentTooEarly',
        eventName: 'Big Hit',
        wastedButtonName: 'Ice Block',
      }),
    ).toBe(
      'If Big Hit is coming, hold Ice Block for it instead of spending it early.',
    );
    expect(
      formatPrimaryCue({
        finding: 'cooldownSpentTooEarly',
        eventName: 'Big Hit',
      }),
    ).toBe(
      'If Big Hit is coming, hold that defensive for it instead of spending it early.',
    );

    expect(
      formatPrimaryCue({
        finding: 'repeatTiming',
        eventName: 'Big Hit',
        timeSec: 65,
      }),
    ).toBe('If Big Hit hits again at ~1:05, have your answer ready before it.');
    expect(formatRepeatCallout('Big Hit', 65)).toBe(
      'Same killing blow as the last pull: Big Hit at ~1:05.',
    );
  });

  it('formats no-cover, damage-sequence, and watch primary lines', () => {
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        noCover: true,
      }),
    ).toBe('No cover for Big Hit');

    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'setupHit',
        priorHitName: 'Open Hit',
        gapSec: 2.4,
      }),
    ).toBe(
      'If Open Hit lands first again, cover or recover before Big Hit finishes it about 2s later.',
    );
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'setupHit',
      }),
    ).toBe(
      'If the first hit lands first again, cover or recover before Big Hit finishes it.',
    );
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'lowHp',
      }),
    ).toBe('If you are low again before Big Hit, recover before it lands.');
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'debuff',
        debuffName: 'Doom',
      }),
    ).toBe(
      'If Doom is still on you when Big Hit hits, clear or avoid it first.',
    );
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'debuff',
      }),
    ).toBe(
      'If the debuff is still on you when Big Hit hits, clear or avoid it first.',
    );
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'castLock',
        castName: 'Frostbolt',
      }),
    ).toBe(
      'If you are casting Frostbolt when Big Hit lands, move or cancel sooner.',
    );
    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        fallbackKey: 'castLock',
      }),
    ).toBe(
      'If you are casting a spell when Big Hit lands, move or cancel sooner.',
    );

    expect(
      formatPrimaryCue({
        finding: 'damageSequence',
        eventName: 'Big Hit',
        timeSec: 5.6,
      }),
    ).toBe('Watch Big Hit at ~0:06 — have an answer ready before it.');
    expect(
      formatPrimaryCue({ finding: 'damageSequence', eventName: 'Big Hit' }),
    ).toBe('Watch Big Hit — have an answer ready before it.');
    expect(
      formatPrimaryCue({ finding: 'watch', eventName: 'Big Hit', timeSec: 5 }),
    ).toBe('Watch Big Hit at ~0:05 — have an answer ready before it.');
    expect(formatPrimaryCue({ finding: 'watch', eventName: 'Big Hit' })).toBe(
      'Watch Big Hit — have an answer ready before it.',
    );
    expect(formatPrimaryCue({ finding: 'watch' })).toBe(
      'Watch the hit — have an answer ready before it.',
    );
  });

  it('formats all plan-gap variants and button names', () => {
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'assigned-earlier-spend',
        abilityName: 'Ice Block',
      }),
    ).toBe(
      'Plan gap: the plan spends Ice Block earlier, leaving Big Hit uncovered.',
    );
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'assigned-earlier-spend',
      }),
    ).toBe(
      'Plan gap: the plan spends a defensive earlier, leaving Big Hit uncovered.',
    );
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'priority-collision',
        otherEventName: 'Raid Pulse',
      }),
    ).toBe('Plan gap: Big Hit and Raid Pulse collide for the same response.');
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'priority-collision',
      }),
    ).toBe(
      'Plan gap: Big Hit and the other priority collide for the same response.',
    );
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'nsrt-cooldown-collision',
        abilityName: 'Ice Block',
      }),
    ).toBe(
      'Plan gap: the NSRT plan needs Ice Block for Big Hit before it returns.',
    );
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'nsrt-cooldown-collision',
      }),
    ).toBe(
      'Plan gap: the NSRT plan needs that cooldown for Big Hit before it returns.',
    );
    expect(
      formatPlanGapLine({
        eventName: 'Big Hit',
        reason: 'single-button-burst',
      }),
    ).toBe('Plan gap: one button cannot cover every hit of Big Hit.');

    expect(
      buttonNames({
        defaultButton: { id: 1, name: 'Ice Block', cooldownSec: 240 },
        backupButton: { id: 2, name: 'Barrier', cooldownSec: 30 },
      }),
    ).toBe('Ice Block / Barrier');
    expect(
      buttonNames({
        defaultButton: { id: 1, name: 'Ice Block', cooldownSec: 240 },
      }),
    ).toBe('Ice Block');
    expect(buttonNames({})).toBe('');
  });
});
