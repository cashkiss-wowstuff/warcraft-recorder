import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../utils';

const labelVariants = cva(
  'text-xs font-bold leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 mb-2 text-foreground-lighter',
);

const filterLabelVariants = cva(
  'mb-0.5 flex h-2.5 items-center whitespace-nowrap text-[9px] font-semibold uppercase leading-none tracking-[0.07em] text-foreground-lighter',
);

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
    VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(labelVariants(), className)}
    {...props}
  />
));
Label.displayName = LabelPrimitive.Root.displayName;

const FilterLabel = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(filterLabelVariants(), className)}
    {...props}
  />
));
FilterLabel.displayName = 'FilterLabel';

export { FilterLabel };
export default Label;
