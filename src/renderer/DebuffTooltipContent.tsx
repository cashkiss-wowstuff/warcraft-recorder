import type { SpellInfo } from 'main/deaths/types';
import { debuffTiming, type DebuffItem } from './debuffDisplay';

interface IProps {
  item: DebuffItem;
  atTimestamp: number;
  spellInfo?: SpellInfo;
  spellInfoLoading: boolean;
}

const DebuffTooltipContent = ({
  item,
  atTimestamp,
  spellInfo,
  spellInfoLoading,
}: IProps) => {
  const timing = debuffTiming(item, atTimestamp);
  const description = spellInfo?.description;

  return (
    <div>
      <div className="font-semibold">{spellInfo?.name || item.abilityName}</div>
      {item.sourceName && (
        <div className="mt-0.5 text-muted-foreground">
          From {item.sourceName}
        </div>
      )}
      {description ? (
        <div className="mt-1 whitespace-pre-line leading-4">{description}</div>
      ) : (
        <div className="mt-1 text-muted-foreground">
          {spellInfoLoading
            ? 'Loading description…'
            : 'No description available.'}
        </div>
      )}
      <div className="mt-1 text-muted-foreground">
        <div>{timing.stateLabel}</div>
        {timing.appliedLabel && <div>{timing.appliedLabel}</div>}
      </div>
    </div>
  );
};

export default DebuffTooltipContent;
