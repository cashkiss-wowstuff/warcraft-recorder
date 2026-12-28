import type { CueDefensiveState, CueRecapDebuff } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import { Tooltip } from './components/Tooltip/Tooltip';
import DebuffChip from './DebuffChip';
import DebuffTooltipContent from './DebuffTooltipContent';
import DefensiveIcon from './DefensiveIcon';
import DefensiveTooltipContent from './DefensiveTooltipContent';
import NoDefensiveWarning from './NoDefensiveWarning';
import { defensiveStateLabel, sortDefensives } from './defensiveDisplay';

interface IProps {
  states: CueDefensiveState[];
  spellInfos: Record<string, SpellInfo>;
  variant?: 'rail' | 'full';
  align?: 'left' | 'right';
  debuffs?: CueRecapDebuff[];
  deathTimestamp?: number;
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

function CueDefensiveIcon({
  state,
  spellInfo,
}: {
  state: CueDefensiveState;
  spellInfo?: SpellInfo;
}) {
  return (
    <span className="contents" data-state={state.state}>
      <Tooltip
        side="top"
        maxWidth={230}
        content={<DefensiveTooltipContent item={state} />}
      >
        <DefensiveIcon
          item={state}
          spellInfo={spellInfo}
          variant="cue"
          data-ability-id={state.abilityId}
          data-certainty={state.certainty}
          data-defensive-state={state.state}
        />
      </Tooltip>
    </span>
  );
}

function CueDebuff({
  debuff,
  deathTimestamp,
  spellInfo,
}: {
  debuff: CueRecapDebuff;
  deathTimestamp: number;
  spellInfo?: SpellInfo;
}) {
  return (
    <Tooltip
      side="top"
      maxWidth={280}
      content={
        <DebuffTooltipContent
          item={debuff}
          atTimestamp={deathTimestamp}
          spellInfo={spellInfo}
          spellInfoLoading={false}
        />
      }
    >
      <DebuffChip item={debuff} data-ability-id={debuff.abilityId} />
    </Tooltip>
  );
}

const CueDefensiveBucket = ({
  states,
  spellInfos,
  variant = 'full',
  align = 'left',
  debuffs = [],
  deathTimestamp = 0,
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
                title={`${state.abilityName}: ${defensiveStateLabel(state)}`}
                data-ability-id={state.abilityId}
                data-certainty={state.certainty}
              >
                <DefensiveIcon
                  item={state}
                  spellInfo={spellInfos[String(state.abilityId)]}
                  variant="cue"
                  className="!h-4 !w-4"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                <span>{state.abilityName}</span>
                <span className="opacity-80">{defensiveStateLabel(state)}</span>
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

  const sorted = sortDefensives(states);
  const hasActive = sorted.some((state) => state.state === 'active');
  const captions = sorted.filter((state) => state.state !== 'unknown');

  return (
    <div
      className={`flex flex-col gap-1.5 ${
        align === 'right' ? 'items-end text-right' : ''
      }`}
      data-defensive-bucket
      data-variant="full"
    >
      <span className="text-[10px] font-semibold text-muted-foreground">
        Defensives at death
      </span>
      {states.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">
          No personal defensives configured.
        </span>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-0.5">
            {!hasActive && <NoDefensiveWarning />}
            {sorted.map((state) => (
              <CueDefensiveIcon
                key={state.abilityId}
                state={state}
                spellInfo={spellInfos[String(state.abilityId)]}
              />
            ))}
          </div>
          {captions.length > 0 ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {captions.map((state) => (
                <span
                  key={state.abilityId}
                  className="inline-flex items-center gap-1 text-[10px] leading-none"
                  data-state-caption={state.state}
                >
                  <span className="font-medium text-foreground-lighter">
                    {state.abilityName}
                  </span>
                  <span
                    className={`rounded border px-1 py-0.5 text-[9px] font-medium leading-none ${tagClasses(state)}`}
                  >
                    {defensiveStateLabel(state)}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <span className="text-[10px] text-muted-foreground">
              State unknown
            </span>
          )}
        </div>
      )}

      {debuffs.length > 0 && (
        <div
          className="flex min-w-0 flex-wrap items-center justify-end gap-1"
          data-cue-debuffs
        >
          <span className="mr-0.5 text-[10px] leading-4 text-muted-foreground">
            Debuffs
          </span>
          {debuffs.map((debuff, index) => (
            <CueDebuff
              key={`${debuff.abilityId}-${debuff.sourceName ?? ''}-${debuff.appliedAt ?? index}`}
              debuff={debuff}
              deathTimestamp={deathTimestamp}
              spellInfo={spellInfos[String(debuff.abilityId)]}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default CueDefensiveBucket;
