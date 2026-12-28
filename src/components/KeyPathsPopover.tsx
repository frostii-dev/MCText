import { AlertTriangle, FolderTree, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { KeyPathFilterConfig, KeyPathFilterMode, KeyPathRule } from '../conversion/types';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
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
}: KeyPathsPopoverProps) {
  const pendingFocusIdRef = useRef<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const { mode, rules } = keyPathFilter;
  const activeRules = rules.filter((r) => r.enabled && r.pattern.trim().length > 0);
  const activeCount = activeRules.length;
  const isIncludeEmpty = mode === 'include' && activeCount === 0;

  useEffect(() => {
    const focusId = pendingFocusIdRef.current;
    if (!focusId || !open) return;
    const raf = window.requestAnimationFrame(() => {
      inputRefs.current.get(focusId)?.focus();
      pendingFocusIdRef.current = null;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [rules.length, open]);

  const handleAddEmpty = () => {
    const id = onAddRule('');
    pendingFocusIdRef.current = id;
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

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          className="gap-1.5 px-2"
          aria-label={`Key Paths (${mode === 'include' ? 'Include Only' : 'Exclude Matching'}, ${activeCount} active)`}
        >
          <FolderTree className="h-3.5 w-3.5 text-lime-400" />
          <span>Key Paths</span>
          {(rules.length > 0 || mode === 'include') && (
            <span
              className={`text-[11px] font-normal tabular-nums ${
                isIncludeEmpty ? 'text-amber-400' : 'text-zinc-400'
              }`}
            >
              {mode === 'include' ? `Only ${activeCount}` : `${activeCount}/${rules.length}`}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[460px] max-w-[calc(100vw-2rem)] p-3">
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-100">Key-Path Filtering</h3>
            <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
              Target or skip specific config keys and nested paths during conversion.
            </p>
          </div>
          <span className="shrink-0 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
            {activeCount} active
          </span>
        </div>

        {/* Mode segmented toggle */}
        <div
          role="radiogroup"
          aria-label="Key-path filtering mode"
          className="mb-2.5 grid grid-cols-2 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-1"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'exclude'}
            onClick={() => onModeChange('exclude')}
            className={`rounded px-2 py-1.5 text-xs transition-colors cursor-pointer ${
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
            className={`rounded px-2 py-1.5 text-xs transition-colors cursor-pointer ${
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
            className="mb-2.5 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-300"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Include Only mode has 0 active paths. All string values stay unchanged until you add or
              enable a path.
            </span>
          </div>
        )}

        {/* Rule rows */}
        <div className="max-h-[195px] space-y-1.5 overflow-y-auto pr-0.5">
          {rules.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-3.5 text-center">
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
                className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950/70 p-2"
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
                  className="h-7 min-w-0 flex-1 rounded border border-zinc-700/80 bg-zinc-900 px-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-lime-400 focus:outline-none focus:ring-1 focus:ring-lime-400/30"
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
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-zinc-400 transition-colors duration-150 hover:bg-red-950/50 hover:text-red-300 focus:outline-none focus:ring-1 focus:ring-lime-400 cursor-pointer"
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
            <div className="flex max-h-[82px] flex-wrap gap-1 overflow-y-auto pr-0.5">
              {availableKeyPaths.slice(0, 18).map((path) => {
                const isSelected = activeRules.some((r) => r.pattern.trim() === path);
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => handleToggleQuickPath(path)}
                    aria-pressed={isSelected}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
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

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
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
          <span className="font-mono text-[10px] text-zinc-500">
            Supports *, **, [0], [*]
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
