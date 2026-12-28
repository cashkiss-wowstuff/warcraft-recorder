import { defensiveEvidenceAt } from './defensiveEvidence';
import { formatCueTime, formatShortSeconds } from './formatCue';
import type {
  CueRecap,
  CueRecapIncoming,
  CueRecapLeadUp,
  CueRecapLethal,
  DeathEvent,
  SurvivalKit,
  Timeline,
} from './types';

const LEAD_UP_WINDOW_SEC = 10;
const LEAD_UP_MAX_OBSERVATIONS = 4;
const INCOMING_WINDOW_SEC = 6;

const KIND_ORDER: Record<CueRecapLeadUp['kind'], number> = {
  damage: 0,
  heal: 1,
  'defensive-cast': 2,
  'defensive-aura': 3,
  debuff: 4,
};

type LeadUpCandidate = {
  ts: number;
  order: number;
  lead: CueRecapLeadUp;
};

export function percentOf(
  hp: number | undefined,
  maxHp: number | undefined,
): number | undefined {
  if (
    hp === undefined ||
    maxHp === undefined ||
    !Number.isFinite(hp) ||
    !Number.isFinite(maxHp) ||
    maxHp <= 0
  ) {
    return undefined;
  }
  return Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
}

function hpPhrase(
  beforePct: number | undefined,
  afterPct: number | undefined,
): string {
  if (beforePct !== undefined && afterPct !== undefined) {
    return `HP ${beforePct}% → ${afterPct}%`;
  }
  if (afterPct !== undefined) {
    return `HP ${afterPct}%`;
  }
  if (beforePct !== undefined) {
    return `HP ${beforePct}%`;
  }
  return '';
}

function buildLethal(death: DeathEvent): CueRecapLethal {
  const kb = death.killingBlow;
  if (!kb) {
    return {
      abilityName: 'Unlogged hit',
      timestamp: death.ts,
      at: death.at,
      observed: false,
      text: `No lethal hit was matched in the log · death at ${formatCueTime(death.at)}.`,
    };
  }
  const hpBefore =
    death.hpBefore ?? Math.max(0, kb.hpAfter + kb.amount - kb.overkill);
  const hpBeforePct = percentOf(hpBefore, kb.maxHp);
  const hpAfterPct = percentOf(kb.hpAfter, kb.maxHp);
  const overkill = kb.overkill > 0 ? `, ${kb.overkill} overkill` : '';
  const hp = hpPhrase(hpBeforePct, hpAfterPct);
  return {
    abilityId: kb.abilityId,
    abilityName: kb.abilityName,
    sourceName: kb.sourceName,
    timestamp: kb.ts,
    at: kb.at,
    amount: kb.amount,
    overkill: kb.overkill,
    hpBeforePct,
    hpAfterPct,
    observed: true,
    text: `${kb.abilityName} killed you at ${formatCueTime(kb.at)} · ${kb.amount} damage${overkill}${
      hp ? ` · ${hp}` : ''
    }.`,
  };
}

function buildLeadUp(
  timeline: Timeline,
  kit: SurvivalKit,
  death: DeathEvent,
): CueRecapLeadUp[] {
  const lethalTs = death.killingBlow?.ts ?? death.ts;
  const lethalAtSec = death.killingBlow?.at ?? death.at;
  const windowStart = lethalTs - LEAD_UP_WINDOW_SEC * 1000;
  const inWindow = (ts: number) => ts >= windowStart && ts < lethalTs;
  const defensiveIds = new Map<number, string>(
    kit.abilities.map((ability) => [ability.id, ability.name]),
  );

  const damage: LeadUpCandidate[] = timeline.damage
    .filter((hit) => hit.isOwn && hit.amount > 0 && inWindow(hit.ts))
    .map((hit) => {
      const beforePct = percentOf(hit.hpBefore, hit.maxHp);
      const afterPct = percentOf(hit.hpAfter, hit.maxHp);
      const hp = hpPhrase(beforePct, afterPct);
      return {
        ts: hit.ts,
        order: KIND_ORDER.damage,
        lead: {
          kind: 'damage',
          at: hit.at,
          beforeLethalSec: Math.max(0, lethalAtSec - hit.at),
          abilityId: hit.abilityId,
          abilityName: hit.abilityName,
          amount: hit.amount,
          hpBeforePct: beforePct,
          hpAfterPct: afterPct,
          certainty: 'observed',
          text: `${hit.abilityName} hit for ${hit.amount}${hp ? ` (${hp})` : ''}.`,
        },
      };
    });

  const heals: LeadUpCandidate[] = timeline.heals
    .filter(
      (heal) =>
        (heal.targetGuid === timeline.ownGuid || heal.isOwn) &&
        heal.amount > 0 &&
        inWindow(heal.ts),
    )
    .map((heal) => {
      const afterPct = percentOf(heal.hpAfter, heal.maxHp);
      const hp = afterPct !== undefined ? `HP ${afterPct}%` : '';
      return {
        ts: heal.ts,
        order: KIND_ORDER.heal,
        lead: {
          kind: 'heal',
          at: heal.at,
          beforeLethalSec: Math.max(0, lethalAtSec - heal.at),
          abilityId: heal.abilityId,
          abilityName: heal.abilityName,
          amount: heal.amount,
          hpAfterPct: afterPct,
          certainty: 'observed',
          text: `${heal.abilityName} healed ${heal.amount}${hp ? ` (${hp})` : ''}.`,
        },
      };
    });

  const ownSuccessCasts = timeline.casts
    .filter((cast) => cast.own && cast.kind === 'success' && inWindow(cast.ts))
    .sort((a, b) => a.ts - b.ts);

  const defensiveCasts: LeadUpCandidate[] = ownSuccessCasts
    .filter((cast) => defensiveIds.has(cast.abilityId))
    .map((cast) => {
      const name = defensiveIds.get(cast.abilityId) ?? cast.abilityName;
      return {
        ts: cast.ts,
        order: KIND_ORDER['defensive-cast'],
        lead: {
          kind: 'defensive-cast',
          at: cast.at,
          beforeLethalSec: Math.max(0, lethalAtSec - cast.at),
          abilityId: cast.abilityId,
          abilityName: name,
          certainty: 'observed',
          text: `Pressed ${name}.`,
        },
      };
    });

  const defensiveAuras: LeadUpCandidate[] = timeline.auras
    .filter(
      (aura) =>
        aura.targetGuid === timeline.ownGuid &&
        defensiveIds.has(aura.spellId) &&
        inWindow(aura.ts),
    )
    .filter((aura) => {
      if (!aura.applied) {
        return true;
      }
      // A cast and its immediate applied aura are one observed action.
      return !ownSuccessCasts.some(
        (cast) =>
          cast.abilityId === aura.spellId && Math.abs(cast.ts - aura.ts) <= 500,
      );
    })
    .map((aura) => {
      const name = defensiveIds.get(aura.spellId) ?? aura.abilityName;
      return {
        ts: aura.ts,
        order: KIND_ORDER['defensive-aura'],
        lead: {
          kind: 'defensive-aura',
          at: aura.at,
          beforeLethalSec: Math.max(0, lethalAtSec - aura.at),
          abilityId: aura.spellId,
          abilityName: name,
          certainty: 'observed',
          text: aura.applied
            ? `${name} became active (aura applied).`
            : `${name} ended (aura removed).`,
        },
      };
    });

  const debuffs: LeadUpCandidate[] = timeline.auras
    .filter(
      (aura) =>
        aura.targetGuid === timeline.ownGuid &&
        aura.applied &&
        aura.sourceGuid !== timeline.ownGuid &&
        !defensiveIds.has(aura.spellId) &&
        /debuff/i.test(aura.auraType) &&
        inWindow(aura.ts),
    )
    .map((aura) => ({
      ts: aura.ts,
      order: KIND_ORDER.debuff,
      lead: {
        kind: 'debuff',
        at: aura.at,
        beforeLethalSec: Math.max(0, lethalAtSec - aura.at),
        abilityId: aura.spellId,
        abilityName: aura.abilityName,
        certainty: 'observed',
        text: `${aura.abilityName} applied (debuff).`,
      },
    }));

  const selected: LeadUpCandidate[] = [];
  const add = (candidate: LeadUpCandidate | undefined) => {
    if (
      candidate &&
      selected.length < LEAD_UP_MAX_OBSERVATIONS &&
      !selected.includes(candidate)
    ) {
      selected.push(candidate);
    }
  };

  for (const candidate of defensiveCasts.slice(-2)) add(candidate);
  for (const candidate of defensiveAuras.slice(-2)) add(candidate);

  const reserveForDamage = damage.length > 0 ? 1 : 0;
  for (const candidate of [...heals].reverse()) {
    if (selected.length >= LEAD_UP_MAX_OBSERVATIONS - reserveForDamage) break;
    add(candidate);
  }
  for (const candidate of [...damage].reverse()) add(candidate);
  if (damage.length === 0) {
    for (const candidate of [...debuffs].reverse()) add(candidate);
  }

  return selected
    .sort((a, b) => a.ts - b.ts || a.order - b.order)
    .map((candidate) => ({
      ...candidate.lead,
      beforeLethalSec:
        Math.round(Math.max(0, lethalAtSec - candidate.lead.at) * 10) / 10,
    }));
}

function buildIncoming(
  timeline: Timeline,
  death: DeathEvent,
): CueRecapIncoming {
  const lethalTs = death.killingBlow?.ts ?? death.ts;
  const start = lethalTs - INCOMING_WINDOW_SEC * 1000;
  const hits = timeline.damage
    .filter((hit) => hit.isOwn && hit.ts >= start && hit.ts <= lethalTs)
    .sort((a, b) => a.ts - b.ts);
  const totalAmount = hits.reduce((sum, hit) => sum + hit.amount, 0);
  if (hits.length === 0) {
    return {
      windowSec: INCOMING_WINDOW_SEC,
      hitCount: 0,
      totalAmount: 0,
      abilities: [],
      text: `No incoming damage logged in the ${INCOMING_WINDOW_SEC}s before death.`,
    };
  }
  const byAbility = new Map<
    string,
    { name: string; count: number; total: number; firstTs: number }
  >();
  for (const hit of hits) {
    const key = `${hit.abilityId}:${hit.abilityName}`;
    const existing = byAbility.get(key);
    if (existing) {
      existing.count += 1;
      existing.total += hit.amount;
    } else {
      byAbility.set(key, {
        name: hit.abilityName,
        count: 1,
        total: hit.amount,
        firstTs: hit.ts,
      });
    }
  }
  const abilities = [...byAbility.values()].sort(
    (a, b) => b.count - a.count || b.total - a.total || a.firstTs - b.firstTs,
  );
  const top = abilities
    .slice(0, 3)
    .map((entry) =>
      entry.count > 1 ? `${entry.name} ×${entry.count}` : entry.name,
    );
  const more = abilities.length - top.length;
  const hitWord = hits.length === 1 ? 'hit' : 'hits';
  return {
    windowSec: INCOMING_WINDOW_SEC,
    hitCount: hits.length,
    totalAmount,
    abilities: abilities.map((entry) => entry.name),
    text: `Incoming in the ${INCOMING_WINDOW_SEC}s before death: ${hits.length} ${hitWord}, ${totalAmount} damage — ${top.join(
      ', ',
    )}${more > 0 ? `, +${more} more` : ''}.`,
  };
}

export function buildRecap(
  timeline: Timeline,
  kit: SurvivalKit,
  death: DeathEvent,
): CueRecap {
  const lethalTs = death.killingBlow?.ts ?? death.ts;
  const notes: string[] = [];
  if (!kit.complete) {
    notes.push(
      kit.reason
        ? `Defensive list incomplete: ${kit.reason}.`
        : 'Defensive list incomplete for this character.',
    );
  }
  if (kit.abilities.length === 0) {
    notes.push(
      'No validated personal defensives are configured for this character.',
    );
  }
  return {
    lethal: buildLethal(death),
    leadUp: buildLeadUp(timeline, kit, death),
    incoming: buildIncoming(timeline, death),
    defensiveStates: kit.abilities.map((ability) =>
      defensiveEvidenceAt(timeline, ability, lethalTs),
    ),
    notes,
  };
}

export function ownDeaths(timeline: Timeline): DeathEvent[] {
  return timeline.deaths
    .filter((death) => death.isOwn)
    .sort((a, b) => a.ts - b.ts);
}

export { formatShortSeconds };
