import type { ExclusionMatchMode, ExclusionRule } from './types';

export interface TextSpan {
  start: number;
  end: number;
}

export interface ExclusionValidationResult {
  valid: boolean;
  error: string | null;
  regex?: RegExp;
}

const MAX_REGEX_PATTERN_LENGTH = 500;
const MAX_REGEX_MATCHES_PER_STRING = 5000;

interface GroupFrame {
  hasUnboundedQuantifier: boolean;
}

/**
 * Checks if a character at `index` in `pattern` starts an unbounded quantifier
 * (`+`, `*`, or `{m,}`) and returns its end index, or -1 if not.
 */
function parseUnboundedQuantifierEnd(pattern: string, index: number): number {
  const ch = pattern[index];
  if (ch === '+' || ch === '*') {
    let end = index + 1;
    if (pattern[end] === '?' || pattern[end] === '+') {
      end++;
    }
    return end;
  }

  if (ch === '{') {
    const rest = pattern.slice(index);
    const match = /^\{\d+,\d*\}[?+]?/.exec(rest);
    if (match) {
      // Treat open-ended `{m,}` or large `{m,n}` where n - m > 50 as unbounded
      const bounds = /^\{(\d+),(\d*)\}/.exec(rest);
      if (bounds) {
        if (bounds[2] === '') {
          return index + match[0].length;
        }
        const min = Number(bounds[1]);
        const max = Number(bounds[2]);
        if (max - min > 50) {
          return index + match[0].length;
        }
      }
    }
  }

  return -1;
}

/**
 * Static safety check to catch common catastrophic backtracking (ReDoS) constructs
 * such as nested quantifiers `(a+)+`, `(\w+)*`, `(?:.*)+`, etc.
 */
export function hasUnsafeRegexPattern(pattern: string): string | null {
  if (pattern.length > MAX_REGEX_PATTERN_LENGTH) {
    return `Regular expression exceeds maximum length of ${MAX_REGEX_PATTERN_LENGTH} characters.`;
  }

  const stack: GroupFrame[] = [];
  let inCharClass = false;

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];

    if (ch === '\\') {
      // Skip escaped character
      i++;
      continue;
    }

    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
      }
      continue;
    }

    if (ch === '[') {
      inCharClass = true;
      continue;
    }

    if (ch === '(') {
      stack.push({ hasUnboundedQuantifier: false });
      continue;
    }

    if (ch === ')') {
      const closed = stack.pop();
      const quantEnd = parseUnboundedQuantifierEnd(pattern, i + 1);
      if (quantEnd !== -1) {
        if (closed?.hasUnboundedQuantifier) {
          return 'Unsafe regular expression: nested quantifiers may cause excessive backtracking.';
        }
        if (stack.length > 0) {
          stack[stack.length - 1].hasUnboundedQuantifier = true;
        }
        i = quantEnd - 1;
      } else if (closed?.hasUnboundedQuantifier && stack.length > 0) {
        stack[stack.length - 1].hasUnboundedQuantifier = true;
      }
      continue;
    }

    const quantEnd = parseUnboundedQuantifierEnd(pattern, i);
    if (quantEnd !== -1) {
      if (stack.length > 0) {
        stack[stack.length - 1].hasUnboundedQuantifier = true;
      }
      i = quantEnd - 1;
    }
  }

  return null;
}

/**
 * Validates and compiles an exclusion rule pattern without ever falling back
 * to literal string interpretation for invalid regular expressions.
 */
export function validateExclusionPattern(
  pattern: string,
  mode: ExclusionMatchMode
): ExclusionValidationResult {
  if (mode === 'exact') {
    return { valid: true, error: null };
  }

  if (pattern.length === 0) {
    return {
      valid: false,
      error: 'Regular expression pattern cannot be empty.',
    };
  }

  const safetyError = hasUnsafeRegexPattern(pattern);
  if (safetyError) {
    return {
      valid: false,
      error: safetyError,
    };
  }

  const usesUnicodeEscapes = /\\[pPu]\{/.test(pattern);
  const flags = usesUnicodeEscapes ? 'gu' : 'g';

  try {
    const regex = new RegExp(pattern, flags);
    return { valid: true, error: null, regex };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
}

/**
 * Collects all non-empty protected character spans `[start, end)` matched by
 * enabled user-defined exact and regex exclusions within a single string value.
 */
export function collectExclusionSpans(
  input: string,
  exclusions: readonly ExclusionRule[]
): TextSpan[] {
  if (input.length === 0 || exclusions.length === 0) {
    return [];
  }

  const spans: TextSpan[] = [];

  for (const rule of exclusions) {
    if (!rule.enabled || rule.pattern.length === 0) {
      continue;
    }

    if (rule.mode === 'exact') {
      let searchFrom = 0;
      while (searchFrom < input.length) {
        const idx = input.indexOf(rule.pattern, searchFrom);
        if (idx === -1) break;
        spans.push({ start: idx, end: idx + rule.pattern.length });
        searchFrom = idx + rule.pattern.length;
      }
      continue;
    }

    if (rule.mode === 'regex') {
      const compiled = validateExclusionPattern(rule.pattern, 'regex');
      if (!compiled.valid || !compiled.regex) {
        // Invalid or unsafe regexes are never executed or interpreted as exact text.
        continue;
      }

      const regex = compiled.regex;
      regex.lastIndex = 0;
      let matchCount = 0;

      while (matchCount < MAX_REGEX_MATCHES_PER_STRING) {
        const match = regex.exec(input);
        if (!match) break;
        matchCount++;

        if (match[0].length === 0) {
          if (regex.lastIndex >= input.length) break;
          // Advance past zero-width matches safely (handle surrogate pairs in unicode mode)
          const codePoint = input.codePointAt(regex.lastIndex);
          regex.lastIndex += codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
          continue;
        }

        spans.push({
          start: match.index,
          end: match.index + match[0].length,
        });
      }
    }
  }

  return spans;
}
