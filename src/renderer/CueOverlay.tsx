import { useEffect, useId, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Play,
} from 'lucide-react';
import type { CueCard as CueCardData } from 'main/cues/types';
import { cueTitle } from 'main/cues/formatCue';
import CueCard from './CueCard';

interface IProps {
  cards: CueCardData[];
  videoAttached: boolean;
  selectedId?: string;
  /** True when the video surface is too narrow to keep the card open. */
  compact?: boolean;
  /** False while watching a different pull; the cue still refers to the latest pull. */
  isCuePull?: boolean;
  onSelectCard?: (card: CueCardData) => void;
  onJump: (card: CueCardData) => void;
}

const NAV_BUTTON =
  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-background text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-default disabled:opacity-35';

const ACTIONABLE_TOGGLE =
  'border-amber-400/80 bg-amber-400 text-slate-950 hover:bg-amber-300';
const QUIET_TOGGLE =
  'border-border bg-background text-foreground-lighter hover:bg-card hover:text-foreground';
const CUE_GLOW =
  'shadow-[0_0_0_1px_rgba(251,191,36,0.45),0_0_18px_4px_rgba(251,191,36,0.5)]';

const OPEN_TOGGLE =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-bl-md rounded-tr-lg border-0 border-s border-b px-3 text-[11px] font-semibold transition-colors';

function isActionableCue(card: CueCardData): boolean {
  return Boolean(card.recap?.nextAction);
}

const CueOverlay = ({
  cards,
  videoAttached,
  selectedId,
  compact = false,
  isCuePull = true,
  onSelectCard,
  onJump,
}: IProps) => {
  const titleId = useId();
  const [minimized, setMinimized] = useState(true);
  const [glowVisible, setGlowVisible] = useState(true);

  useEffect(() => {
    if (compact) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMinimized(true);
    }
  }, [compact]);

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
  const hasActionableInsight = cards.some(isActionableCue);
  const selectCard = (index: number) => {
    onSelectCard?.(cards[index]);
  };

  if (minimized) {
    return (
      <div className="absolute end-3 top-3 z-30" data-cue-overlay-toggle>
        <button
          type="button"
          data-cue-toggle
          data-actionable={hasActionableInsight ? 'true' : 'false'}
          aria-expanded="false"
          data-cue-glow={glowVisible ? 'true' : 'false'}
          onClick={() => {
            setGlowVisible(false);
            setMinimized(false);
          }}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[11px] font-semibold transition-colors ${
            hasActionableInsight ? ACTIONABLE_TOGGLE : QUIET_TOGGLE
          } ${glowVisible ? CUE_GLOW : ''}`}
        >
          <ChevronDown size={13} aria-hidden="true" />
          Show cue
        </button>
      </div>
    );
  }

  return (
    <aside
      className="absolute end-3 top-3 z-30 flex max-h-[calc(100%-1.5rem)] w-[30rem] min-w-[min(25rem,calc(100%-1.5rem))] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-lg bg-background shadow-2xl ring-1 ring-border"
      data-cue-overlay
      data-cue-overlay-actionable={hasActionableInsight ? 'true' : 'false'}
      aria-labelledby={titleId}
    >
      <header className="flex shrink-0 items-start gap-2">
        <div className="flex min-h-8 min-w-0 flex-1 items-center ps-4">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <h3
              id={titleId}
              className={`text-sm font-semibold leading-snug ${
                card.repeat ? 'text-red-300' : 'text-foreground-lighter'
              }`}
            >
              {cueTitle(card)}
            </h3>
            {card.repeat && (
              <span className="shrink-0 rounded bg-red-500/15 px-1.5 py-0.5 font-semibold text-red-400">
                Repeat
              </span>
            )}
          </div>
        </div>
        {cards.length > 1 && (
          <span className="inline-flex h-8 shrink-0 items-center gap-1 pe-2">
            <button
              type="button"
              aria-label="Previous death"
              disabled={activeIndex === 0}
              onClick={() => selectCard(activeIndex - 1)}
              className={NAV_BUTTON}
            >
              <ChevronLeft size={13} aria-hidden="true" />
            </button>
            <span className="w-8 text-center text-[10px] tabular-nums text-muted-foreground">
              {activeIndex + 1}/{cards.length}
            </span>
            <button
              type="button"
              aria-label="Next death"
              disabled={activeIndex === cards.length - 1}
              onClick={() => selectCard(activeIndex + 1)}
              className={NAV_BUTTON}
            >
              <ChevronRight size={13} aria-hidden="true" />
            </button>
          </span>
        )}
        <button
          type="button"
          data-cue-toggle
          data-actionable={hasActionableInsight ? 'true' : 'false'}
          aria-expanded="true"
          onClick={() => setMinimized(true)}
          title="Minimize cue"
          className={`${OPEN_TOGGLE} ${
            hasActionableInsight
              ? 'border-amber-300/60 bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300'
              : 'border-border bg-card text-foreground-lighter hover:bg-background hover:text-foreground'
          }`}
        >
          <Minus size={13} aria-hidden="true" />
          Hide cue
        </button>
      </header>

      <div className="cue-scrollbar min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-3 pt-2">
        {!isCuePull && (
          <p
            className="mb-2 rounded-md bg-sky-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-sky-200"
            data-cue-reference-notice
          >
            This cue is for the latest pull.
          </p>
        )}
        <CueCard
          card={card}
          videoAttached={videoAttached}
          variant="overlay"
          showJump={false}
          hideTitle
        />
      </div>

      <footer className="shrink-0 px-4 pb-4 pt-3">
        <button
          type="button"
          onClick={() => onJump(card)}
          disabled={!videoAttached}
          title={
            !videoAttached
              ? 'Video not attached yet'
              : isCuePull
                ? 'Jump to this death in the video'
                : 'Open the latest pull at this death'
          }
          className="inline-flex h-8 w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-45"
        >
          <Play size={12} aria-hidden="true" />
          {!videoAttached
            ? 'Video not attached yet'
            : isCuePull
              ? 'Jump to death'
              : 'Back to latest pull'}
        </button>
      </footer>
    </aside>
  );
};

export default CueOverlay;
