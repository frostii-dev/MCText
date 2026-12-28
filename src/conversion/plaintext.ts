import { convertProtectedText } from './protection';
import type { ConversionOptions, ConversionResult } from './types';

/**
 * Converts an entire plaintext (.txt) document through the shared protection
 * and exclusion pipeline while preserving line breaks, indentation, and whitespace.
 */
export function convertPlaintext(
  input: string,
  options: ConversionOptions
): ConversionResult {
  if (input.length === 0) {
    return {
      ok: true,
      output: '',
      error: null,
      stats: {
        stringsScanned: 0,
        stringsConverted: 0,
        protectedTokens: 0,
        stringsSkippedByPath: 0,
      },
    };
  }

  const { value, protectedCount } = convertProtectedText(
    input,
    options.rules,
    options.mode,
    options.exclusions ?? []
  );

  return {
    ok: true,
    output: value,
    error: null,
    stats: {
      stringsScanned: 1,
      stringsConverted: value !== input ? 1 : 0,
      protectedTokens: protectedCount,
      stringsSkippedByPath: 0,
    },
  };
}
