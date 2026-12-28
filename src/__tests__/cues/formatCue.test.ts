import {
  compactLethalSummary,
  cueTitle,
  findingLabel,
  formatCompactAmount,
  formatCueTime,
  formatRepeatCallout,
  formatShortSeconds,
} from 'main/cues/formatCue';
import type { CueCard, CueCardFinding, CueRecapLethal } from 'main/cues/types';

function makeLethal(overrides: Partial<CueRecapLethal> = {}): CueRecapLethal {
  return {
    abilityName: 'Venom Rupture',
    timestamp: 17_200,
    at: 17.2,
    observed: true,
    text: 'Venom Rupture killed you at 0:17.',
    ...overrides,
  };
}

function makeCard(
  lethal?: CueRecapLethal,
  primary = 'Stack on the tank',
): CueCard {
  const card: CueCard = {
    id: 'cue-1',
    deathKey: 'death-1',
    timestamp: 17_200,
    guid: 'Player-1',
    isOwn: true,
    primary,
    finding: 'recap',
    findingLabel: 'Death recap',
    repeat: false,
    fallback: false,
    watch: false,
  };
  if (!lethal) {
    return card;
  }
  return {
    ...card,
    recap: {
      lethal,
      leadUp: [],
      timeline: {
        windowSec: 10,
        startAt: 0,
        endAt: 10,
        damage: [],
        defensives: [],
      },
      incoming: {
        windowSec: 10,
        hitCount: 0,
        totalAmount: 0,
        abilities: [],
        text: '',
      },
      defensiveStates: [],
      debuffs: [],
      notes: [],
    },
  };
}

describe('cue formatting', () => {
  it.each<[string, number, string]>([
    ['zero', 0, '0:00'],
    ['negative clamps to zero', -3, '0:00'],
    ['pads seconds', 9.4, '0:09'],
    ['keeps seconds', 65, '1:05'],
    ['rounds 59.5 up to a minute', 59.5, '1:00'],
    ['rounds 59.6 up to a minute', 59.6, '1:00'],
    ['exact minute', 60, '1:00'],
    ['rolls over to two minutes', 119.6, '2:00'],
    ['rolls 3599.6 to 60 minutes', 3599.6, '60:00'],
  ])('formats cue time for %s', (_case, atSec, expected) => {
    expect(formatCueTime(atSec)).toBe(expected);
  });

  it.each<[string, number, string]>([
    ['zero', 0, '0s'],
    ['negative clamps to zero', -2, '0s'],
    ['integer', 1, '1s'],
    ['keeps one decimal', 1.25, '1.3s'],
    ['rounds to integer', 1.96, '2s'],
    ['rounds 0.04 down', 0.04, '0s'],
    ['rounds 0.05 up to a decimal', 0.05, '0.1s'],
    ['clamps negative fractional', -0.04, '0s'],
    ['rounds 59.96 to integer 60', 59.96, '60s'],
  ])('formats short seconds for %s', (_case, seconds, expected) => {
    expect(formatShortSeconds(seconds)).toBe(expected);
  });

  it.each<[string, number, string]>([
    ['thousands', 780_000, '780k'],
    ['millions', 1_250_000, '1.3m'],
    ['small number', 60, '60'],
    ['zero', 0, '0'],
    ['just below thousands', 999, '999'],
    ['thousands boundary', 1_000, '1k'],
    ['millions boundary', 1_000_000, '1m'],
    ['rounds million tenths up', 1_050_000, '1.1m'],
    ['rounds million tenths down', 1_049_999, '1m'],
    ['uses magnitude of negative input', -1_250_000, '1.3m'],
    ['rounds fractional below thousands', 12.5, '13'],
    ['rounds fractional across thousands', 999.6, '1000'],
  ])('abbreviates damage for %s', (_case, amount, expected) => {
    expect(formatCompactAmount(amount)).toBe(expected);
  });

  it.each<[string, CueCardFinding, string]>([
    ['recap', 'recap', 'Death recap'],
    ['timing cue', 'timingCue', 'Timing cue'],
    ['watch', 'watch', 'Watch for'],
    ['unknown finding fallback', 'other' as CueCardFinding, 'Watch for'],
  ])('labels %s cards', (_case, finding, expected) => {
    expect(findingLabel(finding)).toBe(expected);
  });

  it('abbreviates damage and leaves HP percentages out of the lethal summary', () => {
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

  it('omits the amount from observed lethal summaries without one', () => {
    expect(
      compactLethalSummary(makeLethal({ abilityName: 'Shadow Slam' })),
    ).toBe('Shadow Slam');
  });

  it('reports unobserved lethal hits with a rounded death time', () => {
    expect(
      compactLethalSummary(makeLethal({ observed: false, at: 59.6 })),
    ).toBe('No lethal hit matched · death at 1:00');
  });

  it('titles cards without a recap by their primary line', () => {
    expect(cueTitle(makeCard())).toBe('Stack on the tank');
  });

  it('titles observed lethal cards with damage when an amount exists', () => {
    expect(cueTitle(makeCard(makeLethal({ amount: 780_000 })))).toBe(
      'You were killed by Venom Rupture (-780k)',
    );
  });

  it('titles observed lethal cards without an amount', () => {
    expect(cueTitle(makeCard(makeLethal({ abilityName: 'Shadow Slam' })))).toBe(
      'You were killed by Shadow Slam',
    );
  });

  it('titles unobserved lethal cards with the rounded death time', () => {
    expect(
      cueTitle(
        makeCard(makeLethal({ observed: false, at: 59.6, amount: 780_000 })),
      ),
    ).toBe('You died at 1:00');
  });

  it.each<[string, string, number, string]>([
    [
      'minute',
      'Big Hit',
      65,
      'Same killing blow as the last pull: Big Hit at ~1:05.',
    ],
    [
      'zero',
      'Big Hit',
      0,
      'Same killing blow as the last pull: Big Hit at ~0:00.',
    ],
    [
      'rounded',
      'Big Hit',
      59.6,
      'Same killing blow as the last pull: Big Hit at ~1:00.',
    ],
  ])('formats repeat callout for %s', (_case, ability, atSec, expected) => {
    expect(formatRepeatCallout(ability, atSec)).toBe(expected);
  });
});
