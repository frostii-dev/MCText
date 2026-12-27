import { FileCode2 } from 'lucide-react';
import { FILE_EXTENSION_OPTIONS, type FileExtension } from '../conversion/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface FileExtensionSelectorProps {
  value: FileExtension;
  onChange: (extension: FileExtension) => void;
}

export function FileExtensionSelector({ value, onChange }: FileExtensionSelectorProps) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as FileExtension)}>
      <SelectTrigger
        aria-label="File Extension"
        className="w-[104px] px-2 font-mono text-xs"
      >
        <div className="flex items-center gap-1.5 truncate">
          <FileCode2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          <SelectValue placeholder=".yaml" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {FILE_EXTENSION_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono">
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
