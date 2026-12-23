import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Play,
  Search,
  X,
} from 'lucide-react';
import type { CueCard as CueCardData } from 'main/cues/types';
import CueCard from './CueCard';
import CueDefensiveBucket from './CueDefensiveBucket';
import useCueSpellInfos from './useCueSpellInfos';

interface IProps {
  cards: CueCardData[];
  bossName: string;
  videoAttached: boolean;
  onJump: (card: CueCardData) => void;
  onFeedback?: (card: CueCardData) => Promise<void>;
  onDismiss: () => void;
}

const NAV_BUTTON =
  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-default disabled:opacity-35';

const CueRail = ({
  cards,
  bossName,
  videoAttached,
  onJump,
  onFeedback,
  onDismiss,
}: IProps) => {
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const spellInfos = useCueSpellInfos(cards);

  if (cards.length === 0) {
    return null;
  }

  let activeIndex = selectedId
    ? cards.findIndex((candidate) => candidate.id === selectedId)
    : cards.length - 1;
  if (activeIndex < 0) {
    activeIndex = cards.length - 1;
  }
  const card = cards[activeIndex];
  const repeat = card.repeat;
  const detailsOpen = detailsId === card.id;
  const selectCard = (index: number) => {
    setDetailsId(null);
    setSelectedId(cards[index].id);
  };

  return (
    <div className="relative z-20 shrink-0" data-cue-rail>
      <div
        className={`flex h-10 items-center overflow-x-auto border-t whitespace-nowrap ${
          repeat ? 'border-red-500/50 bg-red-950/25' : 'border-border bg-card'
        }`}
      >
        <div className="flex min-w-max items-center gap-2 px-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 font-semibold uppercase tracking-wide ${
              repeat ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            <AlertTriangle size={11} />
            {card.findingLabel}
          </span>
          {repeat && (
            <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-400">
              Repeat
            </span>
          )}
          <span className="text-muted-foreground">
            {bossName} ·{' '}
            {card.timestamp >= 0 ? formatRailTime(card.timestamp) : ''}
          </span>
          <span className="max-w-[28rem] truncate font-medium text-foreground-lighter">
            {card.primary}
          </span>
          <CueDefensiveBucket
            abilities={card.availableDefensives ?? []}
            spellInfos={spellInfos}
            variant="rail"
          />
          {cards.length > 1 && (
            <span className="ml-1 inline-flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Previous cue"
                disabled={activeIndex === 0}
                onClick={() => selectCard(activeIndex - 1)}
                className={NAV_BUTTON}
              >
                <ChevronLeft size={13} />
              </button>
              <span className="tabular-nums text-[10px] text-muted-foreground">
                {activeIndex + 1}/{cards.length}
              </span>
              <button
                type="button"
                aria-label="Next cue"
                disabled={activeIndex === cards.length - 1}
                onClick={() => selectCard(activeIndex + 1)}
                className={NAV_BUTTON}
              >
                <ChevronRight size={13} />
              </button>
            </span>
          )}
          <button
            type="button"
            onClick={() => setDetailsId(detailsOpen ? null : card.id)}
            aria-expanded={detailsOpen}
            className="ml-auto inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <Search size={11} />
            Details
          </button>
          <button
            type="button"
            onClick={() => onJump(card)}
            disabled={!videoAttached}
            title={
              videoAttached
                ? 'Jump to this death in the video'
                : 'Video still processing — jump unlocks when it attaches'
            }
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded bg-primary px-2 text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-45"
          >
            <Play size={10} />
            {videoAttached ? 'Jump to death' : 'Video processing'}
          </button>
          <button
            type="button"
            aria-label="Dismiss cue rail"
            title="Hide this cue until the next pull"
            onClick={onDismiss}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {detailsOpen && (
        <div className="absolute left-2 top-full z-40 mt-1 w-[min(38rem,calc(100vw-2rem))] rounded-md border border-border bg-popover p-1.5 shadow-2xl">
          <CueCard
            card={card}
            videoAttached={videoAttached}
            spellInfos={spellInfos}
            onFeedback={onFeedback}
            showJump={false}
          />
        </div>
      )}
    </div>
  );
};

function formatRailTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

export default CueRail;
