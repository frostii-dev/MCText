import { isMap, isPair, isScalar, isSeq, parseDocument } from 'yaml';
import {
  compileFieldNameMatchers,
  doesKeyMatchFieldNameExclusion,
  type FieldNameMatcher,
} from './fieldNameExclusions';
import { shouldConvertKeyPath, type PathSegment } from './keyPaths';
import { convertProtectedText } from './protection';
import {
  EMPTY_STATS,
  type ConversionOptions,
  type ConversionResult,
  type FieldNameExclusion,
} from './types';

function walkYamlNode(
  node: unknown,
  pathSegments: PathSegment[],
  fieldNameMatchers: readonly FieldNameMatcher[],
  onStringScalar: (node: { value: unknown }, path: PathSegment[]) => void
): void {
  if (isMap(node)) {
    for (const item of node.items) {
      if (isPair(item)) {
        // Only scalar string keys match field-name exclusions; non-string keys
        // (numeric, boolean, null) never match.
        const rawStringKey =
          isScalar(item.key) && typeof item.key.value === 'string' ? item.key.value : null;
        // Precedence: field-name exclusions are an absolute exclusion layer and skip the
        // entire value subtree regardless of key-path `include` vs `exclude` mode.
        if (
          rawStringKey !== null &&
          doesKeyMatchFieldNameExclusion(rawStringKey, fieldNameMatchers)
        ) {
          continue;
        }
        const keyName =
          isScalar(item.key) && item.key.value !== null && item.key.value !== undefined
            ? String(item.key.value)
            : null;
        const nextPath = keyName !== null ? [...pathSegments, keyName] : pathSegments;
        walkYamlNode(item.value, nextPath, fieldNameMatchers, onStringScalar);
      }
    }
    return;
  }

  if (isSeq(node)) {
    for (let i = 0; i < node.items.length; i++) {
      walkYamlNode(node.items[i], [...pathSegments, i], fieldNameMatchers, onStringScalar);
    }
    return;
  }

  if (isScalar(node) && typeof node.value === 'string') {
    onStringScalar(node, pathSegments);
  }
}

export function convertYaml(
  input: string,
  options: ConversionOptions,
  fieldNameExclusions?: readonly FieldNameExclusion[]
): ConversionResult {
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
  let stringsSkippedByPath = 0;

  const fieldNameMatchers = compileFieldNameMatchers(fieldNameExclusions);

  if (doc.contents) {
    walkYamlNode(doc.contents, [], fieldNameMatchers, (node, pathSegments) => {
      const original = node.value as string;
      stringsScanned++;

      if (!shouldConvertKeyPath(pathSegments, options.keyPathFilter)) {
        stringsSkippedByPath++;
        return;
      }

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
    });
  }

  const stats =
    stringsSkippedByPath > 0
      ? { stringsScanned, stringsConverted, protectedTokens, stringsSkippedByPath }
      : { stringsScanned, stringsConverted, protectedTokens };

  // If no string value changed, return original input verbatim to preserve exact whitespace.
  if (stringsConverted === 0) {
    return {
      ok: true,
      output: input,
      error: null,
      stats,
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
    stats,
  };
}
