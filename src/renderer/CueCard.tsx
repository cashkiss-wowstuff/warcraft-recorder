import { useState } from 'react';
import { AlertTriangle, Play, ThumbsDown, X } from 'lucide-react';
import type { CueCard as CueCardData } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import CueDefensiveBucket from './CueDefensiveBucket';
import useCueSpellInfos from './useCueSpellInfos';

const formatTime = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
};

interface IProps {
  card: CueCardData;
  videoAttached: boolean;
  spellInfos?: Record<string, SpellInfo>;
  onJump?: (card: CueCardData) => void;
  onFeedback?: (card: CueCardData) => Promise<void>;
  onDismiss?: () => void;
  size?: 'inline' | 'takeover';
  showJump?: boolean;
}

const CueCard = ({
  card,
  videoAttached,
  spellInfos,
  onJump,
  onFeedback,
  onDismiss,
  size = 'inline',
  showJump = true,
}: IProps) => {
  const fetchedSpellInfos = useCueSpellInfos(spellInfos ? undefined : [card]);
  const resolvedSpellInfos = spellInfos ?? fetchedSpellInfos;
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const takeover = size === 'takeover';

  const repeatClasses = card.repeat
    ? 'border-red-500/60 bg-red-500/[0.06]'
    : 'border-border bg-background';
  const accent = card.repeat ? 'text-red-300' : 'text-foreground';

  const submitFeedback = async () => {
    if (!onFeedback || feedbackPending || feedbackSent) {
      return;
    }
    setFeedbackPending(true);
    try {
      await onFeedback(card);
      setFeedbackSent(true);
    } catch {
      // The App surfaces the failure toast and keeps the button retryable.
    } finally {
      setFeedbackPending(false);
    }
  };

  return (
    <article
      className={`rounded-md border ${repeatClasses} ${takeover ? 'p-5 shadow-2xl' : 'p-3'}`}
      data-cue-card={card.id}
      data-repeat={card.repeat ? 'true' : 'false'}
      data-cue-size={size}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide text-muted-foreground">
              <AlertTriangle size={12} />
              {card.findingLabel}
            </span>
            {card.repeat && (
              <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-red-400">
                Repeat
              </span>
            )}
            <span className="text-muted-foreground">
              {formatTime(card.timestamp)}
            </span>
          </div>
          <p
            className={`mt-2 leading-snug ${accent} ${takeover ? 'text-[17px]' : 'text-[13px]'}`}
          >
            {card.primary}
          </p>
          {card.repeatCallout && card.primary !== card.repeatCallout && (
            <p className="mt-1.5 text-[12px] text-red-400">
              {card.repeatCallout}
            </p>
          )}
          {card.planGap && (
            <p className="mt-1.5 text-[12px] text-amber-400">
              {card.planGap.startsWith('Plan gap:')
                ? card.planGap
                : `Plan gap: ${card.planGap}`}
            </p>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss cue card"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <CueDefensiveBucket
        abilities={card.availableDefensives ?? []}
        spellInfos={resolvedSpellInfos}
        variant="full"
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {showJump && (
          <button
            type="button"
            onClick={() => onJump?.(card)}
            disabled={!videoAttached || !onJump}
            title={
              videoAttached
                ? 'Jump to this death in the video'
                : 'Video not attached yet'
            }
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded bg-primary px-2.5 text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-45"
          >
            <Play size={11} />
            {videoAttached ? 'Jump to death' : 'Video not attached yet'}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex h-7 items-center rounded border border-border px-2.5 text-[11px] font-medium text-foreground-lighter transition-colors hover:border-card hover:bg-card hover:text-popover-foreground"
          >
            Dismiss
          </button>
        )}
        {onFeedback && (
          <button
            type="button"
            onClick={submitFeedback}
            disabled={feedbackPending || feedbackSent}
            title="Tell the cue this advice was way off"
            className="ml-auto inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-default disabled:opacity-60"
          >
            <ThumbsDown size={11} />
            {feedbackSent
              ? 'Feedback saved'
              : feedbackPending
                ? 'Saving...'
                : 'This was not helpful'}
          </button>
        )}
      </div>
    </article>
  );
};

export default CueCard;
