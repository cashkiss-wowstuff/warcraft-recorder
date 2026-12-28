import {
  compactLethalSummary,
  findingLabel,
  formatCompactAmount,
  formatCueTime,
  formatRepeatCallout,
  formatShortSeconds,
} from 'main/cues/formatCue';

describe('cue formatting', () => {
  it('formats cue time rounded, clamped, and zero-padded', () => {
    expect(formatCueTime(0)).toBe('0:00');
    expect(formatCueTime(-3)).toBe('0:00');
    expect(formatCueTime(65)).toBe('1:05');
    expect(formatCueTime(59.6)).toBe('1:00');
    expect(formatCueTime(9.4)).toBe('0:09');
  });

  it('formats short durations with one decimal only when needed', () => {
    expect(formatShortSeconds(0)).toBe('0s');
    expect(formatShortSeconds(-2)).toBe('0s');
    expect(formatShortSeconds(1)).toBe('1s');
    expect(formatShortSeconds(1.25)).toBe('1.3s');
    expect(formatShortSeconds(1.96)).toBe('2s');
  });

  it('labels recap, timing cue, and watch cards', () => {
    expect(findingLabel('recap')).toBe('Death recap');
    expect(findingLabel('timingCue')).toBe('Timing cue');
    expect(findingLabel('watch')).toBe('Watch for');
  });

  it('abbreviates damage and leaves HP percentages out of the lethal summary', () => {
    expect(formatCompactAmount(780_000)).toBe('780k');
    expect(formatCompactAmount(1_250_000)).toBe('1.3m');
    expect(formatCompactAmount(60)).toBe('60');
    expect(
      compactLethalSummary({
        abilityName: 'Venom Rupture',
        timestamp: 17_200,
        at: 17.2,
        amount: 780_000,
        overkill: 200_000,
        hpBeforePct: 58,
        hpAfterPct: 0,
        observed: true,
        text: 'Venom Rupture killed you at 0:17 · 780000 damage, 200000 overkill · HP 58% → 0%.',
      }),
    ).toBe('Venom Rupture -780k');
  });

  it('formats the repeat callout from the killing blow', () => {
    expect(formatRepeatCallout('Big Hit', 65)).toBe(
      'Same killing blow as the last pull: Big Hit at ~1:05.',
    );
  });
});
