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
}: EditorControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Grouped conversion controls: manual Convert + Auto Convert toggle */}
      <div
        role="group"
        aria-label="Conversion controls"
        className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950/50 p-0.5"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className="inline-flex"
              tabIndex={autoConvert ? 0 : undefined}
            >
              <Button
                type="button"
                variant={autoConvert ? 'secondary' : 'default'}
                size="sm"
                disabled={autoConvert}
                onClick={onConvert}
                aria-label="Convert"
                className={
                  autoConvert
                    ? 'relative border-zinc-800 bg-zinc-800/60 text-zinc-500 disabled:opacity-75'
                    : 'relative'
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

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={autoConvert ? 'secondary' : 'outline'}
              size="sm"
              aria-pressed={autoConvert}
              onClick={() => onAutoConvertChange(!autoConvert)}
              className={
                autoConvert
                  ? 'border-lime-400/40 bg-lime-400/15 text-lime-300 hover:bg-lime-400/20 hover:border-lime-400/55 active:bg-lime-400/25'
                  : 'border-zinc-800 text-zinc-400 hover:text-zinc-100'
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

      <div className="hidden h-5 w-px bg-zinc-800 sm:block mx-0.5" aria-hidden="true" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={wrapText ? 'secondary' : 'outline'}
            size="default"
            aria-pressed={wrapText}
            onClick={() => onWrapTextChange(!wrapText)}
            className={
              wrapText
                ? 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700/90'
                : 'text-zinc-400 hover:text-zinc-100'
            }
          >
            <WrapText className="h-3.5 w-3.5" />
            <span>Wrap Text</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Toggle word wrapping in both editors</TooltipContent>
      </Tooltip>

      <Select
        value={String(fontSize)}
        onValueChange={(next) => onFontSizeChange(Number(next))}
      >
        <SelectTrigger
          aria-label="Editor Font Size"
          className="w-[74px] tabular-nums"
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
