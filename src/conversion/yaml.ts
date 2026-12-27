import { isPair, isScalar, parseDocument, visit } from 'yaml';
import { convertProtectedText } from './protection';
import { EMPTY_STATS, type ConversionOptions, type ConversionResult } from './types';

export function convertYaml(input: string, options: ConversionOptions): ConversionResult {
  if (input.trim().length === 0) {
    return {
      ok: true,
      output: '',
      error: null,
      stats: { ...EMPTY_STATS },
    };
  }

  const doc = parseDocument(input, {
    keepSourceTokens: true,
    strict: false,
    uniqueKeys: false,
  });

  if (doc.errors.length > 0) {
    const first = doc.errors[0];
    const linePos = first.linePos?.[0];
    const line = linePos?.line;
    const column = linePos?.col;
    const cleanMessage = first.message.split('\n')[0] || 'Unable to parse YAML input.';
    return {
      ok: false,
      output: '',
      error: {
        message:
          line !== undefined && column !== undefined
            ? `Invalid YAML: ${cleanMessage} (line ${line}, column ${column})`
            : `Invalid YAML: ${cleanMessage}`,
        line,
        column,
      },
      stats: { ...EMPTY_STATS },
    };
  }

  let stringsScanned = 0;
  let stringsConverted = 0;
  let protectedTokens = 0;

  visit(doc, {
    Scalar(_key, node, path) {
      if (!isScalar(node)) return;

      // Never convert map keys (only values).
      const parent = path[path.length - 1];
      if (isPair(parent) && parent.key === node) {
        return;
      }

      // Only convert genuine string values; skip numbers, booleans, null, etc.
      if (typeof node.value !== 'string') {
        return;
      }

      const original = node.value;
      stringsScanned++;

      const converted = convertProtectedText(
        original,
        options.rules,
        options.mode,
        options.exclusions
      );
      protectedTokens += converted.protectedCount;

      if (converted.value !== original) {
        stringsConverted++;
        node.value = converted.value;
      }
    },
  });

  // If no string value changed, return original input verbatim to preserve exact whitespace.
  if (stringsConverted === 0) {
    return {
      ok: true,
      output: input,
      error: null,
      stats: { stringsScanned, stringsConverted, protectedTokens },
    };
  }

  // Detect original line ending so Windows CRLF files remain CRLF if present.
  const usesCrlf = input.includes('\r\n');
  const hadTrailingNewline = input.endsWith('\n');

  let output = doc.toString({ lineWidth: 0 });
  if (!hadTrailingNewline && output.endsWith('\n')) {
    output = output.slice(0, -1);
  }
  if (usesCrlf) {
    output = output.replace(/\r?\n/g, '\r\n');
  }

  return {
    ok: true,
    output,
    error: null,
    stats: { stringsScanned, stringsConverted, protectedTokens },
  };
}
