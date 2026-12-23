import {
  DAMAGE_SEQUENCE_KEYS,
  FINDING_KEYS,
  type CueSettings,
  type DamageSequenceKey,
  type FindingKey,
  type CueStoreSettingsFile,
} from './types';

export const DEFAULT_PRECEDENCE: FindingKey[] = [...FINDING_KEYS];

export const DEFAULT_DAMAGE_SEQUENCE: DamageSequenceKey[] = [
  ...DAMAGE_SEQUENCE_KEYS,
];

export const DEFAULT_SETTINGS: CueSettings = {
  precedence: [...DEFAULT_PRECEDENCE],
  damageSequence: [...DEFAULT_DAMAGE_SEQUENCE],
};

function isFindingKey(value: unknown): value is FindingKey {
  return (
    typeof value === 'string' &&
    (FINDING_KEYS as readonly string[]).includes(value)
  );
}

function isDamageSequenceKey(value: unknown): value is DamageSequenceKey {
  return (
    typeof value === 'string' &&
    (DAMAGE_SEQUENCE_KEYS as readonly string[]).includes(value)
  );
}

export function isValidPrecedence(value: unknown): value is FindingKey[] {
  return (
    Array.isArray(value) &&
    value.length === FINDING_KEYS.length &&
    value.every(isFindingKey) &&
    new Set(value).size === FINDING_KEYS.length
  );
}

export function isValidDamageSequence(
  value: unknown,
): value is DamageSequenceKey[] {
  return (
    Array.isArray(value) &&
    value.length === DAMAGE_SEQUENCE_KEYS.length &&
    value.every(isDamageSequenceKey) &&
    new Set(value).size === DAMAGE_SEQUENCE_KEYS.length
  );
}

export type SettingsResolution = {
  settings: CueSettings;
  warning?: string;
};

/** Validate both permutations; any corrupt/missing field falls back to defaults. */
export function resolveSettings(value: unknown): SettingsResolution {
  const warnings: string[] = [];
  const raw =
    value && typeof value === 'object' ? (value as Partial<CueSettings>) : {};
  let precedence = [...DEFAULT_PRECEDENCE];
  let damageSequence = [...DEFAULT_DAMAGE_SEQUENCE];

  if (isValidPrecedence(raw.precedence)) {
    precedence = [...raw.precedence];
  } else if (raw.precedence !== undefined) {
    warnings.push('Finding precedence was invalid; defaults restored.');
  }

  if (isValidDamageSequence(raw.damageSequence)) {
    damageSequence = [...raw.damageSequence];
  } else if (raw.damageSequence !== undefined) {
    warnings.push('Damage-sequence order was invalid; defaults restored.');
  }

  return {
    settings: { precedence, damageSequence },
    warning: warnings.length ? warnings.join(' ') : undefined,
  };
}

export function isCanonicalSettings(settings: CueSettings): boolean {
  return (
    settings.precedence.join('|') === DEFAULT_PRECEDENCE.join('|') &&
    settings.damageSequence.join('|') === DEFAULT_DAMAGE_SEQUENCE.join('|')
  );
}

export function resetSettings(): CueSettings {
  return {
    precedence: [...DEFAULT_PRECEDENCE],
    damageSequence: [...DEFAULT_DAMAGE_SEQUENCE],
  };
}

export function toStoredSettings(settings: CueSettings): CueStoreSettingsFile {
  return {
    version: 1,
    precedence: [...settings.precedence],
    damageSequence: [...settings.damageSequence],
    updatedAt: Date.now(),
  };
}

export function firstPresentFinding(
  findings: Iterable<FindingKey>,
  precedence: FindingKey[],
): FindingKey | undefined {
  const present = new Set(findings);
  return precedence.find((key) => present.has(key));
}

export function orderDamageSequence(
  keys: Iterable<DamageSequenceKey>,
  order: DamageSequenceKey[],
): DamageSequenceKey | undefined {
  const present = new Set(keys);
  return order.find((key) => present.has(key));
}
