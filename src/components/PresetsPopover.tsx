import { Bookmark, Check, RefreshCw, Save, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { TRANSFORM_MODES, type ConversionPreset } from '../conversion/types';
import { Button } from './ui/button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

interface PresetsPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presets: ConversionPreset[];
  activePresetId: string | null;
  isPresetModified: boolean;
  onApplyPreset: (id: string) => void;
  onSavePreset: (name: string) => void;
  onUpdateCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

function summarizePreset(preset: ConversionPreset): string {
  const modeLabel =
    TRANSFORM_MODES.find((m) => m.value === preset.mode)?.label ?? preset.mode;
  const activeRulesCount = Object.values(preset.rules).filter(Boolean).length;
  const exclCount = preset.exclusions.filter((e) => e.enabled && e.pattern.length > 0).length;
  const pathCount = preset.keyPathFilter.rules.filter(
    (r) => r.enabled && r.pattern.trim().length > 0
  ).length;
  const pathPart =
    preset.keyPathFilter.mode === 'include'
      ? `Include ${pathCount} ${pathCount === 1 ? 'path' : 'paths'}`
      : pathCount > 0
        ? `Skip ${pathCount} ${pathCount === 1 ? 'path' : 'paths'}`
        : 'All paths';

  return `${modeLabel} · ${activeRulesCount}/6 rules · ${exclCount} excl · ${pathPart}`;
}

export function PresetsPopover({
  open,
  onOpenChange,
  presets,
  activePresetId,
  isPresetModified,
  onApplyPreset,
  onSavePreset,
  onUpdateCustomPreset,
  onDeleteCustomPreset,
}: PresetsPopoverProps) {
  const [newName, setNewName] = useState('');

  const activePreset = activePresetId
    ? presets.find((p) => p.id === activePresetId) ?? null
    : null;

  const handleCreateSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNewName('');
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-full gap-1.5 rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 data-[state=open]:bg-zinc-800 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
          aria-label={
            activePreset
              ? `Presets (${activePreset.name}${isPresetModified ? ', modified' : ''})`
              : 'Presets'
          }
        >
          <Bookmark className="h-3.5 w-3.5 text-lime-400" />
          <span>Presets</span>
          {activePreset && (
            <span
              className={`h-1.5 w-1.5 rounded-none ${
                isPresetModified ? 'bg-amber-400' : 'bg-lime-400'
              }`}
              aria-hidden="true"
            />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[400px] max-w-[calc(100vw-2rem)] p-3">
        <div className="mb-2.5 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-100">Rule & Exclusion Presets</h3>
            <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
              Switch or save snapshots of mode, protection rules, exclusions, and key paths.
            </p>
          </div>
          {activePreset && (
            <span
              className={`shrink-0 rounded-none border px-1.5 py-0.5 text-[10px] font-medium ${
                isPresetModified
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-lime-400/30 bg-lime-400/10 text-lime-300'
              }`}
            >
              {isPresetModified ? 'Modified' : 'Active'}
            </span>
          )}
        </div>

        <div className="max-h-[245px] space-y-1.5 overflow-y-auto pr-0.5">
          {presets.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <div
                key={preset.id}
                data-testid={`preset-item-${preset.id}`}
                className={`group flex items-center justify-between gap-2 rounded-none border p-2 transition-colors ${
                  isActive
                    ? isPresetModified
                      ? 'border-amber-500/40 bg-zinc-950/90'
                      : 'border-lime-400/40 bg-lime-400/[0.06]'
                    : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                >
                  <div className="flex items-center gap-1.5">
                    {isActive && (
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isPresetModified ? 'text-amber-400' : 'text-lime-400'
                        }`}
                      />
                    )}
                    <span className="truncate text-xs font-medium text-zinc-100">
                      {preset.name}
                    </span>
                    <span className="shrink-0 rounded-none border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-zinc-400">
                      {preset.builtIn ? 'Built-in' : 'Custom'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                    {summarizePreset(preset)}
                  </p>
                </button>

                {!preset.builtIn && (
                  <div className="flex shrink-0 items-center gap-1">
                    {isActive && isPresetModified && (
                      <button
                        type="button"
                        onClick={() => onUpdateCustomPreset(preset.id)}
                        title="Update preset with current settings"
                        aria-label={`Update preset ${preset.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-none border border-lime-400/30 bg-lime-400/10 text-lime-300 transition-colors hover:bg-lime-400/20 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPreset(preset.id)}
                      title="Delete preset"
                      aria-label={`Delete preset ${preset.name}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-none text-zinc-400 transition-colors hover:bg-red-950/50 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleCreateSubmit}
          className="mt-2.5 flex items-center gap-1.5 border-t border-zinc-800 pt-2.5"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Save current settings as preset..."
            aria-label="New preset name"
            maxLength={48}
            className="h-7 min-w-0 flex-1 rounded-none border border-zinc-700/80 bg-zinc-900 px-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-lime-400 focus:outline-none focus:ring-1 focus:ring-lime-400/30"
          />
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={newName.trim().length === 0}
            className="h-7 shrink-0 gap-1 border border-lime-400/25 bg-lime-400/10 px-2.5 text-xs text-lime-300 hover:bg-lime-400/20 hover:text-lime-200 disabled:opacity-45"
          >
            <Save className="h-3 w-3" />
            <span>Save</span>
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
