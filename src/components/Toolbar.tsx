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
    <header className="shrink-0 border-b border-zinc-800 bg-zinc-900 px-2 py-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        {/* Left group: brand mark + primary actions + rules + exclusions + paths + presets + extension */}
        <div className="flex flex-wrap items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="mr-0.5 flex items-center gap-1.5 select-none whitespace-nowrap shrink-0">
                <MCTextLogo className="h-7 w-7 shrink-0 transition-transform duration-150 hover:scale-[1.03]" />
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  MC Text
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent>MCText — Minecraft Config Text Converter</TooltipContent>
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
                className="px-1.5"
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
                className="px-1.5"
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
                className="px-1.5 text-zinc-400 hover:text-red-300 hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Clear both editors</TooltipContent>
          </Tooltip>

          <div className="hidden h-5 w-px bg-zinc-800 lg:block" aria-hidden="true" />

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

          <ExcludedStringsPopover
            open={activeMenu === 'excludedStrings'}
            onOpenChange={(nextOpen) => handleMenuOpenChange('excludedStrings', nextOpen)}
            exclusions={exclusions}
            onAddExclusion={onAddExclusion}
            onUpdateExclusion={onUpdateExclusion}
            onRemoveExclusion={onRemoveExclusion}
            onClearExclusions={onClearExclusions}
          />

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

          <FileExtensionSelector
            open={activeMenu === 'fileExtension'}
            onOpenChange={(nextOpen) => handleMenuOpenChange('fileExtension', nextOpen)}
            value={extension}
            onChange={onExtensionChange}
          />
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
          fontSizeOpen={activeMenu === 'fontSize'}
          onFontSizeOpenChange={(nextOpen) => handleMenuOpenChange('fontSize', nextOpen)}
        />
      </div>
    </header>
  );
}
