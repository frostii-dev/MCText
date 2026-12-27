import { Braces, Copy, Download, Trash2 } from 'lucide-react';
import type {
  ConversionPreset,
  ExclusionRule,
  FileExtension,
  KeyPathFilterConfig,
  KeyPathFilterMode,
  KeyPathRule,
  ProtectionRuleKey,
  ProtectionRules,
  TransformMode,
} from '../conversion/types';
import { ConversionRules } from './ConversionRules';
import { EditorControls } from './EditorControls';
import { ExcludedStringsPopover } from './ExcludedStringsPopover';
import { FileExtensionSelector } from './FileExtensionSelector';
import { KeyPathsPopover } from './KeyPathsPopover';
import { PresetsPopover } from './PresetsPopover';
import { Button } from './ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface ToolbarProps {
  extension: FileExtension;
  onExtensionChange: (ext: FileExtension) => void;
  rules: ProtectionRules;
  mode: TransformMode;
  onToggleRule: (key: ProtectionRuleKey) => void;
  onEnableAllRules: () => void;
  onDisableAllRules: () => void;
  onModeChange: (mode: TransformMode) => void;
  exclusions: ExclusionRule[];
  onAddExclusion: () => string;
  onUpdateExclusion: (
    id: string,
    patch: Partial<Pick<ExclusionRule, 'pattern' | 'mode' | 'enabled'>>
  ) => void;
  onRemoveExclusion: (id: string) => void;
  keyPathFilter: KeyPathFilterConfig;
  availableKeyPaths: string[];
  onKeyPathModeChange: (mode: KeyPathFilterMode) => void;
  onAddKeyPathRule: (pattern?: string) => string;
  onUpdateKeyPathRule: (id: string, patch: Partial<Pick<KeyPathRule, 'pattern' | 'enabled'>>) => void;
  onRemoveKeyPathRule: (id: string) => void;
  presets: ConversionPreset[];
  activePresetId: string | null;
  isPresetModified: boolean;
  onApplyPreset: (id: string) => void;
  onSavePreset: (name: string) => void;
  onUpdateCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  autoConvert: boolean;
  onAutoConvertChange: (value: boolean) => void;
  wrapText: boolean;
  onWrapTextChange: (value: boolean) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  hasInput: boolean;
  hasOutput: boolean;
  isDirty: boolean;
  onConvert: () => void;
  onCopyOutput: () => void;
  onDownload: () => void;
  onRequestClear: () => void;
}

export function Toolbar({
  extension,
  onExtensionChange,
  rules,
  mode,
  onToggleRule,
  onEnableAllRules,
  onDisableAllRules,
  onModeChange,
  exclusions,
  onAddExclusion,
  onUpdateExclusion,
  onRemoveExclusion,
  keyPathFilter,
  availableKeyPaths,
  onKeyPathModeChange,
  onAddKeyPathRule,
  onUpdateKeyPathRule,
  onRemoveKeyPathRule,
  presets,
  activePresetId,
  isPresetModified,
  onApplyPreset,
  onSavePreset,
  onUpdateCustomPreset,
  onDeleteCustomPreset,
  autoConvert,
  onAutoConvertChange,
  wrapText,
  onWrapTextChange,
  fontSize,
  onFontSizeChange,
  hasInput,
  hasOutput,
  isDirty,
  onConvert,
  onCopyOutput,
  onDownload,
  onRequestClear,
}: ToolbarProps) {
  return (
    <header className="shrink-0 border-b border-zinc-800 bg-zinc-900 px-2.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {/* Left group: brand mark + primary actions + rules + exclusions + paths + presets + extension */}
        <div className="flex flex-wrap items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="mr-0.5 flex items-center gap-1.5 select-none whitespace-nowrap shrink-0">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-lime-400/15 border border-lime-400/35 transition-colors duration-150 hover:bg-lime-400/20">
                  <Braces className="h-3.5 w-3.5 text-lime-400" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  MC Text
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent>MC Text — Minecraft Config Text Converter</TooltipContent>
          </Tooltip>

          <div className="hidden h-5 w-px bg-zinc-800 sm:block" aria-hidden="true" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                onClick={onCopyOutput}
                disabled={!hasOutput}
                aria-label="Copy Output"
                className="px-2"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy converted output to clipboard</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                onClick={onDownload}
                disabled={!hasOutput}
                aria-label="Download"
                className="px-2"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Download converted file ({extension})</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                onClick={onRequestClear}
                disabled={!hasInput && !hasOutput}
                aria-label="Clear"
                className="px-2 text-zinc-400 hover:text-red-300 hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Clear both editors</TooltipContent>
          </Tooltip>

          <div className="hidden h-5 w-px bg-zinc-800 lg:block" aria-hidden="true" />

          <ConversionRules
            rules={rules}
            mode={mode}
            onToggleRule={onToggleRule}
            onEnableAll={onEnableAllRules}
            onDisableAll={onDisableAllRules}
            onModeChange={onModeChange}
          />

          <ExcludedStringsPopover
            exclusions={exclusions}
            onAddExclusion={onAddExclusion}
            onUpdateExclusion={onUpdateExclusion}
            onRemoveExclusion={onRemoveExclusion}
          />

          <KeyPathsPopover
            keyPathFilter={keyPathFilter}
            availableKeyPaths={availableKeyPaths}
            onModeChange={onKeyPathModeChange}
            onAddRule={onAddKeyPathRule}
            onUpdateRule={onUpdateKeyPathRule}
            onRemoveRule={onRemoveKeyPathRule}
          />

          <PresetsPopover
            presets={presets}
            activePresetId={activePresetId}
            isPresetModified={isPresetModified}
            onApplyPreset={onApplyPreset}
            onSavePreset={onSavePreset}
            onUpdateCustomPreset={onUpdateCustomPreset}
            onDeleteCustomPreset={onDeleteCustomPreset}
          />

          <FileExtensionSelector value={extension} onChange={onExtensionChange} />
        </div>

        {/* Right group: convert + auto convert, wrap text, font size */}
        <EditorControls
          autoConvert={autoConvert}
          onAutoConvertChange={onAutoConvertChange}
          onConvert={onConvert}
          isDirty={isDirty}
          wrapText={wrapText}
          onWrapTextChange={onWrapTextChange}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
        />
      </div>
    </header>
  );
}
