import type { SpellInfo } from 'main/deaths/types';
import { spellIconUrl } from './spellInfoClient';

interface IProps {
  abilityId: number;
  abilityName: string;
  spellInfos: Record<string, SpellInfo>;
  className?: string;
}

const CueAbilityIcon = ({
  abilityId,
  abilityName,
  spellInfos,
  className = 'h-4 w-4',
}: IProps) => {
  const icon = spellIconUrl(spellInfos[String(abilityId)]?.icon);
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-border bg-card text-[9px] text-muted-foreground ${className}`}
    >
      {icon ? (
        <img
          src={icon}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : (
        abilityName.slice(0, 1).toUpperCase()
      )}
    </span>
  );
};

export default CueAbilityIcon;
