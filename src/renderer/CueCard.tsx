import { AlertTriangle, ArrowRight, Play, X } from 'lucide-react';
import type { CueCard as CueCardData, CueRecap } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import CueDefensiveBucket from './CueDefensiveBucket';
import CueRecapTimeline from './CueRecapTimeline';
import {
  formatCompactAmount,
  formatCueTime,
  formatShortSeconds,
} from 'main/cues/formatCue';
import useCueSpellInfos from './useCueSpellInfos';

interface IProps {
  card: CueCardData;
  videoAttached: boolean;
  spellInfos?: Record<string, SpellInfo>;
  onJump?: (card: CueCardData) => void;
  onDismiss?: () => void;
  size?: 'inline' | 'takeover';
  showJump?: boolean;
}

function NextCueSections({
  recap,
  spellInfos,
}: {
  recap: CueRecap;
  spellInfos: Record<string, SpellInfo>;
}) {
  const action = recap.nextAction;
  const delayedCastAt = action
    ? action.evidence.castAt + action.shiftSec
    : undefined;
  const hpBeforePct = recap.lethal.hpBeforePct;

  return (
    <div className="flex flex-col gap-2.5">
      <CueRecapTimeline
        timeline={recap.timeline}
        incoming={recap.incoming}
        spellInfos={spellInfos}
      />

      {recap.notes.length > 0 && (
        <ul className="flex flex-col gap-0.5">
          {recap.notes.map((note) => (
            <li
              key={note}
              className="text-[11px] leading-snug text-amber-300/90"
              data-recap-note
            >
              {note}
            </li>
          ))}
        </ul>
      )}

      {action && delayedCastAt !== undefined && (
        <div className="flex flex-col gap-2">
          <section
            className="rounded border border-amber-500/30 bg-amber-500/[0.04] p-2.5"
            aria-label="Next pull cue"
            data-next-action={action.kind}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-amber-300">
              <ArrowRight size={11} />
              Next pull cue
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-medium">
                {action.shortText}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-snug text-foreground-lighter">
              {action.text}
            </p>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
              {action.evidence.coverageBasis === 'aura-removed'
                ? 'Aura ended'
                : 'Estimated end'}{' '}
              {formatShortSeconds(action.evidence.gapSec)} before{' '}
              {recap.lethal.abilityName}
              {hpBeforePct !== undefined ? ` at HP ${hpBeforePct}%` : ''}.
            </p>
          </section>

          <section
            className="rounded border border-border bg-background/40 p-2.5"
            aria-label="Earlier pull comparison"
            data-earlier-comparison
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <h4 className="text-[10px] font-semibold text-muted-foreground">
                Earlier pull · observed
              </h4>
              <span className="text-[10px] text-muted-foreground">
                {formatCueTime(action.evidence.occurrenceStartAt)} ·{' '}
                {action.evidence.samePhase ? 'same phase' : 'different phase'} ·{' '}
                {action.evidence.sameSpec ? 'same spec' : 'spec unknown'}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-snug text-foreground-lighter">
              {action.abilityName} was active for the same hit:{' '}
              {formatCompactAmount(action.evidence.occurrenceDamage)} damage
              {action.evidence.occurrenceHpBeforePct !== undefined
                ? `, HP ${action.evidence.occurrenceHpBeforePct}%`
                : ''}
              .
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

function cueTitle(card: CueCardData): string {
  const lethal = card.recap?.lethal;
  if (!lethal) {
    return card.primary;
  }
  if (lethal.observed) {
    const amount =
      lethal.amount !== undefined
        ? ` (-${formatCompactAmount(lethal.amount)})`
        : '';
    return `You were killed by ${lethal.abilityName}${amount}`;
  }
  return `You died at ${formatCueTime(lethal.at)}`;
}

const CueCard = ({
  card,
  videoAttached,
  spellInfos,
  onJump,
  onDismiss,
  size = 'inline',
  showJump = true,
}: IProps) => {
  const fetchedSpellInfos = useCueSpellInfos(spellInfos ? undefined : [card]);
  const resolvedSpellInfos = spellInfos ?? fetchedSpellInfos;
  const takeover = size === 'takeover';

  const repeatClasses = card.repeat
    ? 'border-red-500/60 bg-red-500/[0.06]'
    : 'border-border bg-background';
  const accent = card.repeat ? 'text-red-300' : 'text-foreground';

  return (
    <article
      className={`rounded-md border ${repeatClasses} ${takeover ? 'p-5 shadow-2xl' : 'p-3'}`}
      data-cue-card={card.id}
      data-repeat={card.repeat ? 'true' : 'false'}
      data-cue-size={size}
      data-cue-finding={card.finding}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {card.recap ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                className={`text-[13px] font-semibold leading-snug ${accent}`}
              >
                {cueTitle(card)}
              </h3>
              {card.repeat && (
                <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-semibold text-red-400">
                  Repeat
                </span>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                  <AlertTriangle size={12} />
                  {card.findingLabel}
                </span>
                {card.repeat && (
                  <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-semibold text-red-400">
                    Repeat
                  </span>
                )}
                <span className="text-muted-foreground">
                  {formatCueTime(card.timestamp)}
                </span>
              </div>
              <p
                className={`mt-2 leading-snug ${accent} ${takeover ? 'text-[17px]' : 'text-[13px]'}`}
              >
                {card.primary}
              </p>
            </>
          )}
          {card.repeatCallout &&
            (card.recap || card.primary !== card.repeatCallout) && (
              <p className="mt-1.5 text-[12px] text-red-400">
                {card.repeatCallout}
              </p>
            )}
        </div>

        <div className="flex max-w-[62%] shrink-0 items-start justify-end gap-2">
          {card.recap && (
            <CueDefensiveBucket
              states={card.recap.defensiveStates}
              debuffs={card.recap.debuffs}
              deathTimestamp={card.recap.lethal.at}
              spellInfos={resolvedSpellInfos}
              variant="full"
              align="right"
            />
          )}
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
      </div>

      {card.recap && (
        <div className="mt-2.5">
          <NextCueSections recap={card.recap} spellInfos={resolvedSpellInfos} />
        </div>
      )}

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
      </div>
    </article>
  );
};

export default CueCard;
