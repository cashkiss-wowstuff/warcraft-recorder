import { forwardRef, type HTMLAttributes } from 'react';
import { debuffAriaLabel, debuffState, type DebuffItem } from './debuffDisplay';

type DebuffChipProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
  item: DebuffItem;
};

const DebuffChip = forwardRef<HTMLSpanElement, DebuffChipProps>(
  (props, ref) => {
    const {
      item,
      className,
      tabIndex = 0,
      'aria-label': ariaLabel,
      ...rest
    } = props;
    const expired = debuffState(item) === 'expired';

    return (
      <span
        ref={ref}
        tabIndex={tabIndex}
        aria-label={ariaLabel ?? debuffAriaLabel(item)}
        className={`inline-flex max-w-full items-center rounded px-1.5 py-px text-[10px] leading-4 outline-none transition-[transform,color,background-color,border-color] duration-150 ease-out active:scale-[0.98] focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none ${
          expired
            ? 'border border-dashed border-border bg-transparent text-foreground-lighter hover:border-foreground-lighter hover:bg-background-higher hover:text-popover-foreground'
            : 'bg-card text-card-foreground hover:bg-secondary hover:text-popover-foreground'
        }${className ? ` ${className}` : ''}`}
        {...rest}
      >
        <span className="truncate">{item.abilityName}</span>
      </span>
    );
  },
);

DebuffChip.displayName = 'DebuffChip';

export default DebuffChip;
