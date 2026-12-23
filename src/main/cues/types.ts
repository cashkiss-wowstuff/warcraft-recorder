/**
 * Shared, serializable cue evidence types. Keep this module free of Electron
 * and filesystem imports so workers, renderer and tests can use it.
 */

import type { VideoCategory } from '../../types/VideoCategory';

export const FINDING_KEYS = [
  'missedCover',
  'cooldownSpentTooEarly',
  'insufficientCover',
  'repeatTiming',
  'damageSequence',
] as const;

export type FindingKey = (typeof FINDING_KEYS)[number];

export const DAMAGE_SEQUENCE_KEYS = [
  'setupHit',
  'lowHp',
  'debuff',
  'castLock',
] as const;

export type DamageSequenceKey = (typeof DAMAGE_SEQUENCE_KEYS)[number];

export type SurvivalSource =
  | 'spec'
  | 'racial'
  | 'trinket'
  | 'healthstone'
  | 'healingPotion';

export type SurvivalAbilityKind =
  | 'defensive'
  | 'selfHeal'
  | 'immunity'
  | 'absorb';

export type SurvivalAbility = {
  id: number;
  name: string;
  cooldownSec: number;
  charges?: number;
  durationSec: number;
  kind: SurvivalAbilityKind;
  source: SurvivalSource;
  validated: boolean;
  coverCapable: boolean;
  sourceItemId?: number;
};

export type RaceDefinition = {
  name: string;
  abilities: SurvivalAbility[];
};

export type SurvivalKit = {
  specId?: number;
  race?: string;
  abilities: SurvivalAbility[];
  complete: boolean;
  reason?: string;
};

export type PullIdentity = {
  playerGuid: string;
  encounterId: number;
  difficultyId: number;
  /** WCR activity/video metadata start epoch ms (second precision). */
  start: number;
  encounterName?: string;
  playerName?: string;
  specId?: number;
  characterName?: string;
};

export type DamageHit = {
  ts: number;
  /** Seconds from pull start. */
  at: number;
  sourceGuid: string;
  sourceName: string;
  abilityId: number;
  abilityName: string;
  amount: number;
  overkill: number;
  hpAfter: number;
  hpBefore?: number;
  maxHp: number;
  targetGuid: string;
  targetName: string;
  isOwn: boolean;
};

export type HealHit = {
  ts: number;
  at: number;
  sourceGuid: string;
  sourceName: string;
  targetGuid: string;
  abilityId: number;
  abilityName: string;
  amount: number;
  overheal: number;
  hpAfter: number;
  maxHp: number;
  isOwn: boolean;
};

export type AuraEvent = {
  ts: number;
  at: number;
  spellId: number;
  abilityName: string;
  auraType: string;
  applied: boolean;
  sourceGuid: string;
  sourceName: string;
  targetGuid: string;
  targetName: string;
  amount?: number;
};

export type CastEvent = {
  ts: number;
  at: number;
  abilityId: number;
  abilityName: string;
  kind: 'start' | 'success' | 'channel' | 'interrupt';
  own: boolean;
  sourceGuid: string;
  sourceName: string;
};

export type AbsorbEvent = {
  ts: number;
  at: number;
  sourceGuid: string;
  sourceName: string;
  abilityId: number;
  abilityName: string;
  amount: number;
  hpAfter: number;
  maxHp: number;
  isOwn: boolean;
};

export type MissEvent = {
  ts: number;
  at: number;
  sourceGuid: string;
  sourceName: string;
  abilityId: number;
  abilityName: string;
  missType: string;
  targetGuid: string;
  isOwn: boolean;
};

export type KillingBlow = {
  abilityId: number;
  abilityName: string;
  amount: number;
  overkill: number;
  hpAfter: number;
  maxHp: number;
  sourceGuid: string;
  sourceName: string;
  ts: number;
  at: number;
};

export type DeathEvent = {
  ts: number;
  at: number;
  guid: string;
  name: string;
  isOwn: boolean;
  killingBlow?: KillingBlow;
  hpBefore?: number;
  maxHp?: number;
};

export type Occurrence = {
  key: string;
  spellId: number;
  abilityName: string;
  sourceGuid: string;
  sourceName: string;
  startAt: number;
  endAt: number;
  ticks: DamageHit[];
  /** True when one cast/application and its own ticks fit a 5s burst. */
  burst: boolean;
  /** True for longer periodic effects that are kept as background. */
  background: boolean;
};

export type Timeline = {
  identity: PullIdentity;
  windowStartMs: number;
  windowEndMs: number;
  ownGuid: string;
  ownName?: string;
  specId?: number;
  equippedItemIds: number[];
  damage: DamageHit[];
  heals: HealHit[];
  absorbs: AbsorbEvent[];
  misses: MissEvent[];
  auras: AuraEvent[];
  casts: CastEvent[];
  deaths: DeathEvent[];
  occurrences: Occurrence[];
  error?: string;
};

export type PlanReminder = {
  timeSec: number;
  phase?: number;
  tag: string;
  spellId?: number;
  raw: string;
};

export type PriorityEntry = {
  raw: string;
  kind: 'id' | 'name';
  value: string | number;
};

export type PlanInputs = {
  nsrtText: string;
  priorityText: string;
  reminders: PlanReminder[];
  priority: PriorityEntry[];
};

export type CueSettings = {
  precedence: FindingKey[];
  damageSequence: DamageSequenceKey[];
};

export type CueSelfTestResult = {
  ok: boolean;
  message: string;
  cards: CueCard[];
};

export type CueButton = {
  id: number;
  name: string;
  cooldownSec: number;
};

export type CueCard = {
  /** Unique per own death. */
  id: string;
  deathKey: string;
  timestamp: number;
  guid: string;
  isOwn: true;
  primary: string;
  finding: FindingKey | 'watch';
  findingLabel: string;
  repeat: boolean;
  repeatCallout?: string;
  planGap?: string;
  killingBlowId?: number;
  killingBlowName?: string;
  /** Every validated personal defensive that was ready at the death. */
  availableDefensives: CueButton[];
  defaultButton?: CueButton;
  backupButton?: CueButton;
  fallback: boolean;
  watch: boolean;
};

export type CueFeedbackPattern = {
  playerGuid: string;
  encounterId: number;
  difficultyId: number;
  killingBlowId: number;
  killingBlowName: string;
  finding: FindingKey | 'watch';
};

export type CueFeedbackEntry = CueFeedbackPattern & {
  createdAt: number;
};

export type CueFeedbackFile = {
  version: 1;
  entries: CueFeedbackEntry[];
  updatedAt: number;
};

export type CueFeedbackResult = {
  ok: boolean;
  error?: string;
};

export type LogStatus = 'complete' | 'unavailable';

export type KnownOwnDeath = {
  guid: string;
  name?: string;
  timestamp: number;
};

export type PullRecord = {
  version: 1;
  identity: PullIdentity;
  pullKey: string;
  timeline: Timeline;
  logStatus: LogStatus;
  knownOwnDeaths: KnownOwnDeath[];
  logFile?: string;
  videoName?: string;
  videoCategory?: VideoCategory;
  attachedAt?: number;
  capturedAt: number;
  updatedAt: number;
};

export type PullSummary = {
  identity: PullIdentity;
  pullKey: string;
  logStatus: LogStatus;
  ownDeaths: number;
  videoName?: string;
  videoCategory?: VideoCategory;
  start: number;
};

export type LatestPullResponse = {
  record?: PullRecord;
  cards: CueCard[];
  videoName?: string;
  warning?: string;
};

export type PlanScope = {
  playerGuid: string;
  encounterId: number;
  difficultyId: number;
};

export type StoredPlan = PlanScope & {
  version: 1;
  nsrtText: string;
  priorityText: string;
  updatedAt: number;
};

export type CharacterProfile = {
  version: 1;
  playerGuid: string;
  characterName?: string;
  race: string;
  updatedAt: number;
};

export type CueStoreSettingsFile = CueSettings & {
  version: 1;
  updatedAt: number;
};

export type AttachVideoResult = {
  attached: boolean;
  pullKey?: string;
};

export type CueParseRequest = {
  logFile: string;
  identity: PullIdentity;
  window: { windowStartMs: number; windowEndMs: number };
  ownGuid: string;
  ownName?: string;
  specId?: number;
  equippedItemIds?: number[];
};

export type CueParseResponse =
  | { ok: true; timeline: Timeline }
  | { ok: false; error: string };
