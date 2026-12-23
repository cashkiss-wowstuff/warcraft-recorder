import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

import { cn } from '../utils';

interface TooltipProps
  extends Omit<TooltipPrimitive.TooltipContentProps, 'content' | 'onClick'>,
    Pick<
      TooltipPrimitive.TooltipProps,
      | 'open'
      | 'defaultOpen'
      | 'onOpenChange'
      | 'delayDuration'
      | 'disableHoverableContent'
    > {
  content: React.ReactNode;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  side?: 'bottom' | 'left' | 'top' | 'right';
  maxWidth?: number;
  /**
   * The trigger is itself an interactive control (e.g. a Slider thumb) that
   * needs its own pointerdown/click handling to work, so skip the #853
   * workaround below for it. See AudioSourceControls volume slider regression
   * in #917.
   */
  interactiveTrigger?: boolean;
}
const Tooltip = ({
  children,
  content,
  open,
  defaultOpen,
  onOpenChange,
  delayDuration,
  disableHoverableContent = true,
  maxWidth = 220,
  className,
  side,
  sideOffset = 8,
  onClick,
  interactiveTrigger = false,
  ...props
}: TooltipProps) => {
  return (
    <TooltipPrimitive.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(value) => {
        onOpenChange?.(value);
      }}
      disableHoverableContent={disableHoverableContent}
      delayDuration={delayDuration}
    >
      <TooltipPrimitive.Trigger
        onClick={
          interactiveTrigger
            ? onClick
            : (onClick ?? ((e) => e.preventDefault()))
        }
        asChild
        onPointerDown={
          interactiveTrigger ? undefined : (e) => e.preventDefault()
        }
      >
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={sideOffset}
          align="center"
          className={cn(
            'pointer-events-none z-50 origin-[var(--radix-tooltip-content-transform-origin)] overflow-hidden rounded-md bg-tooltip px-2 py-1.5 font-sans text-[11px] text-tooltip-foreground shadow-lg shadow-black/50 animate-in fade-in-0 zoom-in-95 duration-75 ease-out motion-reduce:animate-none data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1',
            className,
          )}
          {...props}
          style={{ ...props.style, maxWidth }}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
};

type TooltipProviderProps = TooltipPrimitive.TooltipProviderProps;

const TooltipProvider = ({
  children,
  delayDuration = 0,
  skipDelayDuration = 0,
  disableHoverableContent = true,
  ...props
}: TooltipProviderProps) => {
  return (
    <TooltipPrimitive.TooltipProvider
      delayDuration={delayDuration}
      skipDelayDuration={skipDelayDuration}
      disableHoverableContent={disableHoverableContent}
      {...props}
    >
      {children}
    </TooltipPrimitive.TooltipProvider>
  );
};

export { Tooltip, TooltipProvider };
