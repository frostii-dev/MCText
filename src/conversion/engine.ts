import { convertJson } from './json';
import { convertPlaintext } from './plaintext';
import { convertProperties } from './properties';
import {
  EMPTY_STATS,
  normalizeFormat,
  type ConfigFormat,
  type ConversionOptions,
  type ConversionResult,
  type FileExtension,
} from './types';
import { convertYaml } from './yaml';

export function convertByFormat(
  input: string,
  format: ConfigFormat,
  options: ConversionOptions
): ConversionResult {
  try {
    switch (format) {
      case 'json':
        return convertJson(input, options);
      case 'yaml':
        return convertYaml(input, options);
      case 'properties':
        return convertProperties(input, options);
      case 'txt':
        return convertPlaintext(input, options);
      default:
        return {
          ok: false,
          output: '',
          error: { message: `Unsupported configuration format: ${String(format)}` },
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

export function convertConfig(
  input: string,
  extension: FileExtension,
  options: ConversionOptions
): ConversionResult {
  const format = normalizeFormat(extension);
  if (!format) {
    return {
      ok: false,
      output: '',
      error: { message: `Unsupported file extension: ${String(extension)}` },
      stats: { ...EMPTY_STATS },
    };
  }
  return convertByFormat(input, format, options);
}

export { convertJson } from './json';
export { convertPlaintext } from './plaintext';
export { convertYaml } from './yaml';
export { convertProperties } from './properties';
export {
  collectExclusionSpans,
  hasUnsafeRegexPattern,
  validateExclusionPattern,
} from './exclusions';
export {
  extractConfigKeyPaths,
  formatKeyPath,
  matchKeyPathPattern,
  shouldConvertKeyPath,
} from './keyPaths';
export { convertProtectedText, tokenizeProtectedContent, restoreProtectedContent } from './protection';
export { applyTextTransform, toSmallCaps, toTitleCase } from './transforms';
export * from './types';
