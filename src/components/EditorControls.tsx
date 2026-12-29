import { ArrowRightLeft, RefreshCw, WrapText } from 'lucide-react';
import { Button } from './ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16, 18, 20];

interface EditorControlsProps {
  autoConvert: boolean;
  onAutoConvertChange: (value: boolean) => void;
  onConvert: () => void;
  isDirty: boolean;
  wrapText: boolean;
  onWrapTextChange: (value: boolean) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  fontSizeOpen: boolean;
  onFontSizeOpenChange: (open: boolean) => void;
}

export function EditorControls({
  autoConvert,
  onAutoConvertChange,
  onConvert,
  isDirty,
  wrapText,
  onWrapTextChange,
  fontSize,
  onFontSizeChange,
  fontSizeOpen,
  onFontSizeOpenChange,
}: EditorControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Unified segmented conversion controls: manual Convert + Auto Convert toggle */}
      <div
        role="group"
        aria-label="Conversion controls"
        className="inline-flex h-8 items-stretch rounded-md border border-zinc-800 bg-zinc-950/80"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={`inline-flex h-full ${autoConvert ? 'cursor-not-allowed' : ''}`}
              tabIndex={autoConvert ? 0 : undefined}
            >
              <Button
                type="button"
                variant={autoConvert ? 'ghost' : 'default'}
                size="sm"
                disabled={autoConvert}
                onClick={onConvert}
                aria-label="Convert"
                className={
                  autoConvert
                    ? 'relative h-full rounded-l-[5px] rounded-r-none border-0 bg-transparent px-2 text-xs font-medium text-zinc-500 shadow-none transition-colors active:scale-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0 disabled:opacity-80'
                    : 'relative h-full rounded-l-[5px] rounded-r-none border-0 px-2 text-xs font-semibold shadow-none transition-colors active:scale-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0'
                }
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Convert</span>
                {!autoConvert && isDirty && (
                  <span
                    className="ml-0.5 text-[10px] font-bold text-zinc-950"
                    aria-label="Pending changes"
                  >
                    •
                  </span>
                )}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {autoConvert
              ? 'Automatic conversion is enabled. Disable Auto Convert to convert manually.'
              : 'Run conversion manually (Ctrl/Cmd + Enter)'}
          </TooltipContent>
        </Tooltip>

        <div className="w-px shrink-0 bg-zinc-800" aria-hidden="true" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={autoConvert}
              onClick={() => onAutoConvertChange(!autoConvert)}
              className={
                autoConvert
                  ? 'h-full rounded-r-[5px] rounded-l-none border-0 bg-lime-400/15 px-2 text-xs font-medium text-lime-300 shadow-none transition-colors hover:bg-lime-400/20 hover:text-lime-200 active:bg-lime-400/25 active:scale-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0'
                  : 'h-full rounded-r-[5px] rounded-l-none border-0 bg-transparent px-2 text-xs font-medium text-zinc-400 shadow-none transition-colors hover:bg-zinc-800/70 hover:text-zinc-100 active:scale-100 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0'
              }
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Auto Convert</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {autoConvert
              ? 'Automatically reconverts after changes (debounced).'
              : 'Auto Convert is off. Click Convert to update output.'}
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="hidden h-5 w-px bg-zinc-800 sm:block" aria-hidden="true" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={wrapText ? 'secondary' : 'outline'}
            size="default"
            aria-label="Wrap Text"
            aria-pressed={wrapText}
            onClick={() => onWrapTextChange(!wrapText)}
            className={
              wrapText
                ? 'px-2 border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700/90'
                : 'px-2 text-zinc-400 hover:text-zinc-100'
            }
          >
            <WrapText className="h-3.5 w-3.5" />
            <span>Wrap</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Toggle word wrapping in both editors</TooltipContent>
      </Tooltip>

      <Select
        open={fontSizeOpen}
        onOpenChange={onFontSizeOpenChange}
        value={String(fontSize)}
        onValueChange={(next) => onFontSizeChange(Number(next))}
      >
        <SelectTrigger
          aria-label="Editor Font Size"
          className="w-[72px] shrink-0 gap-1 px-2 tabular-nums"
        >
          <SelectValue>{fontSize}px</SelectValue>
        </SelectTrigger>
        <SelectContent align="end" className="min-w-[4.75rem]">
          {FONT_SIZE_OPTIONS.map((size) => (
            <SelectItem key={size} value={String(size)} className="tabular-nums">
              {size}px
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
