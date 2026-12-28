import { forwardRef, type HTMLAttributes } from 'react';
import type { SpellInfo } from 'main/deaths/types';
import { spellIconUrl } from './spellInfoClient';
import { defensiveAriaLabel, type DefensiveItem } from './defensiveDisplay';

export type DefensiveIconVariant = 'death' | 'cue';

type DefensiveIconProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
  item: DefensiveItem;
  spellInfo?: SpellInfo;
  variant?: DefensiveIconVariant;
};

const DEATH_FRAME_BASE =
  'group/defensive inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-card outline-none transition-[transform,filter,border-color] duration-150 ease-out hover:border-foreground/50 hover:brightness-110 active:scale-95 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none';
const CUE_FRAME_BASE =
  'group/defensive inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-card outline-none transition-transform duration-150 ease-out hover:brightness-110 active:scale-95 focus-visible:ring-1 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none';

function frameClasses(item: DefensiveItem, variant: DefensiveIconVariant) {
  if (variant === 'death') {
    if (item.state === 'active') {
      return 'h-6 w-6 border-2 border-success bg-success/20 ring-2 ring-success';
    }
    if (item.state === 'ready') {
      return 'h-5 w-5 border border-border';
    }
    return 'h-5 w-5 border border-border/40';
  }

  if (item.state === 'active') {
    return item.certainty === 'observed'
      ? 'h-6 w-6 border-2 border-success bg-success/20'
      : 'h-6 w-6 border-2 border-amber-400 bg-amber-400/20';
  }
  if (item.state === 'ready') {
    return 'h-5 w-5 border border-border';
  }
  if (item.state === 'cooldown') {
    return 'h-5 w-5 border border-border/40';
  }
  return 'h-5 w-5 border border-dashed border-border/50';
}

function imageClasses(
  item: DefensiveItem,
  variant: DefensiveIconVariant,
): string {
  const classes = ['h-full w-full object-cover'];
  if (variant === 'death') {
    classes.push(
      'transition-transform duration-150 ease-out group-hover/defensive:scale-110 group-focus-visible/defensive:scale-110 motion-reduce:transform-none',
    );
  }
  if (item.state === 'cooldown') {
    classes.push(
      'opacity-25 grayscale transition-opacity duration-150 ease-out group-hover/defensive:opacity-70',
    );
  }
  if (variant === 'cue' && item.state === 'unknown') {
    classes.push('opacity-30 grayscale');
  }
  return classes.join(' ');
}

const DefensiveIcon = forwardRef<HTMLSpanElement, DefensiveIconProps>(
  (props, ref) => {
    const {
      item,
      spellInfo,
      variant = 'death',
      className,
      style,
      tabIndex = 0,
      'aria-label': ariaLabel,
      ...rest
    } = props;
    const active = item.state === 'active';
    const glow =
      active && (variant === 'death' || item.certainty === 'observed');
    const glowStyle = glow
      ? {
          boxShadow:
            '0 0 0 1px hsl(var(--success)), 0 0 10px 2px hsla(var(--success), 0.65)',
        }
      : undefined;
    const base = variant === 'death' ? DEATH_FRAME_BASE : CUE_FRAME_BASE;
    const fallback =
      variant === 'cue' ? item.abilityName.slice(0, 1).toUpperCase() : '?';

    return (
      <span
        ref={ref}
        tabIndex={tabIndex}
        aria-label={ariaLabel ?? defensiveAriaLabel(item)}
        style={glowStyle ? { ...glowStyle, ...style } : style}
        className={`${base} ${frameClasses(item, variant)}${
          className ? ` ${className}` : ''
        }`}
        {...rest}
      >
        {spellInfo?.icon ? (
          <img
            src={spellIconUrl(spellInfo.icon)}
            alt=""
            draggable={false}
            className={imageClasses(item, variant)}
          />
        ) : (
          <span className="text-[10px] font-semibold text-muted-foreground">
            {fallback}
          </span>
        )}
      </span>
    );
  },
);

DefensiveIcon.displayName = 'DefensiveIcon';

export default DefensiveIcon;
