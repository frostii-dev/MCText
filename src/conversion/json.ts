import {
  applyEdits,
  parseTree,
  printParseErrorCode,
  type Edit,
  type Node,
  type ParseError,
} from 'jsonc-parser';
import { convertProtectedText } from './protection';
import { EMPTY_STATS, type ConversionOptions, type ConversionResult } from './types';

function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lastNewline = -1;
  const limit = Math.min(offset, text.length);
  for (let i = 0; i < limit; i++) {
    if (text[i] === '\n') {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: limit - lastNewline };
}

function collectStringValueEdits(
  node: Node,
  input: string,
  options: ConversionOptions,
  edits: Edit[],
  counters: { stringsScanned: number; stringsConverted: number; protectedTokens: number }
): void {
  if (node.type === 'object' && node.children) {
    for (const prop of node.children) {
      // prop.children[0] is the key (never modify); prop.children[1] is the value.
      if (prop.type === 'property' && prop.children && prop.children.length >= 2) {
        collectStringValueEdits(prop.children[1], input, options, edits, counters);
      }
    }
    return;
  }

  if (node.type === 'array' && node.children) {
    for (const item of node.children) {
      collectStringValueEdits(item, input, options, edits, counters);
    }
    return;
  }

  if (node.type === 'string') {
    const rawToken = input.slice(node.offset, node.offset + node.length);
    const decoded = JSON.parse(rawToken) as string;
    counters.stringsScanned++;

    const converted = convertProtectedText(
      decoded,
      options.rules,
      options.mode,
      options.exclusions
    );
    counters.protectedTokens += converted.protectedCount;

    if (converted.value !== decoded) {
      counters.stringsConverted++;
      edits.push({
        offset: node.offset,
        length: node.length,
        content: JSON.stringify(converted.value),
      });
    }
  }
}

export function convertJson(input: string, options: ConversionOptions): ConversionResult {
  if (input.trim().length === 0) {
    return {
      ok: true,
      output: '',
      error: null,
      stats: { ...EMPTY_STATS },
    };
  }

  // Strict JSON validation first so malformed JSON (trailing commas, missing quotes, etc.)
  // reports clear error info rather than risking destructive output.
  try {
    JSON.parse(input);
  } catch (err) {
    const parseErrors: ParseError[] = [];
    parseTree(input, parseErrors, { allowTrailingComma: false, disallowComments: true });
    if (parseErrors.length > 0) {
      const first = parseErrors[0];
      const pos = offsetToLineColumn(input, first.offset);
      return {
        ok: false,
        output: '',
        error: {
          message: `Invalid JSON: ${printParseErrorCode(first.error)} at line ${pos.line}, column ${pos.column}.`,
          line: pos.line,
          column: pos.column,
        },
        stats: { ...EMPTY_STATS },
      };
    }

    const message = err instanceof Error ? err.message : 'Unable to parse JSON input.';
    return {
      ok: false,
      output: '',
      error: { message: `Invalid JSON: ${message}` },
      stats: { ...EMPTY_STATS },
    };
  }

  const parseErrors: ParseError[] = [];
  const tree = parseTree(input, parseErrors, { allowTrailingComma: false, disallowComments: true });
  if (!tree || parseErrors.length > 0) {
    const first = parseErrors[0];
    const pos = first ? offsetToLineColumn(input, first.offset) : { line: 1, column: 1 };
    return {
      ok: false,
      output: '',
      error: {
        message: first
          ? `Invalid JSON: ${printParseErrorCode(first.error)} at line ${pos.line}, column ${pos.column}.`
          : 'Invalid JSON structure.',
        line: pos.line,
        column: pos.column,
      },
      stats: { ...EMPTY_STATS },
    };
  }

  const edits: Edit[] = [];
  const counters = {
    stringsScanned: 0,
    stringsConverted: 0,
    protectedTokens: 0,
  };

  collectStringValueEdits(tree, input, options, edits, counters);

  const output = edits.length > 0 ? applyEdits(input, edits) : input;
  return {
    ok: true,
    output,
    error: null,
    stats: counters,
  };
}
