import { FileCode2 } from 'lucide-react';
import {
  FILE_EXTENSION_SELECTOR_OPTIONS,
  normalizeFormat,
  type FileExtension,
} from '../conversion/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface FileExtensionSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: FileExtension;
  onChange: (extension: FileExtension) => void;
}

export function FileExtensionSelector({
  open,
  onOpenChange,
  value,
  onChange,
}: FileExtensionSelectorProps) {
  const selectedValue: FileExtension = normalizeFormat(value) === 'yaml' ? '.yaml' : value;
  const selectedLabel =
    FILE_EXTENSION_SELECTOR_OPTIONS.find((opt) => opt.value === selectedValue)?.label ?? value;

  return (
    <Select
      open={open}
      onOpenChange={onOpenChange}
      value={selectedValue}
      onValueChange={(next) => {
        if (next === '.yaml' && normalizeFormat(value) === 'yaml') {
          return;
        }
        onChange(next as FileExtension);
      }}
    >
      <SelectTrigger
        aria-label="File Extension"
        className="h-[var(--toolbar-control-height)] w-[192px] rounded-none border border-zinc-800 bg-zinc-950/80 px-2.5 text-xs hover:border-zinc-700 hover:bg-zinc-800/80 data-[state=open]:bg-zinc-800"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <FileCode2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          <SelectValue placeholder="YAML (.yaml, .yml)">{selectedLabel}</SelectValue>
        </div>
      </SelectTrigger>
      <SelectContent className="min-w-[198px]">
        {FILE_EXTENSION_SELECTOR_OPTIONS.map((opt) => (
          <SelectItem
            key={opt.value}
            value={opt.value}
            className="whitespace-nowrap"
          >
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
