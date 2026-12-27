import { collectExclusionSpans, type TextSpan } from './exclusions';
import { applyTextTransform } from './transforms';
import type { ExclusionRule, ProtectionRules, TransformMode } from './types';

// Common 6-letter lowercase English words made solely of hex letters [a-f].
// Excluded when strictly lowercase so normal prose still converts.
const LOWERCASE_HEX_ENGLISH_WORDS = new Set([
  'accede',
  'beaded',
  'bedded',
  'decade',
  'deeded',
  'efface',
  'facade',
  'feeded',
]);

const HEX_CHAR = /^[0-9a-fA-F]$/;
const WORD_CHAR = /^[0-9a-zA-Z_]$/;
const MINECRAFT_LEGACY_CODE = /^[0-9a-fA-Fk-oK-OrR]$/;

const SECTION_HEX_REGEX = /^[§&][xX](?:[§&][0-9a-fA-F]){6}/;
const HASH_MC_HEX_REGEX = /^[§&]#[0-9a-fA-F]{6}/;
const PREFIXED_HEX_0X_REGEX =
  /^0[xX][0-9a-fA-F]{8}(?![0-9a-zA-Z_])|^0[xX][0-9a-fA-F]{6}/;
const PREFIXED_HEX_HASH_REGEX =
  /^#[0-9a-fA-F]{8}(?![0-9a-zA-Z_])|^#[0-9a-fA-F]{6}/;
const PREFIXED_HEX_SHORT_REGEX = /^#[0-9a-fA-F]{3}(?![0-9a-zA-Z_])/;
const NAKED_HEX_REGEX = /^[0-9a-fA-F]{6}(?![0-9a-zA-Z_])/;
const PERCENT_PLACEHOLDER_REGEX = /^%[^\s%\r\n]+%/;

function isWordBoundaryBefore(text: string, index: number): boolean {
  if (index === 0) return true;
  return !WORD_CHAR.test(text[index - 1]);
}

function matchBalancedDelimited(
  text: string,
  start: number,
  openChar: string,
  closeChar: string,
  disallowEdgeWhitespace: boolean
): number {
  if (text[start] !== openChar) return 0;
  let depth = 0;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') return 0;

    if (ch === openChar) {
      if (i === start && disallowEdgeWhitespace && i + 1 < text.length && /\s/.test(text[i + 1])) {
        return 0;
      }
      depth++;
    } else if (ch === closeChar) {
      if (depth === 1) {
        if (i === start + 1) return 0;
        if (disallowEdgeWhitespace && /\s/.test(text[i - 1])) return 0;
        return i - start + 1;
      }
      depth--;
    }
  }

  return 0;
}

function matchColorCode(text: string, index: number): number {
  const ch = text[index];
  if (ch !== '&' && ch !== '§') return 0;
  if (index + 1 >= text.length) return 0;

  const rest = text.slice(index);

  // Full modern hex sequence: §x§R§R§G§G§B§B or &x&R&R&G&G&B&B
  const sectionHex = SECTION_HEX_REGEX.exec(rest);
  if (sectionHex) {
    return sectionHex[0].length;
  }

  // Modern hex sequence: &#RRGGBB or §#RRGGBB
  const hashHex = HASH_MC_HEX_REGEX.exec(rest);
  if (hashHex) {
    return hashHex[0].length;
  }

  // Legacy 2-char formatting / color code
  const next = text[index + 1];
  if (MINECRAFT_LEGACY_CODE.test(next)) {
    return 2;
  }

  return 0;
}

function matchHexColor(text: string, index: number): number {
  const ch = text[index];
  const rest = text.slice(index);

  // #RRGGBB, #RRGGBBAA, or #RGB
  if (ch === '#') {
    if (index > 0 && WORD_CHAR.test(text[index - 1])) return 0;
    const longMatch = PREFIXED_HEX_HASH_REGEX.exec(rest);
    if (longMatch) return longMatch[0].length;
    const shortMatch = PREFIXED_HEX_SHORT_REGEX.exec(rest);
    if (shortMatch) return shortMatch[0].length;
    return 0;
  }

  // 0xRRGGBB or 0xRRGGBBAA
  if (ch === '0' && index + 1 < text.length && (text[index + 1] === 'x' || text[index + 1] === 'X')) {
    if (!isWordBoundaryBefore(text, index)) return 0;
    const match = PREFIXED_HEX_0X_REGEX.exec(rest);
    if (match) return match[0].length;
    return 0;
  }

  // Naked 6-digit hex color code (e.g. FFFFFF, FF0000, 123ABC, a1b2c3)
  if (HEX_CHAR.test(ch) && isWordBoundaryBefore(text, index)) {
    const match = NAKED_HEX_REGEX.exec(rest);
    if (match) {
      const candidate = match[0];
      const hasDigit = /[0-9]/.test(candidate);
      const isAllLowercase = candidate === candidate.toLowerCase();
      if (hasDigit || !isAllLowercase || !LOWERCASE_HEX_ENGLISH_WORDS.has(candidate)) {
        return candidate.length;
      }
    }
  }

  return 0;
}

function collectBuiltInProtectedSpans(input: string, rules: ProtectionRules): TextSpan[] {
  const spans: TextSpan[] = [];
  let i = 0;

  while (i < input.length) {
    let matchLen = 0;

    if (rules.colorCodes) {
      matchLen = matchColorCode(input, i);
    }

    if (matchLen === 0 && rules.angleBrackets) {
      matchLen = matchBalancedDelimited(input, i, '<', '>', true);
    }

    if (matchLen === 0 && rules.curlyBraces) {
      matchLen = matchBalancedDelimited(input, i, '{', '}', false);
    }

    if (matchLen === 0 && rules.percentPlaceholders && input[i] === '%') {
      const pctMatch = PERCENT_PLACEHOLDER_REGEX.exec(input.slice(i));
      if (pctMatch) {
        matchLen = pctMatch[0].length;
      }
    }

    if (matchLen === 0 && rules.squareBrackets) {
      matchLen = matchBalancedDelimited(input, i, '[', ']', false);
    }

    if (matchLen === 0 && rules.hexColors) {
      matchLen = matchHexColor(input, i);
    }

    if (matchLen > 0) {
      spans.push({ start: i, end: i + matchLen });
      i += matchLen;
    } else {
      i++;
    }
  }

  return spans;
}

/**
 * Merges strictly overlapping spans `[start, end)` while keeping adjacent spans
 * distinct so token counts and boundaries stay predictable.
 */
function mergeOverlappingSpans(spans: TextSpan[]): TextSpan[] {
  if (spans.length <= 1) return spans;

  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: TextSpan[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const current = merged[merged.length - 1];
    const next = sorted[i];
    if (next.start < current.end) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push({ ...next });
    }
  }

  return merged;
}

/**
 * Generates a unique placeholder prefix guaranteed not to appear in `input`.
 */
function createSafeSentinelPrefix(input: string): string {
  let nonce = 0;
  let prefix = `\uE000MC${nonce}_`;
  while (input.includes(prefix)) {
    nonce++;
    prefix = `\uE000MC${nonce}_`;
  }
  return prefix;
}

export interface ProtectedTokenizeResult {
  masked: string;
  tokens: string[];
  prefix: string;
}

/**
 * Identifies built-in protected syntax and enabled user exclusions, merges any
 * overlapping spans cleanly, and replaces them with collision-resistant tokens.
 */
export function tokenizeProtectedContent(
  input: string,
  rules: ProtectionRules,
  exclusions: readonly ExclusionRule[] = []
): ProtectedTokenizeResult {
  const prefix = createSafeSentinelPrefix(input);
  const builtInSpans = collectBuiltInProtectedSpans(input, rules);
  const exclusionSpans = collectExclusionSpans(input, exclusions);
  const spans =
    exclusionSpans.length === 0
      ? builtInSpans
      : mergeOverlappingSpans([...builtInSpans, ...exclusionSpans]);

  if (spans.length === 0) {
    return { masked: input, tokens: [], prefix };
  }

  const tokens: string[] = [];
  let masked = '';
  let cursor = 0;

  for (const span of spans) {
    if (span.start > cursor) {
      masked += input.slice(cursor, span.start);
    }
    const tokenIndex = tokens.length;
    tokens.push(input.slice(span.start, span.end));
    masked += `${prefix}${tokenIndex}\uE001`;
    cursor = span.end;
  }

  if (cursor < input.length) {
    masked += input.slice(cursor);
  }

  return { masked, tokens, prefix };
}

export function restoreProtectedContent(
  masked: string,
  tokens: string[],
  prefix: string
): string {
  if (tokens.length === 0) return masked;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`${escaped}(\\d+)\\uE001`, 'g');
  return masked.replace(tokenRegex, (_match, rawIndex: string) => {
    const idx = Number(rawIndex);
    return idx >= 0 && idx < tokens.length ? tokens[idx] : _match;
  });
}

export interface ProtectedConversionResult {
  value: string;
  protectedCount: number;
}

/**
 * Masks built-in protected content and user exclusions, transforms only the
 * remaining plain text segments, and restores all protected sequences verbatim.
 */
export function convertProtectedText(
  input: string,
  rules: ProtectionRules,
  mode: TransformMode,
  exclusions: readonly ExclusionRule[] = []
): ProtectedConversionResult {
  if (input.length === 0) {
    return { value: input, protectedCount: 0 };
  }

  const { masked, tokens, prefix } = tokenizeProtectedContent(input, rules, exclusions);
  if (tokens.length === 0) {
    return {
      value: applyTextTransform(input, mode),
      protectedCount: 0,
    };
  }

  // Transform only non-token segments so titleCase or case transforms
  // cannot touch sentinel markers or leak across token boundaries awkwardly.
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`(${escaped}\\d+\\uE001)`, 'g');
  const parts = masked.split(tokenRegex);

  let transformed = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) {
      // Protected token marker
      transformed += part;
    } else if (part.length > 0) {
      transformed += applyTextTransform(part, mode);
    }
  }

  return {
    value: restoreProtectedContent(transformed, tokens, prefix),
    protectedCount: tokens.length,
  };
}
