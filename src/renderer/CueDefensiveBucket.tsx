import type { CueDefensiveState } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import { spellIconUrl } from './spellInfoClient';

interface IProps {
  states: CueDefensiveState[];
  spellInfos: Record<string, SpellInfo>;
  variant?: 'rail' | 'full';
}

function shortTag(state: CueDefensiveState): string {
  switch (state.state) {
    case 'active':
      return state.certainty === 'observed'
        ? 'active · observed'
        : 'active · est.';
    case 'ready':
      return 'ready · est.';
    case 'cooldown':
      return `~${state.remainingSec ?? 0}s left · est.`;
    default:
      return 'unknown';
  }
}

function tagClasses(state: CueDefensiveState): string {
  if (state.state === 'active' && state.certainty === 'observed') {
    return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
  }
  if (state.certainty === 'estimated') {
    return 'border-amber-500/40 bg-amber-500/10 text-amber-300';
  }
  return 'border-border bg-background/70 text-muted-foreground';
}

function DefensiveIcon({
  state,
  spellInfos,
}: {
  state: CueDefensiveState;
  spellInfos: Record<string, SpellInfo>;
}) {
  const icon = spellIconUrl(spellInfos[String(state.abilityId)]?.icon);
  return (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-border bg-card text-[9px] text-muted-foreground">
      {icon ? (
        <img
          src={icon}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : (
        state.abilityName.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

const CueDefensiveBucket = ({
  states,
  spellInfos,
  variant = 'full',
}: IProps) => {
  const rail = variant === 'rail';
  const known = states.filter((state) => state.certainty !== 'unknown');

  if (rail) {
    return (
      <div
        className="flex shrink-0 items-center gap-1.5"
        data-defensive-bucket
        data-variant="rail"
      >
        {known.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">
            {states.length === 0
              ? 'No personal defensives configured'
              : 'Defensive state unknown'}
          </span>
        ) : (
          <>
            {known.slice(0, 2).map((state) => (
              <span
                key={state.abilityId}
                className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${tagClasses(state)}`}
                title={state.text}
                data-ability-id={state.abilityId}
                data-certainty={state.certainty}
              >
                <DefensiveIcon state={state} spellInfos={spellInfos} />
                <span>{state.abilityName}</span>
                <span className="opacity-80">{shortTag(state)}</span>
              </span>
            ))}
            {known.length > 2 && (
              <span className="text-[10px] text-muted-foreground">
                +{known.length - 2}
              </span>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-col gap-1.5" data-defensive-bucket>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        Defensives at death
      </span>
      {states.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">
          No validated personal defensives configured
        </span>
      ) : (
        <ul className="flex flex-col gap-1">
          {states.map((state) => (
            <li
              key={state.abilityId}
              className="flex flex-wrap items-center gap-1.5 text-[11px] leading-snug text-foreground-lighter"
              data-ability-id={state.abilityId}
              data-certainty={state.certainty}
              data-state={state.state}
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <DefensiveIcon state={state} spellInfos={spellInfos} />
                {state.abilityName}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${tagClasses(state)}`}
              >
                {shortTag(state)}
              </span>
              <span className="text-muted-foreground">{state.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CueDefensiveBucket;
