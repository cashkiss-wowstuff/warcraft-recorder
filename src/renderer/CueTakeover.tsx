import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CueCard as CueCardData } from 'main/cues/types';
import CueCard from './CueCard';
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
  'inline-flex h-6 w-6 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-default disabled:opacity-35';

const CueTakeover = ({
  cards,
  bossName,
  videoAttached,
  onJump,
  onFeedback,
  onDismiss,
}: IProps) => {
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const spellInfos = useCueSpellInfos(cards);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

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

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Next pull cue"
      data-cue-takeover
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
    >
      <div className="w-full max-w-xl">
        <div className="mb-2 flex items-center justify-between gap-3 px-1 text-[11px] text-zinc-200">
          <span className="font-semibold uppercase tracking-[0.14em]">
            Next pull cue · {bossName}
          </span>
          {cards.length > 1 && (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous cue"
                disabled={activeIndex === 0}
                onClick={() => setSelectedId(cards[activeIndex - 1].id)}
                className={NAV_BUTTON}
              >
                <ChevronLeft size={13} />
              </button>
              <span className="tabular-nums">
                {activeIndex + 1}/{cards.length}
              </span>
              <button
                type="button"
                aria-label="Next cue"
                disabled={activeIndex === cards.length - 1}
                onClick={() => setSelectedId(cards[activeIndex + 1].id)}
                className={NAV_BUTTON}
              >
                <ChevronRight size={13} />
              </button>
            </span>
          )}
        </div>
        <CueCard
          card={card}
          videoAttached={videoAttached}
          spellInfos={spellInfos}
          onJump={onJump}
          onFeedback={onFeedback}
          onDismiss={onDismiss}
          size="takeover"
        />
      </div>
    </div>,
    document.body,
  );
};

export default CueTakeover;
