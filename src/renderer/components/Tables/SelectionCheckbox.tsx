import { Check, Minus } from 'lucide-react';
import type { ChangeEvent } from 'react';

type SelectionCheckboxProps = {
  checked: boolean;
  indeterminate?: boolean;
  ariaLabel: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

const SelectionCheckbox = (props: SelectionCheckboxProps) => {
  const { checked, indeterminate = false, ariaLabel, onChange } = props;
  const active = checked || indeterminate;

  return (
    <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
      <input
        ref={(element) => {
          if (element) {
            element.indeterminate = indeterminate;
          }
        }}
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        onChange={onChange}
        onClick={(event) => event.stopPropagation()}
        className={`m-0 h-4 w-4 cursor-pointer appearance-none rounded-sm border outline-none transition-colors duration-100 focus-visible:ring-1 focus-visible:ring-primary ${
          active
            ? 'border-primary bg-primary group-hover/checkbox:border-primary group-hover/checkbox:bg-primary/80 hover:border-primary hover:bg-primary/80'
            : 'border-white/30 bg-transparent group-hover/checkbox:border-white/70 group-hover/checkbox:bg-white/10 hover:border-white/70 hover:bg-white/10'
        }`}
      />
      {indeterminate ? (
        <Minus
          size={12}
          strokeWidth={3}
          className="pointer-events-none absolute text-primary-foreground"
        />
      ) : checked ? (
        <Check
          size={12}
          strokeWidth={3}
          className="pointer-events-none absolute text-primary-foreground"
        />
      ) : null}
    </span>
  );
};

export default SelectionCheckbox;
