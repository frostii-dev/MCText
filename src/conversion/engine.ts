import { convertJson } from './json';
import { convertProperties } from './properties';
import { EMPTY_STATS, type ConversionOptions, type ConversionResult, type FileExtension } from './types';
import { convertYaml } from './yaml';

export function convertConfig(
  input: string,
  extension: FileExtension,
  options: ConversionOptions
): ConversionResult {
  try {
    switch (extension) {
      case '.json':
        return convertJson(input, options);
      case '.yml':
      case '.yaml':
        return convertYaml(input, options);
      case '.properties':
        return convertProperties(input, options);
      default:
        return {
          ok: false,
          output: '',
          error: { message: `Unsupported file extension: ${String(extension)}` },
          stats: { ...EMPTY_STATS },
        };
    }
  } catch (err) {
    return {
      ok: false,
      output: '',
      error: {
        message: err instanceof Error ? err.message : 'An unexpected conversion error occurred.',
      },
      stats: { ...EMPTY_STATS },
    };
  }
}

export { convertJson } from './json';
export { convertYaml } from './yaml';
export { convertProperties } from './properties';
export { convertProtectedText, tokenizeProtectedContent, restoreProtectedContent } from './protection';
export { applyTextTransform, toSmallCaps, toTitleCase } from './transforms';
export * from './types';
