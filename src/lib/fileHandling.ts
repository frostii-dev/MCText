import { FILE_EXTENSION_OPTIONS, type FileExtension } from '../conversion/types';

export function getMonacoLanguage(extension: FileExtension): 'json' | 'yaml' | 'ini' {
  const match = FILE_EXTENSION_OPTIONS.find((item) => item.value === extension);
  return match ? match.language : 'yaml';
}

export function getDefaultFilename(extension: FileExtension, importedName?: string | null): string {
  if (importedName && importedName.trim().length > 0) {
    const base = importedName.trim().replace(/\.[^./\\]+$/, '');
    return `${base}.converted${extension}`;
  }
  const match = FILE_EXTENSION_OPTIONS.find((item) => item.value === extension);
  return match ? match.defaultFilename : `config.converted${extension}`;
}

export function detectExtensionFromFilename(filename: string): FileExtension | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return '.json';
  if (lower.endsWith('.yml')) return '.yml';
  if (lower.endsWith('.yaml')) return '.yaml';
  if (lower.endsWith('.properties')) return '.properties';
  return null;
}

export function detectExtensionFromContent(content: string): FileExtension | null {
  const trimmed = content.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return '.json';
    } catch {
      // Not valid JSON, continue checking.
    }
  }
  return null;
}

export function isSupportedUploadFile(file: File): boolean {
  return detectExtensionFromFilename(file.name) !== null;
}

export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }

  // Fallback for environments without async Clipboard API support.
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);

  if (!ok) {
    throw new Error('Clipboard access was denied by the browser.');
  }
}
