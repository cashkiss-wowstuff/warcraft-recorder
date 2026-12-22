import {
  AlertTriangle,
  ArrowRight,
  Play,
  ShieldCheck,
  Swords,
} from 'lucide-react';
import type { CueCard as CueCardData } from 'main/cues/types';

const formatTime = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
};

interface IProps {
  card: CueCardData;
  videoAttached: boolean;
  onJump?: (card: CueCardData) => void;
}

const CueCard = ({ card, videoAttached, onJump }: IProps) => {
  const repeatClasses = card.repeat
    ? 'border-red-500/60 bg-red-500/[0.06]'
    : 'border-border bg-background';
  const accent = card.repeat ? 'text-red-400' : 'text-foreground';

  return (
    <article
      className={`rounded-md border p-3 ${repeatClasses}`}
      data-cue-card={card.id}
      data-repeat={card.repeat ? 'true' : 'false'}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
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
          <p className={`mt-1.5 text-[13px] leading-snug ${accent}`}>
            {card.primary}
          </p>
          {card.repeatCallout && card.primary !== card.repeatCallout && (
            <p className="mt-1 text-[11px] text-red-400">
              {card.repeatCallout}
            </p>
          )}
          {card.planGap && (
            <p className="mt-1 text-[11px] text-amber-400">
              {card.planGap.startsWith('Plan gap:')
                ? card.planGap
                : `Plan gap: ${card.planGap}`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onJump?.(card)}
          disabled={!videoAttached || !onJump}
          title={
            videoAttached
              ? 'Jump to this death in the video'
              : 'Video not attached yet'
          }
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-border px-2 text-[11px] font-medium text-foreground-lighter transition-colors hover:border-card hover:bg-card hover:text-popover-foreground disabled:cursor-default disabled:opacity-45"
        >
          <Play size={11} />
          {videoAttached ? 'Jump to death' : 'Video not attached yet'}
        </button>
      </div>

      {(card.defaultButton || card.backupButton) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
          {card.defaultButton && (
            <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
              <ShieldCheck size={11} />
              Default: {card.defaultButton.name}
            </span>
          )}
          {card.backupButton && (
            <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-foreground-lighter">
              <Swords size={11} />
              Backup: {card.backupButton.name}
            </span>
          )}
          <ArrowRight size={11} className="text-muted-foreground" />
          <span className="text-muted-foreground">
            one cue for the next pull
          </span>
        </div>
      )}
    </article>
  );
};

export default CueCard;
