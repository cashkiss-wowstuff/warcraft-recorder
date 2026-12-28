import { defensiveStateLabel, type DefensiveItem } from './defensiveDisplay';

interface IProps {
  item: DefensiveItem;
}

const DefensiveTooltipContent = ({ item }: IProps) => (
  <div>
    <div className="font-semibold">{item.abilityName}</div>
    <div className="mt-0.5 text-muted-foreground">
      {defensiveStateLabel(item)}
    </div>
    {item.state === 'active' && item.sourceName && !item.selfApplied && (
      <div className="mt-0.5 text-muted-foreground">From {item.sourceName}</div>
    )}
  </div>
);

export default DefensiveTooltipContent;
