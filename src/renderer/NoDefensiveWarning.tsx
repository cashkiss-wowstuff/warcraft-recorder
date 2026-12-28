import type { MouseEventHandler } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Tooltip } from './components/Tooltip/Tooltip';

interface IProps {
  playerName?: string;
  onClick?: MouseEventHandler<HTMLSpanElement>;
}

const NoDefensiveWarning = ({ playerName, onClick }: IProps) => (
  <Tooltip
    side="top"
    maxWidth={210}
    content={
      <div>
        <div className="font-semibold">No defensive active</div>
        <div className="mt-0.5 text-muted-foreground">
          None were running when {playerName ?? 'you'} died.
        </div>
      </div>
    }
  >
    <span
      tabIndex={0}
      aria-label="No defensive active at death"
      onClick={onClick}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-warning outline-none transition-transform duration-150 ease-out hover:bg-warning/10 active:scale-90 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none"
    >
      <TriangleAlert size={12} />
    </span>
  </Tooltip>
);

export default NoDefensiveWarning;
