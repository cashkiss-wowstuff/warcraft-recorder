import { formatShortSeconds } from './formatCue';
import type { CueDefensiveState, SurvivalAbility, Timeline } from './types';

type AuraState = {
  active: boolean;
  lastAppliedTs?: number;
  lastRemovedTs?: number;
};

/** Last observed aura state for one personal spell on the player. */
export function auraStateAt(
  timeline: Timeline,
  abilityId: number,
  atMs: number,
): AuraState | undefined {
  const events = timeline.auras
    .filter(
      (aura) =>
        aura.targetGuid === timeline.ownGuid &&
        aura.spellId === abilityId &&
        aura.ts <= atMs,
    )
    .sort((a, b) => a.ts - b.ts);
  if (events.length === 0) {
    return undefined;
  }
  const state: AuraState = { active: false };
  for (const event of events) {
    state.active = event.applied;
    if (event.applied) {
      state.lastAppliedTs = event.ts;
    } else {
      state.lastRemovedTs = event.ts;
    }
  }
  return state;
}

function ownSuccessCasts(
  timeline: Timeline,
  abilityId: number,
  atMs: number,
): number[] {
  return timeline.casts
    .filter(
      (cast) =>
        cast.own &&
        cast.kind === 'success' &&
        cast.abilityId === abilityId &&
        cast.ts <= atMs,
    )
    .map((cast) => cast.ts)
    .sort((a, b) => a - b);
}

/**
 * Charge/cooldown estimate from observed casts only. Callers must not use this
 * when no cast was observed: the log window starts at an arbitrary cooldown
 * state, so an unobserved ability's readiness is unknown, not full.
 */
function estimateCooldownFromObservedCasts(
  timeline: Timeline,
  ability: SurvivalAbility,
  atMs: number,
  casts: number[],
): { state: 'available' } | { state: 'cooldown'; remainingSec: number } {
  const maxCharges = Math.max(1, ability.charges ?? 1);
  const cooldownMs = ability.cooldownSec * 1000;
  if (cooldownMs <= 0) {
    return { state: 'available' };
  }
  let available = maxCharges;
  let nextRecoverAt: number | undefined;

  const advance = (toMs: number) => {
    while (nextRecoverAt !== undefined && nextRecoverAt <= toMs) {
      if (available < maxCharges) {
        available += 1;
        if (available < maxCharges) {
          nextRecoverAt += cooldownMs;
        } else {
          nextRecoverAt = undefined;
        }
      } else {
        nextRecoverAt = undefined;
      }
    }
  };

  advance(timeline.windowStartMs);
  for (const ts of casts) {
    advance(ts);
    if (available > 0) {
      available -= 1;
      if (nextRecoverAt === undefined) {
        nextRecoverAt = ts + cooldownMs;
      }
    } else {
      // The log cannot cast an unavailable charge; advance recovery so an
      // edge sequence still converges deterministically.
      nextRecoverAt = (nextRecoverAt ?? ts) + cooldownMs;
    }
  }
  advance(atMs);

  if (available > 0) {
    return { state: 'available' };
  }
  return {
    state: 'cooldown',
    remainingSec: Math.max(
      0,
      Math.ceil(((nextRecoverAt ?? atMs) - atMs) / 1000),
    ),
  };
}

/**
 * Personal defensive state at one instant, distinguishing what the log
 * observed (aura / cast) from an estimate and from unknown readiness when the
 * bounded log window has no cast history for the ability.
 */
export function defensiveEvidenceAt(
  timeline: Timeline,
  ability: SurvivalAbility,
  atMs: number,
): CueDefensiveState {
  const aura = auraStateAt(timeline, ability.id, atMs);
  if (aura?.active) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      cooldownSec: ability.cooldownSec,
      state: 'active',
      certainty: 'observed',
      basis: 'aura',
      text: `${ability.name}: observed active (aura).`,
    };
  }

  const casts = ownSuccessCasts(timeline, ability.id, atMs);
  const lastCast = casts[casts.length - 1];
  const durationMs = Math.max(0, ability.durationSec) * 1000;

  if (lastCast !== undefined && durationMs > 0) {
    const removalAfterCast =
      aura?.lastRemovedTs !== undefined && aura.lastRemovedTs >= lastCast;
    const recentlyCast = atMs - lastCast < durationMs;
    if (!removalAfterCast && recentlyCast) {
      return {
        abilityId: ability.id,
        abilityName: ability.name,
        cooldownSec: ability.cooldownSec,
        state: 'active',
        certainty: 'estimated',
        basis: 'cast',
        text: `${ability.name}: estimated active (logged cast ${formatShortSeconds(
          (atMs - lastCast) / 1000,
        )} ago; no ending aura event).`,
      };
    }
  }

  if (casts.length > 0) {
    const estimated = estimateCooldownFromObservedCasts(
      timeline,
      ability,
      atMs,
      casts,
    );
    if (estimated.state === 'cooldown') {
      return {
        abilityId: ability.id,
        abilityName: ability.name,
        cooldownSec: ability.cooldownSec,
        state: 'cooldown',
        certainty: 'estimated',
        basis: 'observed-casts',
        remainingSec: estimated.remainingSec,
        text: `${ability.name}: estimated cooldown (~${formatShortSeconds(
          estimated.remainingSec,
        )} left).`,
      };
    }
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      cooldownSec: ability.cooldownSec,
      state: 'ready',
      certainty: 'estimated',
      basis: 'observed-casts',
      text: `${ability.name}: estimated ready (based on logged casts; pre-window history is not logged).`,
    };
  }

  if (aura) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      cooldownSec: ability.cooldownSec,
      state: 'unknown',
      certainty: 'unknown',
      basis: 'none',
      text: `${ability.name}: unknown (aura ended, but its cast is not in the log window).`,
    };
  }

  return {
    abilityId: ability.id,
    abilityName: ability.name,
    cooldownSec: ability.cooldownSec,
    state: 'unknown',
    certainty: 'unknown',
    basis: 'none',
    text: `${ability.name}: unknown (no cast or aura logged in the window).`,
  };
}
