import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as React from 'react';
import { cn } from '../../lib/utils';

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(
  (
    {
      className,
      align = 'center',
      sideOffset = 6,
      onEscapeKeyDown,
      onCloseAutoFocus,
      ...props
    },
    ref
  ) => {
    const allowCloseAutoFocusRef = React.useRef(false);

    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={ref}
          align={align}
          sideOffset={sideOffset}
          onEscapeKeyDown={(e) => {
            allowCloseAutoFocusRef.current = true;
            onEscapeKeyDown?.(e);
          }}
          onCloseAutoFocus={(e) => {
            onCloseAutoFocus?.(e);
            if (!e.defaultPrevented && !allowCloseAutoFocusRef.current) {
              e.preventDefault();
            }
            allowCloseAutoFocusRef.current = false;
          }}
          className={cn(
            'mctext-popover z-50 w-72 rounded-none border border-zinc-800 bg-zinc-900 p-3 text-zinc-100 shadow-2xl shadow-black/50 outline-none',
            className
          )}
          {...props}
        />
      </PopoverPrimitive.Portal>
    );
  }
);
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
