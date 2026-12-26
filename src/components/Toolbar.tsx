import { ArrowRightLeft, Braces, Copy, Download, Trash2 } from 'lucide-react';
import type {
  FileExtension,
  ProtectionRuleKey,
  ProtectionRules,
  TransformMode,
} from '../conversion/types';
import { ConversionRules } from './ConversionRules';
import { EditorControls } from './EditorControls';
import { FileExtensionSelector } from './FileExtensionSelector';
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
    <header className="shrink-0 border-b border-gray-800 bg-gray-900 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left group: brand mark + primary actions + rules + extension */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-2 flex items-center gap-2 select-none whitespace-nowrap shrink-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-lime-400/15 border border-lime-400/35 transition-colors duration-150 hover:bg-lime-400/20">
              <Braces className="h-3.5 w-3.5 text-lime-400" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-gray-100">
              MCText
            </span>
          </div>

          <div className="hidden h-5 w-px bg-gray-800 sm:block mr-1" aria-hidden="true" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="default"
                onClick={onConvert}
                aria-label="Convert"
                className="relative"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Convert</span>
                {!autoConvert && isDirty && (
                  <span
                    className="ml-0.5 text-[10px] font-bold text-gray-950"
                    aria-label="Pending changes"
                  >
                    •
                  </span>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Run conversion manually (Ctrl/Cmd + Enter)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                onClick={onCopyOutput}
                disabled={!hasOutput}
                aria-label="Copy Output"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Output</span>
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
                className="text-gray-400 hover:text-red-300 hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Clear both editors</TooltipContent>
          </Tooltip>

          <div className="hidden h-5 w-px bg-gray-800 lg:block mx-0.5" aria-hidden="true" />

          <ConversionRules
            rules={rules}
            mode={mode}
            onToggleRule={onToggleRule}
            onEnableAll={onEnableAllRules}
            onDisableAll={onDisableAllRules}
            onModeChange={onModeChange}
          />

          <FileExtensionSelector value={extension} onChange={onExtensionChange} />
        </div>

        {/* Right group: auto convert, wrap text, font size */}
        <EditorControls
          autoConvert={autoConvert}
          onAutoConvertChange={onAutoConvertChange}
          wrapText={wrapText}
          onWrapTextChange={onWrapTextChange}
          fontSize={fontSize}
          onFontSizeChange={onFontSizeChange}
        />
      </div>
    </header>
  );
}
