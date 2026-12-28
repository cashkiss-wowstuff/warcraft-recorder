import * as React from 'react';

import { cn } from '../utils';

type ResizeHandleProps = React.HTMLAttributes<HTMLDivElement> & {
  orientation: 'vertical' | 'horizontal';
  active?: boolean;
};

/**
 * Shared resize separator used by the sidebar and the video player. The
 * visible line and centered pill stay identical across orientations.
 */
const ResizeHandle = React.forwardRef<HTMLDivElement, ResizeHandleProps>(
  ({ orientation, active = false, className, ...props }, ref) => {
    const horizontal = orientation === 'horizontal';

    return (
      <div
        ref={ref}
        role="separator"
        aria-orientation={orientation}
        className={cn(
          'group relative flex touch-none select-none items-center justify-center outline-none',
          horizontal
            ? 'h-full w-full cursor-row-resize before:absolute before:inset-x-0 before:top-1/2 before:h-px before:-translate-y-1/2 before:bg-transparent before:transition-colors hover:before:bg-primary/70 focus-visible:before:bg-primary'
            : 'h-full w-1.5 cursor-col-resize before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-transparent before:transition-colors hover:before:bg-primary/70 focus-visible:before:bg-primary',
          active && 'before:bg-primary',
          className,
        )}
        {...props}
      >
        <span
          className={cn(
            'pointer-events-none relative rounded-full bg-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
            horizontal ? 'h-1 w-10' : 'h-10 w-1',
            active && 'opacity-100',
          )}
        />
      </div>
    );
  },
);
ResizeHandle.displayName = 'ResizeHandle';

export { ResizeHandle };
export default ResizeHandle;
