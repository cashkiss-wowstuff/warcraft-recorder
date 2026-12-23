import type { CueButton } from 'main/cues/types';
import type { SpellInfo } from 'main/deaths/types';
import { spellIconUrl } from './spellInfoClient';

interface IProps {
  abilities: CueButton[];
  spellInfos: Record<string, SpellInfo>;
  variant?: 'rail' | 'full';
}

const CueDefensiveBucket = ({
  abilities,
  spellInfos,
  variant = 'full',
}: IProps) => {
  const rail = variant === 'rail';

  return (
    <div
      className={
        rail
          ? 'flex shrink-0 items-center gap-1.5'
          : 'mt-2.5 flex flex-wrap items-center gap-1.5'
      }
      data-defensive-bucket
    >
      {!rail && (
        <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Available at death
        </span>
      )}
      {abilities.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">
          No personal defensive ready
        </span>
      ) : (
        abilities.map((ability) => {
          const icon = spellIconUrl(spellInfos[String(ability.id)]?.icon);
          return (
            <span
              key={`${ability.id}-${ability.name}`}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-background/70 px-1.5 py-0.5 text-[11px] font-medium leading-none text-foreground-lighter"
              title={ability.name}
              data-ability-id={ability.id}
            >
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-border bg-card text-[9px] text-muted-foreground">
                {icon ? (
                  <img
                    src={icon}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  ability.name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span>{ability.name}</span>
            </span>
          );
        })
      )}
    </div>
  );
};

export default CueDefensiveBucket;
