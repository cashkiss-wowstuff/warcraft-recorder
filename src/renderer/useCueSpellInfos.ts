import { useEffect, useState } from 'react';
import type { CueCard } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import { loadSpellInfos } from './spellInfoClient';

const EMPTY: Record<string, SpellInfo> = {};

export default function useCueSpellInfos(
  cards: CueCard[] | undefined,
): Record<string, SpellInfo> {
  const key = [
    ...new Set(
      (cards ?? []).flatMap((card) => [
        ...(card.recap?.defensiveStates ?? []).map((state) => state.abilityId),
        ...(card.recap?.timeline?.defensives ?? []).map(
          (entry) => entry.abilityId,
        ),
        ...(card.recap?.debuffs ?? []).map((debuff) => debuff.abilityId),
        ...(card.recap?.nextAction ? [card.recap.nextAction.abilityId] : []),
      ]),
    ),
  ]
    .filter((id) => id > 0)
    .sort((a, b) => a - b)
    .join(',');
  const [result, setResult] = useState<{
    key: string;
    spells: Record<string, SpellInfo>;
  }>();

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(',').map(Number) : [];
    if (ids.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResult({ key, spells: EMPTY });
      return () => {
        cancelled = true;
      };
    }
    loadSpellInfos(ids)
      .then((spells) => {
        if (!cancelled) {
          setResult({ key, spells });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ key, spells: EMPTY });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return result?.key === key ? result.spells : EMPTY;
}
