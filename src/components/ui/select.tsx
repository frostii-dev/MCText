import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../lib/utils';

interface SelectContextValue {
  value: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onValueChange: (value: string) => void;
  selectedLabel: React.ReactNode;
  setSelectedLabel: (label: React.ReactNode) => void;
  listboxId: string;
  allowCloseAutoFocusRef: React.MutableRefObject<boolean>;
}

const SelectContext = React.createContext<SelectContextValue | null>(null);

function useSelectContext(): SelectContextValue {
  const ctx = React.useContext(SelectContext);
  if (!ctx) {
    throw new Error('Select subcomponents must be used within <Select>.');
  }
  return ctx;
}

interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

function Select({
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  open: controlledOpen,
  onOpenChange,
  children,
}: SelectProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [selectedLabel, setSelectedLabel] = React.useState<React.ReactNode>(null);
  const listboxId = React.useId();
  const allowCloseAutoFocusRef = React.useRef(false);

  const isValueControlled = controlledValue !== undefined;
  const value = isValueControlled ? controlledValue : uncontrolledValue;

  const isOpenControlled = controlledOpen !== undefined;
  const open = isOpenControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isOpenControlled) {
        setUncontrolledOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isOpenControlled, onOpenChange]
  );

  const handleValueChange = React.useCallback(
    (nextValue: string) => {
      if (!isValueControlled) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [isValueControlled, onValueChange]
  );

  const contextValue = React.useMemo<SelectContextValue>(
    () => ({
      value,
      open,
      setOpen,
      onValueChange: handleValueChange,
      selectedLabel,
      setSelectedLabel,
      listboxId,
      allowCloseAutoFocusRef,
    }),
    [value, open, setOpen, handleValueChange, selectedLabel, listboxId]
  );

  return (
    <SelectContext.Provider value={contextValue}>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        {children}
      </PopoverPrimitive.Root>
    </SelectContext.Provider>
  );
}

interface SelectValueProps {
  placeholder?: string;
  children?: React.ReactNode;
}

function SelectValue({ placeholder, children }: SelectValueProps) {
  const { selectedLabel, value } = useSelectContext();
  const content = children ?? selectedLabel ?? (value || placeholder);
  return <span className="truncate">{content}</span>;
}

const SelectTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, children, onKeyDown, ...props }, ref) => {
  const { open, setOpen, listboxId } = useSelectContext();

  return (
    <PopoverPrimitive.Trigger asChild>
      <button
        ref={ref}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented) return;
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          'flex h-8 items-center justify-between gap-2 whitespace-nowrap shrink-0 rounded-none border border-zinc-800 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition-colors duration-150 hover:bg-zinc-800 hover:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-lime-400 focus:ring-offset-1 focus:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
          className
        )}
        {...props}
      >
        {children}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      </button>
    </PopoverPrimitive.Trigger>
  );
});
SelectTrigger.displayName = 'SelectTrigger';

interface SelectContentProps
  extends Omit<React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>, 'children'> {
  children: React.ReactNode;
  position?: 'popper' | 'item-aligned';
}

const SelectContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  SelectContentProps
>(
  (
    {
      className,
      children,
      align = 'start',
      sideOffset = 5,
      position: _position,
      onKeyDown,
      onEscapeKeyDown,
      onCloseAutoFocus,
      ...props
    },
    ref
  ) => {
    const { listboxId, allowCloseAutoFocusRef } = useSelectContext();
    const listboxRef = React.useRef<HTMLDivElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLDivElement | null) => {
        listboxRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    const handleListboxKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const container = listboxRef.current;
      if (!container) return;
      const items = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="option"]:not([disabled])')
      );
      if (items.length === 0) return;

      const currentIdx = items.findIndex((el) => el === document.activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
        items[prevIdx]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={setRefs}
          id={listboxId}
          role="listbox"
          align={align}
          sideOffset={sideOffset}
          onKeyDown={handleListboxKeyDown}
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
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            allowCloseAutoFocusRef.current = false;
            const container = listboxRef.current;
            if (!container) return;
            const selected =
              container.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') ??
              container.querySelector<HTMLButtonElement>('[role="option"]:not([disabled])');
            selected?.focus();
          }}
          className={cn(
            'mctext-popover relative z-50 min-w-[6.5rem] overflow-hidden rounded-none border border-zinc-800 bg-zinc-900 p-1 text-zinc-100 shadow-2xl shadow-black/50 outline-none',
            className
          )}
          {...props}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    );
  }
);
SelectContent.displayName = 'SelectContent';

interface SelectItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  children: React.ReactNode;
}

const SelectItem = React.forwardRef<HTMLButtonElement, SelectItemProps>(
  ({ className, children, value: itemValue, onClick, ...props }, ref) => {
    const { value, onValueChange, setOpen, setSelectedLabel, allowCloseAutoFocusRef } =
      useSelectContext();
    const isSelected = value === itemValue;

    React.useEffect(() => {
      if (isSelected) {
        setSelectedLabel(children);
      }
    }, [isSelected, children, setSelectedLabel]);

    return (
      <button
        ref={ref}
        type="button"
        role="option"
        aria-selected={isSelected}
        onClick={(e) => {
          onClick?.(e);
          if (e.defaultPrevented) return;
          allowCloseAutoFocusRef.current = true;
          onValueChange(itemValue);
          setSelectedLabel(children);
          setOpen(false);
        }}
        className={cn(
          'relative flex w-full cursor-pointer select-none items-center rounded-none py-1.5 pl-7 pr-2.5 text-left text-xs outline-none transition-colors hover:bg-zinc-800/80 focus:bg-accent focus:text-accent-foreground disabled:pointer-events-none disabled:opacity-50',
          isSelected ? 'text-zinc-100 font-medium' : 'text-zinc-200',
          className
        )}
        {...props}
      >
        <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
          {isSelected && <Check className="h-3.5 w-3.5 text-lime-400" />}
        </span>
        <span>{children}</span>
      </button>
    );
  }
);
SelectItem.displayName = 'SelectItem';

export { Select, SelectValue, SelectTrigger, SelectContent, SelectItem };
