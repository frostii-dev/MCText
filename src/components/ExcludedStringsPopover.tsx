import { AlertCircle, Ban, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { validateExclusionPattern } from '../conversion/exclusions';
import type { ExclusionMatchMode, ExclusionRule } from '../conversion/types';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';

interface ExcludedStringsPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exclusions: ExclusionRule[];
  onAddExclusion: () => string;
  onUpdateExclusion: (
    id: string,
    patch: Partial<Pick<ExclusionRule, 'pattern' | 'mode' | 'enabled' | 'negate'>>
  ) => void;
  onRemoveExclusion: (id: string) => void;
  onClearExclusions: () => void;
}

export function ExcludedStringsPopover({
  open,
  onOpenChange,
  exclusions,
  onAddExclusion,
  onUpdateExclusion,
  onRemoveExclusion,
  onClearExclusions,
}: ExcludedStringsPopoverProps) {
  const [openRowSelectId, setOpenRowSelectId] = useState<string | null>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const activeValidCount = exclusions.filter((item) => {
    if (!item.enabled || item.pattern.length === 0) return false;
    return validateExclusionPattern(item.pattern, item.mode).valid;
  }).length;

  useEffect(() => {
    if (!open) {
      setOpenRowSelectId(null);
    }
  }, [open]);

  useEffect(() => {
    const focusId = pendingFocusIdRef.current;
    if (!focusId || !open) return;
    const raf = window.requestAnimationFrame(() => {
      inputRefs.current.get(focusId)?.focus();
      pendingFocusIdRef.current = null;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [exclusions.length, open]);

  const handleAdd = () => {
    const newId = onAddExclusion();
    pendingFocusIdRef.current = newId;
  };

  const isSelectPortalTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-mctext-exclusion-select="true"]'));
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-full gap-1.5 rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 data-[state=open]:bg-zinc-800 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
          aria-label={`Excluded Strings (${activeValidCount} active)`}
        >
          <Ban className="h-3.5 w-3.5 text-lime-400" />
          <span>Excluded Strings</span>
          {exclusions.length > 0 && (
            <span className="text-[11px] font-normal text-zinc-400 tabular-nums">
              {activeValidCount}/{exclusions.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-[450px] max-w-[calc(100vw-2rem)] p-3"
        onPointerDownOutside={(e) => {
          if (isSelectPortalTarget(e.target)) {
            e.preventDefault();
          }
        }}
        onFocusOutside={(e) => {
          if (isSelectPortalTarget(e.target)) {
            e.preventDefault();
          }
        }}
      >
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-100">Excluded Strings</h3>
            <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
              Protect exact phrases or regex matches inside string values during conversion.
            </p>
          </div>
          {exclusions.length > 0 && (
            <span className="shrink-0 rounded-none border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
              {activeValidCount} active
            </span>
          )}
        </div>

        <div className="max-h-[280px] space-y-2 overflow-y-auto pr-0.5">
          {exclusions.length === 0 ? (
            <div className="rounded-none border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center">
              <p className="text-xs text-zinc-400">No exclusions configured.</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Add a literal phrase or regular expression to keep matching text untouched.
              </p>
            </div>
          ) : (
            exclusions.map((entry, index) => {
              const validation =
                entry.mode === 'regex' && entry.pattern.length > 0
                  ? validateExclusionPattern(entry.pattern, 'regex')
                  : { valid: true, error: null };
              const hasRegexError = !validation.valid;
              const isNegated = Boolean(entry.negate);
              const negateSwitchId = `exclusion-negate-${entry.id}`;

              return (
                <div
                  key={entry.id}
                  data-testid={`exclusion-row-${index}`}
                  className={`rounded-none border p-2 transition-colors duration-150 ${
                    hasRegexError
                      ? 'border-red-500/40 bg-zinc-950/80'
                      : isNegated && entry.enabled
                        ? 'border-lime-400/35 bg-zinc-950/85'
                        : 'border-zinc-800 bg-zinc-950/70'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={(el) => {
                        if (el) {
                          inputRefs.current.set(entry.id, el);
                        } else {
                          inputRefs.current.delete(entry.id);
                        }
                      }}
                      type="text"
                      value={entry.pattern}
                      onChange={(e) =>
                        onUpdateExclusion(entry.id, { pattern: e.target.value })
                      }
                      placeholder={
                        entry.mode === 'regex'
                          ? 'Regex pattern (e.g. https?://\\S+)'
                          : 'Exact text (e.g. Minecraft Server)'
                      }
                      aria-label={`Exclusion pattern ${index + 1}`}
                      aria-invalid={hasRegexError}
                      spellCheck={false}
                      className={`h-7 min-w-0 flex-1 rounded-none border bg-zinc-900 px-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 ${
                        hasRegexError
                          ? 'border-red-500/70 focus:border-red-400 focus:ring-red-400/30'
                          : 'border-zinc-700/80 focus:border-lime-400 focus:ring-lime-400/30'
                      }`}
                    />

                    <Select
                      open={openRowSelectId === entry.id}
                      onOpenChange={(nextOpen) =>
                        setOpenRowSelectId((current) => {
                          if (nextOpen) return entry.id;
                          return current === entry.id ? null : current;
                        })
                      }
                      value={entry.mode}
                      onValueChange={(nextMode) =>
                        onUpdateExclusion(entry.id, {
                          mode: nextMode as ExclusionMatchMode,
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label={`Matching mode ${index + 1}`}
                        className="h-7 w-[142px] shrink-0 px-2 text-[11px]"
                      >
                        <SelectValue>
                          {entry.mode === 'regex' ? 'Regular Expression' : 'Exact Match'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent data-mctext-exclusion-select="true" className="z-[60]">
                        <SelectItem value="exact">Exact Match</SelectItem>
                        <SelectItem value="regex">Regular Expression</SelectItem>
                      </SelectContent>
                    </Select>

                    <Switch
                      checked={entry.enabled}
                      onCheckedChange={(checked) =>
                        onUpdateExclusion(entry.id, { enabled: checked })
                      }
                      aria-label={`Toggle exclusion ${index + 1}`}
                      className="shrink-0"
                    />

                    <button
                      type="button"
                      onClick={() => onRemoveExclusion(entry.id)}
                      aria-label={`Remove exclusion ${index + 1}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors duration-150 hover:bg-red-950/50 hover:text-red-300 focus:outline-none focus:ring-1 focus:ring-lime-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-1.5">
                    <span
                      className={`text-[10.5px] leading-none transition-colors ${
                        !entry.enabled
                          ? 'text-zinc-500'
                          : isNegated
                            ? 'font-medium text-lime-300'
                            : 'text-zinc-500'
                      }`}
                    >
                      {!entry.enabled
                        ? 'Rule disabled'
                        : isNegated
                          ? 'Inverted · Non-matches protected'
                          : 'Protects matching text'}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label
                        htmlFor={negateSwitchId}
                        className={`cursor-pointer select-none text-[11px] transition-colors ${
                          isNegated ? 'font-medium text-lime-300' : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Negate Expression
                      </label>
                      <Switch
                        id={negateSwitchId}
                        checked={isNegated}
                        onCheckedChange={(checked) =>
                          onUpdateExclusion(entry.id, { negate: checked })
                        }
                        aria-label={`Negate Expression ${index + 1}`}
                        className="scale-90 shrink-0"
                      />
                    </div>
                  </div>

                  {hasRegexError && (
                    <p
                      role="alert"
                      className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-red-400"
                    >
                      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="break-words">{validation.error}</span>
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAdd}
              className="h-7 gap-1.5 border border-lime-400/25 bg-lime-400/10 px-2.5 text-xs text-lime-300 hover:bg-lime-400/20 hover:text-lime-200"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Exclusion</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearExclusions}
              disabled={exclusions.length === 0}
              aria-label="Clear all exclusions"
              className="h-7 gap-1 px-2 text-xs text-zinc-400 hover:bg-red-950/50 hover:text-red-300 disabled:pointer-events-none disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </Button>
          </div>
          <span className="text-[11px] text-zinc-500">Case-sensitive</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
