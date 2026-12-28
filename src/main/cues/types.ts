/**
 * Shared, serializable cue evidence types. Keep this module free of Electron
 * and filesystem imports so workers, renderer and tests can use it.
 */

import type { VideoCategory } from '../../types/VideoCategory';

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

/** How a fact on the recap was obtained from the log or its catalog. */
export type CueCertainty = 'observed' | 'estimated' | 'unknown';

export type CueCardFinding = 'recap' | 'timingCue' | 'watch';

export type CueSelfTestResult = {
  ok: boolean;
  message: string;
  cards: CueCard[];
};

export type CueRecapLethal = {
  abilityId?: number;
  abilityName: string;
  timestamp: number;
  at: number;
  sourceName?: string;
  amount?: number;
  overkill?: number;
  hpBefore?: number;
  hpAfter?: number;
  maxHp?: number;
  hpBeforePct?: number;
  hpAfterPct?: number;
  /** False when the death had no matched damaging hit. */
  observed: boolean;
  text: string;
};

export type CueRecapLeadUpKind =
  | 'damage'
  | 'heal'
  | 'defensive-cast'
  | 'defensive-aura'
  | 'debuff';

export type CueRecapLeadUp = {
  kind: CueRecapLeadUpKind;
  at: number;
  beforeLethalSec: number;
  abilityId?: number;
  abilityName: string;
  sourceName?: string;
  amount?: number;
  hpBeforePct?: number;
  hpAfterPct?: number;
  certainty: CueCertainty;
  text: string;
};

export type CueRecapIncoming = {
  windowSec: number;
  hitCount: number;
  totalAmount: number;
  abilities: string[];
  text: string;
};

export type CueRecapTimelineDamage = {
  at: number;
  abilityName: string;
  amount: number;
  hpBeforePct?: number;
  hpAfterPct?: number;
};

export type CueRecapTimelineDefensive = {
  abilityId: number;
  abilityName: string;
  pressedAt?: number;
  activeFrom?: number;
  activeTo?: number;
  activeCertainty?: CueCertainty;
};

export type CueRecapTimeline = {
  windowSec: number;
  startAt: number;
  endAt: number;
  damage: CueRecapTimelineDamage[];
  defensives: CueRecapTimelineDefensive[];
};

export type CueDefensiveState = {
  abilityId: number;
  abilityName: string;
  cooldownSec?: number;
  state: 'active' | 'ready' | 'cooldown' | 'unknown';
  certainty: CueCertainty;
  basis: 'aura' | 'cast' | 'observed-casts' | 'none';
  remainingSec?: number;
  text: string;
};

export type CueTimingEvidence = {
  abilityId: number;
  abilityName: string;
  /** Current pull: observed cast and the end of its observed/estimated coverage. */
  castAt: number;
  coverageEndAt: number;
  gapSec: number;
  coverageBasis: 'aura-removed' | 'cast-duration';
  /** Earlier retained pull that shows the same defensive covering the same hit. */
  earlierPullKey?: string;
  /** Chronological pull number within the locally retained encounter history. */
  earlierPullNumber?: number;
  /** How many retained pulls ago that earlier pull was. */
  earlierPullsAgo?: number;
  earlierPullStart: number;
  occurrenceStartAt: number;
  occurrenceEndAt: number;
  occurrenceDamage: number;
  occurrenceHpBeforePct?: number;
  samePhase: boolean;
  sameSpec: boolean;
  /** Earlier pull: how long the defensive was active around the matched hit. */
  earlierCoverageBeforeHitSec?: number;
  earlierCoverageAfterHitSec?: number;
  earlierCoverageCertainty?: 'observed' | 'estimated';
};

export type CueNextAction = {
  kind: 'delayDefensive';
  abilityId: number;
  abilityName: string;
  shiftSec: number;
  /** Short suggestion used in the card summary. */
  shortText: string;
  /** Full suggestion shown under the recap facts. */
  text: string;
  evidence: CueTimingEvidence;
};

export type CueRecapDebuff = {
  abilityId: number;
  abilityName: string;
  sourceName?: string;
  selfApplied?: boolean;
  appliedAt?: number;
  removedAt?: number;
};

export type CueRecap = {
  lethal: CueRecapLethal;
  /** Chronological observed lead-up facts, at most a few. */
  leadUp: CueRecapLeadUp[];
  /** Structured lanes for the visual before-lethal-hit timeline. */
  timeline: CueRecapTimeline;
  incoming: CueRecapIncoming;
  /** Personal defensive states with explicit certainty; all kit abilities. */
  defensiveStates: CueDefensiveState[];
  /** Active debuffs and debuffs that ended just before the lethal hit. */
  debuffs: CueRecapDebuff[];
  /** Missing catalog/history notes; never a substitute recommendation. */
  notes: string[];
  nextAction?: CueNextAction;
};

export type CueCard = {
  /** Unique per own death. */
  id: string;
  deathKey: string;
  timestamp: number;
  guid: string;
  isOwn: true;
  /** One-line recap summary, with the timing suggestion when one is supported. */
  primary: string;
  finding: CueCardFinding;
  findingLabel: string;
  repeat: boolean;
  repeatCallout?: string;
  killingBlowId?: number;
  killingBlowName?: string;
  /** Absent on watch cards built when the combat log is unavailable. */
  recap?: CueRecap;
  fallback: boolean;
  watch: boolean;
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

export type CharacterProfile = {
  version: 1;
  playerGuid: string;
  characterName?: string;
  race: string;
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
