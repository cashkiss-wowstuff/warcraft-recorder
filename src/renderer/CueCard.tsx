import { AlertTriangle, ArrowRight, Play, X } from 'lucide-react';
import type { CueCard as CueCardData, CueRecap } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import CueDefensiveBucket from './CueDefensiveBucket';
import { formatCueTime, formatShortSeconds } from 'main/cues/formatCue';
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

function coverageBasisLabel(basis: 'aura-removed' | 'cast-duration'): string {
  return basis === 'aura-removed'
    ? 'aura removal logged'
    : 'cast duration elapsed; no ending aura logged';
}

function RecapDetails({
  recap,
  spellInfos,
}: {
  recap: CueRecap;
  spellInfos: Record<string, SpellInfo>;
}) {
  const action = recap.nextAction;
  return (
    <div className="mt-2.5 flex flex-col gap-2.5">
      {recap.leadUp.length > 0 && (
        <section aria-label="Lead-up observations">
          <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Before the lethal hit
          </h4>
          <ol className="mt-1 flex flex-col gap-1">
            {recap.leadUp.map((lead, index) => (
              <li
                key={`${lead.kind}-${lead.at}-${index}`}
                className="flex gap-2 text-[12px] leading-snug text-foreground-lighter"
                data-lead-up-kind={lead.kind}
              >
                <span className="w-9 shrink-0 text-right tabular-nums text-muted-foreground">
                  {formatCueTime(lead.at)}
                </span>
                <span>{lead.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <p
        className="text-[12px] leading-snug text-muted-foreground"
        data-incoming-summary
      >
        {recap.incoming.text}
      </p>

      <CueDefensiveBucket
        states={recap.defensiveStates}
        spellInfos={spellInfos}
        variant="full"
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

      {action && (
        <section
          className="rounded border border-border bg-background/60 p-2.5"
          aria-label="Next pull timing cue"
          data-next-action={action.kind}
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
            <ArrowRight size={11} />
            Next pull · timing cue
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 normal-case tracking-normal">
              {action.shortText}
            </span>
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-foreground-lighter">
            {action.text}
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
            Observed: {action.abilityName} cast at ~
            {formatCueTime(action.evidence.castAt)}, coverage ended at ~
            {formatCueTime(action.evidence.coverageEndAt)} (
            {formatShortSeconds(action.evidence.gapSec)} before the lethal hit;{' '}
            {coverageBasisLabel(action.evidence.coverageBasis)}). Earlier pull:
            same mechanic covered by {action.abilityName} (
            {action.evidence.occurrenceDamage} damage
            {action.evidence.occurrenceHpBeforePct !== undefined
              ? `, HP ${action.evidence.occurrenceHpBeforePct}%`
              : ''}
            ), {action.evidence.samePhase ? 'same phase' : 'other phase'},{' '}
            {action.evidence.sameSpec ? 'same spec' : 'spec unknown'}. Timing
            observation only, not a survival guarantee.
          </p>
        </section>
      )}
    </div>
  );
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
              {formatCueTime(card.timestamp)}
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
          {card.recap && (
            <RecapDetails recap={card.recap} spellInfos={resolvedSpellInfos} />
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
