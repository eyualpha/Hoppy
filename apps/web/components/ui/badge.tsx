import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-1 focus:ring-green-500',
  {
    variants: {
      variant: {
        default: 'border-green-800/80 bg-green-950 text-green-400 hover:bg-green-900',
        secondary: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800',
        destructive: 'border-red-800/80 bg-red-950 text-red-400 hover:bg-red-900',
        outline: 'border-zinc-800 text-zinc-300 bg-transparent hover:border-zinc-700',
        solidGreen: 'border-transparent bg-green-600 text-white font-medium',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
