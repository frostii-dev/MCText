import {
  FILE_EXTENSION_OPTIONS,
  FORMAT_MONACO_LANGUAGE,
  normalizeFormat,
  type ConfigFormat,
  type FileExtension,
  type MonacoLanguage,
} from '../conversion/types';

export function getMonacoLanguage(extensionOrFormat: FileExtension | ConfigFormat): MonacoLanguage {
  const format =
    extensionOrFormat === 'json' ||
    extensionOrFormat === 'yaml' ||
    extensionOrFormat === 'properties' ||
    extensionOrFormat === 'txt'
      ? extensionOrFormat
      : normalizeFormat(extensionOrFormat);
  return format ? FORMAT_MONACO_LANGUAGE[format] : 'yaml';
}

export function getDefaultFilename(extension: FileExtension, importedName?: string | null): string {
  if (importedName && importedName.trim().length > 0) {
    const trimmed = importedName.trim();
    const base = trimmed.replace(/\.[^./\\]+$/, '');
    const importedExt = detectExtensionFromFilename(trimmed);
    const targetFormat = normalizeFormat(extension);
    const effectiveExt =
      importedExt && targetFormat === 'yaml' && normalizeFormat(importedExt) === 'yaml'
        ? importedExt
        : extension;
    return `${base}.converted${effectiveExt}`;
  }
  const match = FILE_EXTENSION_OPTIONS.find((item) => item.value === extension);
  return match ? match.defaultFilename : `config.converted${extension}`;
}

/**
 * Returns the supported file extension (.json, .yaml, .yml, .properties, or .txt) or null if unsupported.
 */
export function detectExtensionFromFilename(filename: string): FileExtension | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return '.json';
  if (lower.endsWith('.yaml')) return '.yaml';
  if (lower.endsWith('.yml')) return '.yml';
  if (lower.endsWith('.properties')) return '.properties';
  if (lower.endsWith('.txt')) return '.txt';
  return null;
}

/**
 * Detects the canonical internal format identifier from a supported filename.
 */
export function detectFormatFromFilename(filename: string): ConfigFormat | null {
  const ext = detectExtensionFromFilename(filename);
  return ext ? normalizeFormat(ext) : null;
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

export function detectFormatFromContent(content: string): ConfigFormat | null {
  const ext = detectExtensionFromContent(content);
  return ext ? normalizeFormat(ext) : null;
}

export function isSupportedUploadFile(file: File): boolean {
  return detectFormatFromFilename(file.name) !== null;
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
