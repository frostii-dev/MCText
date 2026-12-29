import { hasUnsafeRegexPattern } from './exclusions';
import type { ExclusionMatchMode, FieldNameExclusion } from './types';

export interface FieldNameValidationResult {
  valid: boolean;
  error: string | null;
  regex?: RegExp;
}

export type FieldNameMatcher =
  | { mode: 'exact'; pattern: string }
  | { mode: 'regex'; regex: RegExp };

/**
 * Validates a field-name exclusion pattern (exact literal or JavaScript RegExp).
 *
 * Reuses the exact empty-pattern, 500-character length, and ReDoS nested-quantifier
 * safety semantics from `exclusions.ts`. Regexes are intentionally compiled WITHOUT
 * the `g` flag so calling `regex.test(key)` across multiple keys never suffers from
 * stateful `lastIndex` flipping. The `u` flag is added only when the pattern contains
 * Unicode escapes (`\p{...}`, `\P{...}`, `\u{...}`) or astral characters.
 */
export function validateFieldNameExclusion(
  pattern: string,
  mode: ExclusionMatchMode
): FieldNameValidationResult {
  if (mode === 'exact') {
    return { valid: true, error: null };
  }

  if (pattern.length === 0) {
    return { valid: false, error: 'Regular expression cannot be empty.' };
  }

  const safetyError = hasUnsafeRegexPattern(pattern);
  if (safetyError) {
    return { valid: false, error: safetyError };
  }

  // Check for Unicode property/code-point escapes or UTF-16 surrogate pairs (astral chars),
  // since [^\u0000-\uFFFF] cannot match in a non-unicode JS RegExp.
  const needsUnicodeFlag = /\\[pPu]\{|[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(pattern);
  // IMPORTANT: Never add the 'g' flag here — `RegExp.prototype.test` mutates
  // `lastIndex` on global regexes and produces false negatives across keys.
  const flags = needsUnicodeFlag ? 'u' : '';

  try {
    const regex = new RegExp(pattern, flags);
    return { valid: true, error: null, regex };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid regular expression.';
    return { valid: false, error: message };
  }
}

/**
 * Compiles enabled, valid field-name exclusion rules into fast per-key matchers.
 * Disabled entries and invalid/unsafe regexes are skipped and never fall back to
 * exact literal matching.
 */
export function compileFieldNameMatchers(
  entries?: readonly FieldNameExclusion[]
): FieldNameMatcher[] {
  if (!entries || entries.length === 0) {
    return [];
  }

  const matchers: FieldNameMatcher[] = [];
  for (const entry of entries) {
    if (!entry.enabled || entry.pattern.length === 0) {
      continue;
    }

    if (entry.mode === 'exact') {
      matchers.push({ mode: 'exact', pattern: entry.pattern });
      continue;
    }

    const validation = validateFieldNameExclusion(entry.pattern, 'regex');
    if (validation.valid && validation.regex) {
      matchers.push({ mode: 'regex', regex: validation.regex });
    }
  }

  return matchers;
}

/**
 * Returns true if the given immediate field name (key segment) matches any active
 * field-name exclusion matcher. Matching is strictly case-sensitive.
 */
export function doesKeyMatchFieldNameExclusion(
  key: string,
  matchers: readonly FieldNameMatcher[]
): boolean {
  if (matchers.length === 0) {
    return false;
  }

  for (const matcher of matchers) {
    if (matcher.mode === 'exact') {
      if (key === matcher.pattern) {
        return true;
      }
    } else if (matcher.regex.test(key)) {
      return true;
    }
  }

  return false;
}
