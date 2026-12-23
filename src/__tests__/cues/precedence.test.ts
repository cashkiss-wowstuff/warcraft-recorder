import {
  DEFAULT_DAMAGE_SEQUENCE,
  DEFAULT_PRECEDENCE,
  DEFAULT_SETTINGS,
  firstPresentFinding,
  isCanonicalSettings,
  isValidDamageSequence,
  isValidPrecedence,
  orderDamageSequence,
  resetSettings,
  resolveSettings,
  toStoredSettings,
} from 'main/cues/precedence';
import { DAMAGE_SEQUENCE_KEYS, FINDING_KEYS } from 'main/cues/types';

describe('finding precedence and damage-sequence settings', () => {
  it('has the planned default orders', () => {
    expect(FINDING_KEYS).toEqual([
      'missedCover',
      'cooldownSpentTooEarly',
      'insufficientCover',
      'repeatTiming',
      'damageSequence',
    ]);
    expect(DAMAGE_SEQUENCE_KEYS).toEqual([
      'setupHit',
      'lowHp',
      'debuff',
      'castLock',
    ]);
    expect(DEFAULT_PRECEDENCE).toEqual(FINDING_KEYS);
    expect(DEFAULT_DAMAGE_SEQUENCE).toEqual(DAMAGE_SEQUENCE_KEYS);
    expect(DEFAULT_SETTINGS).toEqual({
      precedence: FINDING_KEYS,
      damageSequence: DAMAGE_SEQUENCE_KEYS,
    });
  });

  it('validates complete permutations only', () => {
    expect(isValidPrecedence([...FINDING_KEYS].reverse())).toBe(true);
    expect(isValidPrecedence(FINDING_KEYS.slice(0, 4))).toBe(false);
    expect(
      isValidPrecedence([...FINDING_KEYS.slice(0, 4), 'missedCover']),
    ).toBe(false);
    expect(isValidPrecedence([...FINDING_KEYS.slice(0, 4), 'unknown'])).toBe(
      false,
    );
    expect(isValidPrecedence('missedCover')).toBe(false);

    expect(isValidDamageSequence([...DAMAGE_SEQUENCE_KEYS].reverse())).toBe(
      true,
    );
    expect(isValidDamageSequence(DAMAGE_SEQUENCE_KEYS.slice(0, 3))).toBe(false);
    expect(
      isValidDamageSequence([...DAMAGE_SEQUENCE_KEYS.slice(0, 3), 'setupHit']),
    ).toBe(false);
    expect(isValidDamageSequence(null)).toBe(false);
  });

  it('falls back only corrupt fields and reports warnings', () => {
    const custom = {
      precedence: [...FINDING_KEYS].reverse(),
      damageSequence: [...DAMAGE_SEQUENCE_KEYS].reverse(),
    };
    expect(resolveSettings(custom)).toEqual({
      settings: custom,
      warning: undefined,
    });
    expect(resolveSettings(undefined)).toEqual({
      settings: DEFAULT_SETTINGS,
      warning: undefined,
    });
    expect(resolveSettings({})).toEqual({
      settings: DEFAULT_SETTINGS,
      warning: undefined,
    });

    const badPrecedence = resolveSettings({
      precedence: ['missedCover'],
      damageSequence: custom.damageSequence,
    });
    expect(badPrecedence.settings).toEqual({
      precedence: DEFAULT_PRECEDENCE,
      damageSequence: custom.damageSequence,
    });
    expect(badPrecedence.warning).toBe(
      'Finding precedence was invalid; defaults restored.',
    );

    const badSequence = resolveSettings({
      precedence: custom.precedence,
      damageSequence: ['setupHit'],
    });
    expect(badSequence.settings).toEqual({
      precedence: custom.precedence,
      damageSequence: DEFAULT_DAMAGE_SEQUENCE,
    });
    expect(badSequence.warning).toBe(
      'Damage-sequence order was invalid; defaults restored.',
    );

    const bothBad = resolveSettings({ precedence: 5, damageSequence: 'nope' });
    expect(bothBad.settings).toEqual(DEFAULT_SETTINGS);
    expect(bothBad.warning).toBe(
      'Finding precedence was invalid; defaults restored. Damage-sequence order was invalid; defaults restored.',
    );

    expect(resolveSettings('corrupt')).toEqual({
      settings: DEFAULT_SETTINGS,
      warning: undefined,
    });
  });

  it('recognizes canonical settings and resets without sharing arrays', () => {
    expect(isCanonicalSettings(DEFAULT_SETTINGS)).toBe(true);
    expect(
      isCanonicalSettings({
        precedence: [...FINDING_KEYS].reverse(),
        damageSequence: DEFAULT_DAMAGE_SEQUENCE,
      }),
    ).toBe(false);
    expect(
      isCanonicalSettings({
        precedence: DEFAULT_PRECEDENCE,
        damageSequence: [...DAMAGE_SEQUENCE_KEYS].reverse(),
      }),
    ).toBe(false);

    const reset = resetSettings();
    expect(reset).toEqual(DEFAULT_SETTINGS);
    reset.precedence.reverse();
    expect(DEFAULT_PRECEDENCE).toEqual(FINDING_KEYS);
  });

  it('picks the first present finding and damage-sequence key according to order', () => {
    expect(
      firstPresentFinding(
        ['damageSequence', 'repeatTiming', 'missedCover'],
        DEFAULT_PRECEDENCE,
      ),
    ).toBe('missedCover');
    expect(
      firstPresentFinding(
        ['repeatTiming', 'missedCover'],
        [...FINDING_KEYS].reverse(),
      ),
    ).toBe('repeatTiming');
    expect(firstPresentFinding([], DEFAULT_PRECEDENCE)).toBeUndefined();

    expect(
      orderDamageSequence(['castLock', 'debuff'], DEFAULT_DAMAGE_SEQUENCE),
    ).toBe('debuff');
    expect(
      orderDamageSequence(
        ['castLock', 'debuff'],
        [...DAMAGE_SEQUENCE_KEYS].reverse(),
      ),
    ).toBe('castLock');
    expect(orderDamageSequence([], DEFAULT_DAMAGE_SEQUENCE)).toBeUndefined();
  });

  it('stores a versioned settings snapshot', () => {
    const stored = toStoredSettings({
      precedence: [...FINDING_KEYS].reverse(),
      damageSequence: DEFAULT_DAMAGE_SEQUENCE,
    });
    expect(stored).toMatchObject({
      version: 1,
      precedence: [...FINDING_KEYS].reverse(),
      damageSequence: DEFAULT_DAMAGE_SEQUENCE,
    });
    expect(typeof stored.updatedAt).toBe('number');
  });
});
