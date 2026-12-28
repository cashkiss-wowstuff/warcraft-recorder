import { useId, useState } from 'react';
import { AlertTriangle, ArrowRight, Play } from 'lucide-react';
import type { CueCard as CueCardData, CueRecap } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import CueRecapTimeline from './CueRecapTimeline';
import {
  cueTitle,
  formatCueTime,
  formatShortSeconds,
} from 'main/cues/formatCue';
import useCueSpellInfos from './useCueSpellInfos';

interface IProps {
  card: CueCardData;
  videoAttached: boolean;
  spellInfos?: Record<string, SpellInfo>;
  /** Compact presentation for the card's standalone surface. */
  variant?: 'default' | 'overlay';
  onJump?: (card: CueCardData) => void;
  showJump?: boolean;
  /** The overlay header renders the title beside its minimize control. */
  hideTitle?: boolean;
}

function NextCueSections({
  recap,
  spellInfos,
  overlay = false,
}: {
  recap: CueRecap;
  spellInfos: Record<string, SpellInfo>;
  overlay?: boolean;
}) {
  const nextActionHeadingId = useId();
  const earlierHeadingId = useId();
  const action = recap.nextAction;
  const delayedCastAt = action
    ? action.evidence.castAt + action.shiftSec
    : undefined;
  const hpBeforePct = recap.lethal.hpBeforePct;
  const [earlierHovered, setEarlierHovered] = useState(false);
  const [earlierFocused, setEarlierFocused] = useState(false);
  const earlierLinked = earlierHovered || earlierFocused;

  return (
    <div className={`flex flex-col ${overlay ? 'gap-3' : 'gap-2.5'}`}>
      {action && delayedCastAt !== undefined && (
        <section
          className={
            overlay
              ? 'rounded-md bg-amber-500/[0.08] p-3'
              : 'rounded border border-amber-500/30 bg-amber-500/[0.04] p-2.5'
          }
          aria-labelledby={nextActionHeadingId}
          data-next-action={action.kind}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h4
              id={nextActionHeadingId}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300"
            >
              <ArrowRight size={11} aria-hidden="true" />
              Next pull cue
            </h4>
            <span className="whitespace-nowrap rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
              {action.shortText}
            </span>
          </div>
          <p
            className={`leading-snug ${
              overlay
                ? 'mt-1.5 text-[13px] text-foreground-lighter'
                : 'mt-1 text-[12px] text-foreground-lighter'
            }`}
          >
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
      )}

      <CueRecapTimeline
        timeline={recap.timeline}
        incoming={recap.incoming}
        spellInfos={spellInfos}
        earlierCoverage={recap.nextAction?.evidence}
        earlierLinked={earlierLinked}
        onEarlierHoverChange={setEarlierHovered}
        onEarlierFocusChange={setEarlierFocused}
        overlay={overlay}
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
        <section
          className={`transition-shadow ${
            overlay
              ? 'rounded-md bg-background-higher p-3'
              : 'rounded border border-border bg-background/40 p-2.5'
          } ${earlierLinked ? 'ring-1 ring-sky-400/50' : ''}`}
          aria-labelledby={earlierHeadingId}
          data-earlier-comparison
          data-earlier-linked={earlierLinked ? 'true' : 'false'}
          onMouseEnter={() => setEarlierHovered(true)}
          onMouseLeave={() => setEarlierHovered(false)}
          onFocus={() => setEarlierFocused(true)}
          onBlur={() => setEarlierFocused(false)}
        >
          <h4
            id={earlierHeadingId}
            className="text-[10px] font-semibold text-muted-foreground"
          >
            {action.evidence.earlierPullNumber !== undefined
              ? `Pull #${action.evidence.earlierPullNumber} · observed`
              : 'Earlier pull · observed'}
          </h4>
          <p
            className="mt-1 text-[12px] leading-snug text-foreground-lighter"
            data-reflection-question
          >
            {action.evidence.earlierPullNumber !== undefined
              ? `Why did you use ${action.abilityName} differently from Pull #${action.evidence.earlierPullNumber}, where you lived?`
              : `Why did you use ${action.abilityName} differently from the earlier pull where you lived?`}
          </p>
          <div className="mt-1 text-[10px] text-muted-foreground">
            {formatCueTime(action.evidence.occurrenceStartAt)} ·{' '}
            {action.evidence.samePhase ? 'same phase' : 'different phase'} ·{' '}
            {action.evidence.sameSpec ? 'same spec' : 'spec unknown'}
          </div>
        </section>
      )}
    </div>
  );
}

const CueCard = ({
  card,
  videoAttached,
  spellInfos,
  variant = 'default',
  onJump,
  showJump = true,
  hideTitle = false,
}: IProps) => {
  const fetchedSpellInfos = useCueSpellInfos(spellInfos ? undefined : [card]);
  const resolvedSpellInfos = spellInfos ?? fetchedSpellInfos;
  const overlay = variant === 'overlay';

  const repeatClasses = card.repeat
    ? 'border-red-500/60 bg-red-500/[0.06]'
    : 'border-border bg-background';
  const accent = card.repeat ? 'text-red-300' : 'text-foreground-lighter';

  return (
    <article
      className={
        overlay
          ? 'flex flex-col gap-3'
          : `rounded-md border p-3 ${repeatClasses}`
      }
      data-cue-card={card.id}
      data-repeat={card.repeat ? 'true' : 'false'}
      data-cue-finding={card.finding}
    >
      {!hideTitle && (
        <div className="min-w-0">
          {card.recap ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                className={`${
                  overlay ? 'text-sm' : 'text-[13px]'
                } font-semibold leading-snug ${accent}`}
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
                  <AlertTriangle size={12} aria-hidden="true" />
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
              <p className={`mt-2 text-[13px] leading-snug ${accent}`}>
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
      )}
      {hideTitle &&
        card.repeatCallout &&
        (card.recap || card.primary !== card.repeatCallout) && (
          <p className="text-[12px] text-red-400">{card.repeatCallout}</p>
        )}

      {card.recap && (
        <div className={overlay ? '' : 'mt-2.5'}>
          <NextCueSections
            recap={card.recap}
            spellInfos={resolvedSpellInfos}
            overlay={overlay}
          />
        </div>
      )}

      {showJump && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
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
            <Play size={11} aria-hidden="true" />
            {videoAttached ? 'Jump to death' : 'Video not attached yet'}
          </button>
        </div>
      )}
    </article>
  );
};

export default CueCard;
