import { AlertCircle, AlertTriangle, FolderTree, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { validateFieldNameExclusion } from '../conversion/fieldNameExclusions';
import type {
  ExclusionMatchMode,
  FieldNameExclusion,
  KeyPathFilterConfig,
  KeyPathFilterMode,
  KeyPathRule,
} from '../conversion/types';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';

interface KeyPathsPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  keyPathFilter: KeyPathFilterConfig;
  availableKeyPaths: string[];
  onModeChange: (mode: KeyPathFilterMode) => void;
  onAddRule: (pattern?: string) => string;
  onUpdateRule: (id: string, patch: Partial<Pick<KeyPathRule, 'pattern' | 'enabled'>>) => void;
  onRemoveRule: (id: string) => void;
  onClearRules: () => void;
  fieldNameExclusions: FieldNameExclusion[];
  onAddFieldNameExclusion: () => string;
  onUpdateFieldNameExclusion: (
    id: string,
    patch: Partial<Pick<FieldNameExclusion, 'pattern' | 'mode' | 'enabled'>>
  ) => void;
  onRemoveFieldNameExclusion: (id: string) => void;
  onClearFieldNameExclusions: () => void;
}

export function KeyPathsPopover({
  open,
  onOpenChange,
  keyPathFilter,
  availableKeyPaths,
  onModeChange,
  onAddRule,
  onUpdateRule,
  onRemoveRule,
  onClearRules,
  fieldNameExclusions,
  onAddFieldNameExclusion,
  onUpdateFieldNameExclusion,
  onRemoveFieldNameExclusion,
  onClearFieldNameExclusions,
}: KeyPathsPopoverProps) {
  const [openRowSelectId, setOpenRowSelectId] = useState<string | null>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const pendingFieldFocusIdRef = useRef<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const fieldInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const { mode, rules } = keyPathFilter;
  const activeRules = rules.filter((r) => r.enabled && r.pattern.trim().length > 0);
  const activeCount = activeRules.length;
  const isIncludeEmpty = mode === 'include' && activeCount === 0;

  const activeFieldCount = fieldNameExclusions.filter((item) => {
    if (!item.enabled || item.pattern.length === 0) return false;
    return validateFieldNameExclusion(item.pattern, item.mode).valid;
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
  }, [rules.length, open]);

  useEffect(() => {
    const focusId = pendingFieldFocusIdRef.current;
    if (!focusId || !open) return;
    const raf = window.requestAnimationFrame(() => {
      fieldInputRefs.current.get(focusId)?.focus();
      pendingFieldFocusIdRef.current = null;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [fieldNameExclusions.length, open]);

  const handleAddEmpty = () => {
    const id = onAddRule('');
    pendingFocusIdRef.current = id;
  };

  const handleAddFieldName = () => {
    const id = onAddFieldNameExclusion();
    pendingFieldFocusIdRef.current = id;
  };

  const handleToggleQuickPath = (path: string) => {
    const existing = rules.find((r) => r.pattern.trim() === path);
    if (!existing) {
      onAddRule(path);
      return;
    }
    if (!existing.enabled) {
      onUpdateRule(existing.id, { enabled: true });
      return;
    }
    onRemoveRule(existing.id);
  };

  const isSelectPortalTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-mctext-fieldname-select="true"]'));
  };

  const totalActiveCount = activeCount + activeFieldCount;
  const showTriggerBadge =
    rules.length > 0 || fieldNameExclusions.length > 0 || mode === 'include';

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-full gap-1.5 rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 data-[state=open]:bg-zinc-800 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
          aria-label={`Key Paths (${mode === 'include' ? 'Include Only' : 'Exclude Matching'}, ${activeCount} paths active, ${activeFieldCount} field names active)`}
        >
          <FolderTree className="h-3.5 w-3.5 text-lime-400" />
          <span>Key Paths</span>
          {showTriggerBadge && (
            <span
              className={`text-[11px] font-normal tabular-nums ${
                isIncludeEmpty ? 'text-amber-400' : 'text-zinc-400'
              }`}
            >
              {mode === 'include'
                ? activeFieldCount > 0
                  ? `Only ${activeCount} · -${activeFieldCount}`
                  : `Only ${activeCount}`
                : `${totalActiveCount}/${rules.length + fieldNameExclusions.length}`}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="max-h-[calc(100vh-5rem)] w-[480px] max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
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
        {/* Section 1: Full Key-Path Filtering */}
        <div>
          <div className="mb-2.5 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-zinc-100">Key-Path Filtering</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                Target or skip specific config keys and nested paths during conversion.
              </p>
            </div>
            <span className="shrink-0 rounded-none border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
              {activeCount} active
            </span>
          </div>

          {/* Mode segmented toggle */}
          <div
            role="radiogroup"
            aria-label="Key-path filtering mode"
            className="mb-2.5 grid grid-cols-2 gap-1 rounded-none border border-zinc-800 bg-zinc-950 p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'exclude'}
              onClick={() => onModeChange('exclude')}
              className={`rounded-none px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                mode === 'exclude'
                  ? 'border border-lime-400/30 bg-lime-400/15 font-medium text-lime-300'
                  : 'border border-transparent text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
              }`}
            >
              Exclude Matching
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'include'}
              onClick={() => onModeChange('include')}
              className={`rounded-none px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                mode === 'include'
                  ? 'border border-lime-400/30 bg-lime-400/15 font-medium text-lime-300'
                  : 'border border-transparent text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
              }`}
            >
              Include Only
            </button>
          </div>

          {isIncludeEmpty && (
            <div
              role="status"
              className="mb-2.5 flex items-start gap-2 rounded-none border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-300"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Include Only mode has 0 active paths. All string values stay unchanged until you add
                or enable a path.
              </span>
            </div>
          )}

          {/* Rule rows */}
          <div className="max-h-[155px] space-y-1.5 overflow-y-auto pr-0.5">
            {rules.length === 0 ? (
              <div className="rounded-none border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-3 text-center">
                <p className="text-xs text-zinc-400">
                  {mode === 'include'
                    ? 'No included key paths added yet.'
                    : 'No excluded key paths configured.'}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Use dot paths like <span className="font-mono text-zinc-400">messages.**</span> or
                  click a detected path below.
                </p>
              </div>
            ) : (
              rules.map((rule, index) => (
                <div
                  key={rule.id}
                  data-testid={`keypath-row-${index}`}
                  className="flex items-center gap-1.5 rounded-none border border-zinc-800 bg-zinc-950/70 p-2"
                >
                  <input
                    ref={(el) => {
                      if (el) {
                        inputRefs.current.set(rule.id, el);
                      } else {
                        inputRefs.current.delete(rule.id);
                      }
                    }}
                    type="text"
                    value={rule.pattern}
                    onChange={(e) => onUpdateRule(rule.id, { pattern: e.target.value })}
                    placeholder="e.g. messages.** or motd-lines[0]"
                    aria-label={`Key path pattern ${index + 1}`}
                    spellCheck={false}
                    className="h-7 min-w-0 flex-1 rounded-none border border-zinc-700/80 bg-zinc-900 px-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-lime-400 focus:outline-none focus:ring-1 focus:ring-lime-400/30"
                  />

                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(checked) => onUpdateRule(rule.id, { enabled: checked })}
                    aria-label={`Toggle key path ${index + 1}`}
                    className="shrink-0"
                  />

                  <button
                    type="button"
                    onClick={() => onRemoveRule(rule.id)}
                    aria-label={`Remove key path ${index + 1}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors duration-150 hover:bg-red-950/50 hover:text-red-300 focus:outline-none focus:ring-1 focus:ring-lime-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Discovered paths from current document */}
          {availableKeyPaths.length > 0 && (
            <div className="mt-2.5 border-t border-zinc-800/80 pt-2">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                <span>Quick-pick paths from current file</span>
                <span className="text-[10px] text-zinc-500">Click to toggle</span>
              </div>
              <div className="flex max-h-[76px] flex-wrap gap-1 overflow-y-auto pr-0.5">
                {availableKeyPaths.slice(0, 18).map((path) => {
                  const isSelected = activeRules.some((r) => r.pattern.trim() === path);
                  return (
                    <button
                      key={path}
                      type="button"
                      onClick={() => handleToggleQuickPath(path)}
                      aria-pressed={isSelected}
                      className={`rounded-none border px-1.5 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-lime-400/50 bg-lime-400/15 text-lime-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
                      }`}
                    >
                      {path}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddEmpty}
                className="h-7 gap-1.5 border border-lime-400/25 bg-lime-400/10 px-2.5 text-xs text-lime-300 hover:bg-lime-400/20 hover:text-lime-200"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Path</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClearRules}
                disabled={rules.length === 0}
                aria-label="Clear all key paths"
                className="h-7 gap-1 px-2 text-xs text-zinc-400 hover:bg-red-950/50 hover:text-red-300 disabled:pointer-events-none disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </div>
            <span className="font-mono text-[10px] text-zinc-500">Supports *, **, [0], [*]</span>
          </div>
        </div>

        {/* Section 2: Field Names (Immediate Key-Name Exclusions) */}
        <div
          data-testid="field-names-section"
          className="mt-3 border-t border-zinc-800 pt-3"
        >
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-zinc-100">Field Names</h3>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                Always skip the entire value subtree of any matching key name at any depth.
                Overrides Include Only mode.
              </p>
            </div>
            <span className="shrink-0 rounded-none border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
              {activeFieldCount} active
            </span>
          </div>

          <div className="max-h-[165px] space-y-2 overflow-y-auto pr-0.5">
            {fieldNameExclusions.length === 0 ? (
              <div className="rounded-none border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-3 text-center">
                <p className="text-xs text-zinc-400">No field-name exclusions configured.</p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Add a key name like <span className="font-mono text-zinc-400">raw</span> or a
                  regex to keep matching keys untouched.
                </p>
              </div>
            ) : (
              fieldNameExclusions.map((entry, index) => {
                const validation =
                  entry.mode === 'regex' && entry.pattern.length > 0
                    ? validateFieldNameExclusion(entry.pattern, 'regex')
                    : { valid: true, error: null };
                const hasRegexError = !validation.valid;

                return (
                  <div
                    key={entry.id}
                    data-testid={`fieldname-row-${index}`}
                    className={`rounded-none border p-2 transition-colors duration-150 ${
                      hasRegexError
                        ? 'border-red-500/40 bg-zinc-950/80'
                        : 'border-zinc-800 bg-zinc-950/70'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={(el) => {
                          if (el) {
                            fieldInputRefs.current.set(entry.id, el);
                          } else {
                            fieldInputRefs.current.delete(entry.id);
                          }
                        }}
                        type="text"
                        value={entry.pattern}
                        onChange={(e) =>
                          onUpdateFieldNameExclusion(entry.id, { pattern: e.target.value })
                        }
                        placeholder={
                          entry.mode === 'regex'
                            ? 'Regex key name (e.g. ^raw)'
                            : 'Exact key name (e.g. raw)'
                        }
                        aria-label={`Field name pattern ${index + 1}`}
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
                          onUpdateFieldNameExclusion(entry.id, {
                            mode: nextMode as ExclusionMatchMode,
                          })
                        }
                      >
                        <SelectTrigger
                          aria-label={`Field name matching mode ${index + 1}`}
                          className="h-7 w-[142px] shrink-0 px-2 text-[11px]"
                        >
                          <SelectValue>
                            {entry.mode === 'regex' ? 'Regular Expression' : 'Exact Match'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent data-mctext-fieldname-select="true" className="z-[60]">
                          <SelectItem value="exact">Exact Match</SelectItem>
                          <SelectItem value="regex">Regular Expression</SelectItem>
                        </SelectContent>
                      </Select>

                      <Switch
                        checked={entry.enabled}
                        onCheckedChange={(checked) =>
                          onUpdateFieldNameExclusion(entry.id, { enabled: checked })
                        }
                        aria-label={`Toggle field name exclusion ${index + 1}`}
                        className="shrink-0"
                      />

                      <button
                        type="button"
                        onClick={() => onRemoveFieldNameExclusion(entry.id)}
                        aria-label={`Remove field name exclusion ${index + 1}`}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors duration-150 hover:bg-red-950/50 hover:text-red-300 focus:outline-none focus:ring-1 focus:ring-lime-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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

          <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddFieldName}
                className="h-7 gap-1.5 border border-lime-400/25 bg-lime-400/10 px-2.5 text-xs text-lime-300 hover:bg-lime-400/20 hover:text-lime-200"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Field Name</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClearFieldNameExclusions}
                disabled={fieldNameExclusions.length === 0}
                aria-label="Clear all field name exclusions"
                className="h-7 gap-1 px-2 text-xs text-zinc-400 hover:bg-red-950/50 hover:text-red-300 disabled:pointer-events-none disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </div>
            <span className="text-[11px] text-zinc-500">Case-sensitive · Not for .txt</span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
