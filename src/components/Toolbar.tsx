import { Copy, Download, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import type {
  ConversionPreset,
  ExclusionRule,
  FieldNameExclusion,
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
import { MCTextLogo } from './MCTextLogo';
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
    patch: Partial<Pick<ExclusionRule, 'pattern' | 'mode' | 'enabled' | 'negate'>>
  ) => void;
  onRemoveExclusion: (id: string) => void;
  onClearExclusions: () => void;
  fieldNameExclusions: FieldNameExclusion[];
  onAddFieldNameExclusion: () => string;
  onUpdateFieldNameExclusion: (
    id: string,
    patch: Partial<Pick<FieldNameExclusion, 'pattern' | 'mode' | 'enabled'>>
  ) => void;
  onRemoveFieldNameExclusion: (id: string) => void;
  onClearFieldNameExclusions: () => void;
  keyPathFilter: KeyPathFilterConfig;
  availableKeyPaths: string[];
  onKeyPathModeChange: (mode: KeyPathFilterMode) => void;
  onAddKeyPathRule: (pattern?: string) => string;
  onUpdateKeyPathRule: (id: string, patch: Partial<Pick<KeyPathRule, 'pattern' | 'enabled'>>) => void;
  onRemoveKeyPathRule: (id: string) => void;
  onClearKeyPathRules: () => void;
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

export type ToolbarMenuId =
  | 'conversionRules'
  | 'excludedStrings'
  | 'keyPaths'
  | 'presets'
  | 'fileExtension'
  | 'fontSize';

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
  onClearExclusions,
  fieldNameExclusions,
  onAddFieldNameExclusion,
  onUpdateFieldNameExclusion,
  onRemoveFieldNameExclusion,
  onClearFieldNameExclusions,
  keyPathFilter,
  availableKeyPaths,
  onKeyPathModeChange,
  onAddKeyPathRule,
  onUpdateKeyPathRule,
  onRemoveKeyPathRule,
  onClearKeyPathRules,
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
  const [activeMenu, setActiveMenu] = useState<ToolbarMenuId | null>(null);

  const handleMenuOpenChange = useCallback((menuId: ToolbarMenuId, nextOpen: boolean) => {
    setActiveMenu((current) => {
      if (nextOpen) return menuId;
      return current === menuId ? null : current;
    });
  }, []);

  return (
    <header className="flex min-h-[var(--toolbar-height)] shrink-0 items-center border-b border-zinc-800 bg-zinc-900 px-2 py-1.5 lg:h-[var(--toolbar-height)] lg:py-0">
      <div className="flex w-full flex-wrap items-center justify-between gap-1.5 lg:flex-nowrap">
        {/* Left groups: brand mark + File group + Rules group + Format selector */}
        <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex h-[var(--toolbar-control-height)] shrink-0 select-none items-center gap-1.5 pr-1 whitespace-nowrap">
                <MCTextLogo className="h-7 w-7 shrink-0" />
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  MC Text
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent>MCText — Minecraft Config Text Converter</TooltipContent>
          </Tooltip>

          {/* File group: [ Copy | Download | Clear ] */}
          <div
            role="group"
            aria-label="File actions"
            className="inline-flex h-[var(--toolbar-control-height)] items-stretch rounded-none border border-zinc-800 bg-zinc-950/80"
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onCopyOutput}
                  disabled={!hasOutput}
                  aria-label="Copy Output"
                  className="h-full rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Copy converted output to clipboard</TooltipContent>
            </Tooltip>

            <div className="w-px shrink-0 bg-divider" aria-hidden="true" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onDownload}
                  disabled={!hasOutput}
                  aria-label="Download"
                  className="h-full rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Download converted file ({extension})</TooltipContent>
            </Tooltip>

            <div className="w-px shrink-0 bg-divider" aria-hidden="true" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onRequestClear}
                  disabled={!hasInput && !hasOutput}
                  aria-label="Clear"
                  className="h-full rounded-none border-0 bg-transparent px-2 text-xs text-zinc-400 shadow-none hover:bg-red-950/50 hover:text-red-300 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Clear both editors</TooltipContent>
            </Tooltip>
          </div>

          {/* Rules group: [ Rules | Excluded Strings | Key Paths | Presets ] */}
          <div
            role="group"
            aria-label="Conversion rules and filters"
            className="inline-flex h-[var(--toolbar-control-height)] items-stretch rounded-none border border-zinc-800 bg-zinc-950/80"
          >
            <ConversionRules
              open={activeMenu === 'conversionRules'}
              onOpenChange={(nextOpen) => handleMenuOpenChange('conversionRules', nextOpen)}
              rules={rules}
              mode={mode}
              onToggleRule={onToggleRule}
              onEnableAll={onEnableAllRules}
              onDisableAll={onDisableAllRules}
              onModeChange={onModeChange}
            />

            <div className="w-px shrink-0 bg-divider" aria-hidden="true" />

            <ExcludedStringsPopover
              open={activeMenu === 'excludedStrings'}
              onOpenChange={(nextOpen) => handleMenuOpenChange('excludedStrings', nextOpen)}
              exclusions={exclusions}
              onAddExclusion={onAddExclusion}
              onUpdateExclusion={onUpdateExclusion}
              onRemoveExclusion={onRemoveExclusion}
              onClearExclusions={onClearExclusions}
            />

            <div className="w-px shrink-0 bg-divider" aria-hidden="true" />

            <KeyPathsPopover
              open={activeMenu === 'keyPaths'}
              onOpenChange={(nextOpen) => handleMenuOpenChange('keyPaths', nextOpen)}
              keyPathFilter={keyPathFilter}
              availableKeyPaths={availableKeyPaths}
              onModeChange={onKeyPathModeChange}
              onAddRule={onAddKeyPathRule}
              onUpdateRule={onUpdateKeyPathRule}
              onRemoveRule={onRemoveKeyPathRule}
              onClearRules={onClearKeyPathRules}
              fieldNameExclusions={fieldNameExclusions}
              onAddFieldNameExclusion={onAddFieldNameExclusion}
              onUpdateFieldNameExclusion={onUpdateFieldNameExclusion}
              onRemoveFieldNameExclusion={onRemoveFieldNameExclusion}
              onClearFieldNameExclusions={onClearFieldNameExclusions}
            />

            <div className="w-px shrink-0 bg-divider" aria-hidden="true" />

            <PresetsPopover
              open={activeMenu === 'presets'}
              onOpenChange={(nextOpen) => handleMenuOpenChange('presets', nextOpen)}
              presets={presets}
              activePresetId={activePresetId}
              isPresetModified={isPresetModified}
              onApplyPreset={onApplyPreset}
              onSavePreset={onSavePreset}
              onUpdateCustomPreset={onUpdateCustomPreset}
              onDeleteCustomPreset={onDeleteCustomPreset}
            />
          </div>

          <FileExtensionSelector
            open={activeMenu === 'fileExtension'}
            onOpenChange={(nextOpen) => handleMenuOpenChange('fileExtension', nextOpen)}
            value={extension}
            onChange={onExtensionChange}
          />
        </div>

        {/* Right group: [ Convert | Auto Convert | Wrap | Font Size ] */}
        <EditorControls
          autoConvert={autoConvert}
          onAutoConvertChange={onAutoConvertChange}
          onConvert={onConvert}
          isDirty={isDirty}
          wrapText={wrapText}
          onWrapTextChange={onWrapTextChange}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
          fontSizeOpen={activeMenu === 'fontSize'}
          onFontSizeOpenChange={(nextOpen) => handleMenuOpenChange('fontSize', nextOpen)}
        />
      </div>
    </header>
  );
}
