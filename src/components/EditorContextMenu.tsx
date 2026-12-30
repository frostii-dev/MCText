import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface EditorContextMenuItem {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  onSelect: () => void | Promise<void>;
}

export type EditorContextMenuGroup = EditorContextMenuItem[];

export interface EditorContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  groups: EditorContextMenuGroup[];
  onClose: (restoreFocus?: boolean) => void;
}

const VIEWPORT_PADDING = 8;

interface FlatMenuEntry {
  groupIndex: number;
  itemIndex: number;
  item: EditorContextMenuItem;
}

export function EditorContextMenu({
  open,
  x,
  y,
  groups,
  onClose,
}: EditorContextMenuProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activatingRef = useRef(false);
  const [position, setPosition] = useState<{ left: number; top: number }>({ left: x, top: y });
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const nonEmptyGroups = useMemo(
    () => groups.filter((group) => group.length > 0),
    [groups]
  );

  const flatItems = useMemo<FlatMenuEntry[]>(() => {
    const list: FlatMenuEntry[] = [];
    nonEmptyGroups.forEach((group, groupIndex) => {
      group.forEach((item, itemIndex) => {
        list.push({ groupIndex, itemIndex, item });
      });
    });
    return list;
  }, [nonEmptyGroups]);

  const flatOffsetByGroup = useMemo(() => {
    const offsets: number[] = [];
    let cursor = 0;
    for (const group of nonEmptyGroups) {
      offsets.push(cursor);
      cursor += group.length;
    }
    return offsets;
  }, [nonEmptyGroups]);

  // Reset active highlight and position whenever menu opens at new coordinates
  useLayoutEffect(() => {
    if (!open) return;
    activatingRef.current = false;
    setActiveIndex(-1);
    setPosition({ left: x, top: y });
  }, [open, x, y]);

  // Measure and clamp panel inside viewport, flipping left/up near right/bottom edges
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const rect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let nextLeft = x;
    let nextTop = y;

    if (nextLeft + rect.width > vw - VIEWPORT_PADDING) {
      nextLeft = x - rect.width;
    }
    if (nextTop + rect.height > vh - VIEWPORT_PADDING) {
      nextTop = y - rect.height;
    }

    nextLeft = Math.max(VIEWPORT_PADDING, Math.min(nextLeft, vw - rect.width - VIEWPORT_PADDING));
    nextTop = Math.max(VIEWPORT_PADDING, Math.min(nextTop, vh - rect.height - VIEWPORT_PADDING));

    setPosition({ left: nextLeft, top: nextTop });
  }, [open, x, y, nonEmptyGroups]);

  // Focus menu container on open so keyboard navigation works immediately
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
  }, [open, x, y]);

  // Close on window resize or wheel (including when cursor is directly over the menu panel)
  useEffect(() => {
    if (!open) return;
    const handleClose = () => onClose(false);
    window.addEventListener('resize', handleClose);
    window.addEventListener('wheel', handleClose, { passive: true });
    return () => {
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('wheel', handleClose);
    };
  }, [open, onClose]);

  const moveFocus = useCallback(
    (direction: 1 | -1 | 'first' | 'last') => {
      const total = flatItems.length;
      if (total === 0) return;

      const enabledIndices: number[] = [];
      flatItems.forEach((entry, idx) => {
        if (!entry.item.disabled) enabledIndices.push(idx);
      });
      if (enabledIndices.length === 0) return;

      let nextIdx: number;
      if (direction === 'first') {
        nextIdx = enabledIndices[0];
      } else if (direction === 'last') {
        nextIdx = enabledIndices[enabledIndices.length - 1];
      } else {
        const pos = enabledIndices.indexOf(activeIndex);
        if (pos === -1) {
          nextIdx = direction === 1 ? enabledIndices[0] : enabledIndices[enabledIndices.length - 1];
        } else {
          const wrapped = (pos + direction + enabledIndices.length) % enabledIndices.length;
          nextIdx = enabledIndices[wrapped];
        }
      }

      setActiveIndex(nextIdx);
      itemRefs.current[nextIdx]?.focus({ preventScroll: true });
    },
    [flatItems, activeIndex]
  );

  const handleActivate = useCallback(
    (item: EditorContextMenuItem) => {
      if (item.disabled || activatingRef.current) return;
      activatingRef.current = true;
      let result: void | Promise<void>;
      try {
        result = item.onSelect();
      } catch {
        activatingRef.current = false;
        onClose(true);
        return;
      }
      void Promise.resolve(result)
        .catch(() => {})
        .finally(() => {
          activatingRef.current = false;
          onClose(true);
        });
    },
    [onClose]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      switch (e.key) {
        case 'Escape':
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
          break;
        case 'Tab':
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
          break;
        case 'ArrowDown':
          e.preventDefault();
          e.stopPropagation();
          moveFocus(1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          e.stopPropagation();
          moveFocus(-1);
          break;
        case 'Home':
          e.preventDefault();
          e.stopPropagation();
          moveFocus('first');
          break;
        case 'End':
          e.preventDefault();
          e.stopPropagation();
          moveFocus('last');
          break;
        case 'Enter':
        case ' ': {
          if (activeIndex >= 0 && activeIndex < flatItems.length) {
            const target = flatItems[activeIndex].item;
            if (!target.disabled) {
              e.preventDefault();
              e.stopPropagation();
              handleActivate(target);
            }
          }
          break;
        }
        default:
          break;
      }
    },
    [activeIndex, flatItems, handleActivate, moveFocus, onClose]
  );

  if (!open || nonEmptyGroups.length === 0 || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <>
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="fixed inset-0 z-[70] rounded-none bg-transparent"
        onPointerDown={(e) => {
          if (e.target !== backdropRef.current) return;
          e.preventDefault();
          onClose(true);
        }}
        onContextMenu={(e) => {
          if (e.target !== backdropRef.current) return;
          e.preventDefault();
          onClose(true);
        }}
      />
      <div
        ref={panelRef}
        role="menu"
        aria-label="Editor context menu"
        data-state={open ? 'open' : 'closed'}
        tabIndex={-1}
        style={{ left: `${position.left}px`, top: `${position.top}px` }}
        onKeyDown={handleKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        className="mctext-popover fixed z-[71] min-w-[232px] rounded-none border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl shadow-black/60 outline-none select-none"
      >
        {nonEmptyGroups.map((group, groupIndex) => {
          const isLastGroup = groupIndex === nonEmptyGroups.length - 1;
          const groupOffset = flatOffsetByGroup[groupIndex];

          return (
            <div
              key={groupIndex}
              role="group"
              className={`flex flex-col rounded-none ${
                isLastGroup ? '' : 'border-b border-divider'
              }`}
            >
              {group.map((item, itemIndex) => {
                const flatIndex = groupOffset + itemIndex;
                const isDisabled = Boolean(item.disabled);
                const isActive = activeIndex === flatIndex;

                return (
                  <button
                    key={item.label}
                    ref={(el) => {
                      itemRefs.current[flatIndex] = el;
                    }}
                    type="button"
                    role="menuitem"
                    aria-disabled={isDisabled}
                    disabled={isDisabled}
                    tabIndex={-1}
                    onMouseEnter={() => {
                      if (!isDisabled) {
                        setActiveIndex(flatIndex);
                      }
                    }}
                    onMouseLeave={() => {
                      if (activeIndex === flatIndex) {
                        setActiveIndex(-1);
                      }
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || isDisabled) return;
                      handleActivate(item);
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      // Pointer activation already fired onPointerDown; handle keyboard/assistive clicks only
                      if (e.detail !== 0 || isDisabled) return;
                      handleActivate(item);
                    }}
                    className={`flex h-[var(--toolbar-control-height)] w-full items-center justify-between gap-4 rounded-none px-3 text-left text-xs font-medium outline-none ${
                      isDisabled
                        ? 'cursor-not-allowed text-zinc-500'
                        : item.destructive
                          ? `cursor-pointer text-zinc-200 hover:bg-red-950/50 hover:text-red-300 focus-visible:bg-red-950/50 focus-visible:text-red-300 ${
                              isActive ? 'bg-red-950/50 text-red-300' : ''
                            }`
                          : `cursor-pointer text-zinc-200 hover:bg-zinc-800 hover:text-lime-400 focus-visible:bg-zinc-800 focus-visible:text-lime-400 ${
                              isActive ? 'bg-zinc-800 text-lime-400' : ''
                            }`
                    }`}
                  >
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                    {item.shortcut && (
                      <span
                        className={`shrink-0 rounded-none font-mono text-[11px] font-normal whitespace-nowrap ${
                          isDisabled ? 'text-zinc-600' : 'text-zinc-400'
                        }`}
                      >
                        {item.shortcut}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </>,
    document.body
  );
}
