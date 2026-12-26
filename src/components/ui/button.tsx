import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-md text-xs font-medium transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400 focus-visible:ring-offset-1 focus-visible:ring-offset-gray-950 disabled:pointer-events-none disabled:opacity-45 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-lime-400 text-gray-950 font-semibold hover:bg-lime-300 active:bg-lime-500 border border-lime-300/60 shadow-sm',
        secondary:
          'bg-gray-800/80 text-gray-100 hover:bg-gray-800 hover:border-gray-700 border border-gray-800',
        outline:
          'bg-transparent text-gray-300 border border-gray-800 hover:bg-gray-800/70 hover:text-gray-100 hover:border-gray-700',
        ghost:
          'bg-transparent text-gray-400 hover:bg-gray-800/80 hover:text-gray-100',
        destructive:
          'bg-red-600 text-red-50 hover:bg-red-500 active:bg-red-700 border border-red-400/40',
      },
      size: {
        default: 'h-8 px-3 py-1.5',
        sm: 'h-7 px-2.5 text-xs',
        lg: 'h-9 px-4 text-sm',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
