import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  MessageSquare,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  extractPreviewEntries,
  type PreviewEntry,
  type PreviewSegment,
} from '../conversion/minecraftPreview';
import type { ConfigFormat } from '../conversion/types';

interface MinecraftPreviewDrawerProps {
  output: string;
  format: ConfigFormat;
  isOpen: boolean;
  hasError: boolean;
  onJumpToLine?: (line: number) => void;
  onCollapse: () => void;
}

const VIRTUALIZE_THRESHOLD = 100;
const ESTIMATED_ROW_HEIGHT = 56;
const ROW_GAP = 6;
const OVERSCAN_ROWS = 6;

function getSegmentClassName(seg: PreviewSegment, highlightPlaceholders: boolean): string {
  if (seg.isPlaceholder && highlightPlaceholders) {
    return 'mx-0.5 inline-block rounded-none border border-zinc-700/80 bg-zinc-800/85 px-1 py-0 text-[11px] text-lime-300';
  }
  const classes: string[] = [];
  if (seg.bold) classes.push('font-bold');
  if (seg.italic) classes.push('italic');
  if (seg.underline && seg.strikethrough) {
    classes.push('[text-decoration:underline_line-through]');
  } else if (seg.underline) {
    classes.push('underline');
  } else if (seg.strikethrough) {
    classes.push('line-through');
  }
  if (seg.obfuscated) {
    classes.push('rounded-none bg-zinc-800/70 px-0.5 tracking-wider opacity-80');
  }
  return classes.join(' ');
}

function FormattedSegments({
  segments,
  rawText,
  highlightPlaceholders,
  emptyLabel = '(empty)',
}: {
  segments: PreviewSegment[];
  rawText: string;
  highlightPlaceholders: boolean;
  emptyLabel?: string;
}) {
  if (rawText.length === 0) {
    return <span className="italic text-zinc-500">{emptyLabel}</span>;
  }
  return (
    <>
      {segments.map((seg, segIdx) => {
        const className = getSegmentClassName(seg, highlightPlaceholders);
        if (seg.isPlaceholder && highlightPlaceholders) {
          return (
            <span key={segIdx} className={className} title="Unresolved placeholder">
              {seg.text}
            </span>
          );
        }
        return (
          <span
            key={segIdx}
            className={className || undefined}
            style={{ color: seg.color }}
            title={seg.obfuscated ? 'Obfuscated (§k)' : undefined}
          >
            {seg.text}
          </span>
        );
      })}
    </>
  );
}

interface PreviewEntryCardProps {
  entry: PreviewEntry;
  index: number;
  highlightPlaceholders: boolean;
  onJumpToLine?: (line: number) => void;
}

const PreviewEntryCard = memo(function PreviewEntryCard({
  entry,
  index,
  highlightPlaceholders,
  onJumpToLine,
}: PreviewEntryCardProps) {
  return (
    <button
      type="button"
      data-testid={`preview-entry-${index}`}
      onClick={() => onJumpToLine?.(entry.line)}
      title={`Jump to line ${entry.line} (${entry.path})`}
      className="group block w-full rounded-none border border-zinc-800/75 bg-black/60 px-2.5 py-1.5 text-left transition-colors hover:border-lime-400/40 hover:bg-zinc-900/80 cursor-pointer"
    >
      <div className="mb-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-500">
        <span className="truncate">{entry.path}</span>
        <span className="shrink-0 tabular-nums text-zinc-500 transition-colors group-hover:text-lime-400">
          L{entry.line}
        </span>
      </div>
      <div className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[12.5px] leading-relaxed text-zinc-100">
        <FormattedSegments
          segments={entry.segments}
          rawText={entry.rawText}
          highlightPlaceholders={highlightPlaceholders}
        />
      </div>
    </button>
  );
});

function findStartIndex(offsets: number[], scrollTop: number): number {
  let lo = 0;
  let hi = offsets.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid + 1] <= scrollTop) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, lo - OVERSCAN_ROWS);
}

export function MinecraftPreviewDrawer({
  output,
  format,
  isOpen,
  hasError,
  onJumpToLine,
  onCollapse,
}: MinecraftPreviewDrawerProps) {
  const [highlightPlaceholders, setHighlightPlaceholders] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(172);
  const [measureTick, setMeasureTick] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const heightsRef = useRef<Map<number, number>>(new Map());
  const rowElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const rowObserverRef = useRef<ResizeObserver | null>(null);
  const rafMeasureRef = useRef<number>(0);
  const pendingScrollToBottomRef = useRef<boolean>(false);

  const entries = useMemo(() => {
    if (!isOpen || hasError) return [];
    return extractPreviewEntries(output, format);
  }, [output, format, isOpen, hasError]);

  const isVirtualized = entries.length > VIRTUALIZE_THRESHOLD;

  const scheduleMeasureTick = useCallback(() => {
    if (rafMeasureRef.current) return;
    rafMeasureRef.current = window.requestAnimationFrame(() => {
      rafMeasureRef.current = 0;
      setMeasureTick((prev) => prev + 1);
    });
  }, []);

  // Reset cached row measurements when the entry dataset changes
  useEffect(() => {
    heightsRef.current.clear();
    pendingScrollToBottomRef.current = false;
    if (scrollContainerRef.current) {
      const el = scrollContainerRef.current;
      if (entries.length === 0) {
        el.scrollTop = 0;
        setScrollTop(0);
      } else {
        window.requestAnimationFrame(() => {
          if (scrollContainerRef.current) {
            setScrollTop(scrollContainerRef.current.scrollTop);
          }
        });
      }
    }
    setMeasureTick((prev) => prev + 1);
  }, [entries]);

  // Observe viewport size changes on the scrollable preview container
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const updateViewport = () => {
      const nextHeight = container.clientHeight;
      if (nextHeight > 0) {
        setViewportHeight(nextHeight);
      }
    };
    updateViewport();

    const observer = new ResizeObserver(() => {
      updateViewport();
      heightsRef.current.clear();
      scheduleMeasureTick();
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [isOpen, scheduleMeasureTick]);

  // Setup shared ResizeObserver for dynamic-height virtualized rows
  useEffect(() => {
    if (!isVirtualized || typeof ResizeObserver === 'undefined') {
      rowObserverRef.current?.disconnect();
      rowObserverRef.current = null;
      return;
    }

    const observer = new ResizeObserver((observerEntries) => {
      let changed = false;
      for (const obsEntry of observerEntries) {
        const target = obsEntry.target as HTMLElement;
        const idxAttr = target.dataset.virtualIndex;
        if (idxAttr === undefined) continue;
        const idx = Number(idxAttr);
        const height = Math.ceil(target.getBoundingClientRect().height);
        if (height > 0 && heightsRef.current.get(idx) !== height) {
          heightsRef.current.set(idx, height);
          changed = true;
        }
      }
      if (changed) {
        scheduleMeasureTick();
      }
    });

    rowObserverRef.current = observer;
    for (const el of rowElementsRef.current.values()) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
      rowObserverRef.current = null;
    };
  }, [isVirtualized, scheduleMeasureTick]);

  useEffect(() => {
    return () => {
      if (rafMeasureRef.current) {
        window.cancelAnimationFrame(rafMeasureRef.current);
      }
    };
  }, []);

  const setVirtualRowRef = useCallback(
    (index: number, el: HTMLDivElement | null) => {
      const prevEl = rowElementsRef.current.get(index);
      if (prevEl && prevEl !== el) {
        rowObserverRef.current?.unobserve(prevEl);
        rowElementsRef.current.delete(index);
      }

      if (el) {
        rowElementsRef.current.set(index, el);
        const height = Math.ceil(el.getBoundingClientRect().height);
        if (height > 0 && heightsRef.current.get(index) !== height) {
          heightsRef.current.set(index, height);
          scheduleMeasureTick();
        }
        rowObserverRef.current?.observe(el);
      }
    },
    [scheduleMeasureTick]
  );

  const virtualMetrics = useMemo(() => {
    if (!isVirtualized || entries.length === 0) {
      return null;
    }
    const offsets = new Array<number>(entries.length + 1);
    offsets[0] = 0;
    for (let i = 0; i < entries.length; i++) {
      const h = heightsRef.current.get(i) ?? ESTIMATED_ROW_HEIGHT;
      offsets[i + 1] = offsets[i] + h + ROW_GAP;
    }
    const totalHeight = Math.max(0, offsets[entries.length] - ROW_GAP);
    const startIdx = findStartIndex(offsets, scrollTop);
    const bottomEdge = scrollTop + viewportHeight;
    let endIdx = startIdx;
    while (endIdx < entries.length - 1 && offsets[endIdx] < bottomEdge) {
      endIdx++;
    }
    endIdx = Math.min(entries.length - 1, endIdx + OVERSCAN_ROWS);

    return { offsets, totalHeight, startIdx, endIdx };
  }, [isVirtualized, entries, scrollTop, viewportHeight, measureTick]);

  // Keep bottom pinned while bottom virtual rows measure their actual heights
  useEffect(() => {
    if (!pendingScrollToBottomRef.current || !scrollContainerRef.current) return;
    const el = scrollContainerRef.current;
    const raf = window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
      setScrollTop(el.scrollTop);
    });
    const clearTimer = window.setTimeout(() => {
      pendingScrollToBottomRef.current = false;
    }, 150);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(clearTimer);
    };
  }, [virtualMetrics?.totalHeight]);

  const handleJumpTop = () => {
    pendingScrollToBottomRef.current = false;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  };

  const handleJumpBottom = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    pendingScrollToBottomRef.current = true;
    el.scrollTop = el.scrollHeight;
    setScrollTop(el.scrollTop);
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-testid="minecraft-preview-drawer"
      className="flex h-[220px] shrink-0 flex-col border-t border-zinc-800 bg-[#0b0b0e]"
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-900/90 px-3 text-[11px]">
        <div className="flex min-w-0 items-center gap-2 text-zinc-200">
          <div
            data-testid="preview-drawer-title"
            className="inline-flex items-center gap-1.5 font-medium text-zinc-100 whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-lime-400" />
            <span>Preview</span>
          </div>
          {!hasError && (
            <span
              data-testid="preview-message-count"
              className="hidden text-zinc-400 tabular-nums sm:inline whitespace-nowrap"
            >
              {entries.length.toLocaleString()} {entries.length === 1 ? 'message' : 'messages'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isVirtualized && !hasError && (
            <>
              <button
                type="button"
                onClick={handleJumpTop}
                title="Jump to first message"
                aria-label="Jump to first preview message"
                className="inline-flex h-5 w-5 items-center justify-center rounded-none border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 cursor-pointer"
              >
                <ArrowUpToLine className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={handleJumpBottom}
                title="Jump to last message"
                aria-label="Jump to last preview message"
                className="inline-flex h-5 w-5 items-center justify-center rounded-none border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 cursor-pointer"
              >
                <ArrowDownToLine className="h-3 w-3" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setHighlightPlaceholders((prev) => !prev)}
            aria-pressed={highlightPlaceholders}
            className={`rounded-none border px-1.5 py-0.5 text-[10px] transition-colors cursor-pointer ${
              highlightPlaceholders
                ? 'border-lime-400/35 bg-lime-400/10 text-lime-300'
                : 'border-zinc-700/80 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Placeholders
          </button>

          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse In-Game Preview"
            className="inline-flex h-5 w-5 items-center justify-center rounded-none text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        data-testid="preview-scroll-container"
        onScroll={(e) => {
          if (isVirtualized) {
            setScrollTop(e.currentTarget.scrollTop);
          }
        }}
        className="flex-1 overflow-y-auto bg-[#08080b] px-3 py-2"
      >
        {hasError ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Fix the syntax error above to preview converted messages.
          </div>
        ) : entries.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            No previewable string messages found in the converted output.
          </div>
        ) : !isVirtualized ? (
          <div className="space-y-1.5">
            {entries.map((entry, idx) => (
              <PreviewEntryCard
                key={`${entry.path}-${idx}`}
                entry={entry}
                index={idx}
                highlightPlaceholders={highlightPlaceholders}
                onJumpToLine={onJumpToLine}
              />
            ))}
          </div>
        ) : (
          virtualMetrics && (
            <div
              className="relative w-full"
              style={{ height: `${virtualMetrics.totalHeight}px` }}
            >
              {entries
                .slice(virtualMetrics.startIdx, virtualMetrics.endIdx + 1)
                .map((entry, localOffset) => {
                  const idx = virtualMetrics.startIdx + localOffset;
                  return (
                    <div
                      key={`${entry.path}-${idx}`}
                      data-virtual-index={idx}
                      ref={(el) => setVirtualRowRef(idx, el)}
                      className="absolute inset-x-0 top-0"
                      style={{ transform: `translateY(${virtualMetrics.offsets[idx]}px)` }}
                    >
                      <PreviewEntryCard
                        entry={entry}
                        index={idx}
                        highlightPlaceholders={highlightPlaceholders}
                        onJumpToLine={onJumpToLine}
                      />
                    </div>
                  );
                })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
