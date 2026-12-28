import { parseTree, type Node as JsonNode } from 'jsonc-parser';
import { isMap, isPair, isScalar, isSeq, parseDocument } from 'yaml';
import type { ConfigFormat, KeyPathFilterConfig } from './types';

export type PathSegment = string | number;

/**
 * Formats AST path segments into a human-readable dot/bracket path,
 * e.g. `['messages', 'join']` -> `'messages.join'`, `['motd-lines', 0]` -> `'motd-lines[0]'`.
 */
export function formatKeyPath(segments: ReadonlyArray<PathSegment>): string {
  let out = '';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else if (out.length === 0) {
      out = seg;
    } else {
      out += `.${seg}`;
    }
  }
  return out;
}

interface NormalizedSegment {
  kind: 'key' | 'index';
  value: string;
}

function normalizeRuntimeSegments(segments: ReadonlyArray<PathSegment>): NormalizedSegment[] {
  return segments.map((seg) =>
    typeof seg === 'number'
      ? { kind: 'index', value: String(seg) }
      : { kind: 'key', value: seg }
  );
}

interface PatternToken {
  kind: 'key' | 'index' | 'any' | 'globstar';
  value: string;
}

/**
 * Parses a user-entered key path pattern into normalized tokens.
 * Supports dot notation (`messages.join`), array brackets (`motd-lines[0]`, `motd-lines[*]`),
 * single-segment wildcard (`*`), recursive wildcard (`**`), and intra-segment globs (`*_title`).
 */
export function parsePatternTokens(pattern: string): PatternToken[] {
  const trimmed = pattern.trim();
  if (!trimmed) return [];

  const tokens: PatternToken[] = [];
  const rawParts = trimmed.split('.');

  for (const rawPart of rawParts) {
    if (!rawPart) continue;

    // Extract optional bracket segments like `motd-lines[0]` or `items[*]` or `[0]`
    let cursor = 0;
    while (cursor < rawPart.length) {
      const bracketStart = rawPart.indexOf('[', cursor);
      if (bracketStart === -1) {
        const keyPart = rawPart.slice(cursor);
        if (keyPart === '**') {
          tokens.push({ kind: 'globstar', value: '**' });
        } else if (keyPart === '*') {
          tokens.push({ kind: 'any', value: '*' });
        } else if (keyPart.length > 0) {
          tokens.push({ kind: 'key', value: keyPart });
        }
        break;
      }

      if (bracketStart > cursor) {
        const keyPart = rawPart.slice(cursor, bracketStart);
        if (keyPart === '**') {
          tokens.push({ kind: 'globstar', value: '**' });
        } else if (keyPart === '*') {
          tokens.push({ kind: 'any', value: '*' });
        } else {
          tokens.push({ kind: 'key', value: keyPart });
        }
      }

      const bracketEnd = rawPart.indexOf(']', bracketStart + 1);
      if (bracketEnd === -1) {
        const remainder = rawPart.slice(bracketStart);
        tokens.push({ kind: 'key', value: remainder });
        break;
      }

      const inner = rawPart.slice(bracketStart + 1, bracketEnd).trim();
      if (inner === '*') {
        tokens.push({ kind: 'index', value: '*' });
      } else if (inner.length > 0) {
        tokens.push({ kind: 'index', value: inner });
      }
      cursor = bracketEnd + 1;
    }
  }

  return tokens;
}

function matchSimpleGlob(candidate: string, pattern: string): boolean {
  if (pattern === '*') return true;
  if (!pattern.includes('*')) return candidate === pattern;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(candidate);
}

function tokenMatchesSegment(token: PatternToken, seg: NormalizedSegment): boolean {
  if (token.kind === 'any') {
    return true;
  }
  if (token.kind === 'index') {
    if (seg.kind !== 'index') return false;
    return token.value === '*' || token.value === seg.value;
  }
  // Key token: matches key segment via exact or intra-segment glob
  if (seg.kind !== 'key') return false;
  return matchSimpleGlob(seg.value, token.value);
}

/**
 * Matches runtime path segments against a single key-path pattern.
 * Note: An exact parent branch pattern like `messages` matches `messages` itself
 * as well as descendants like `messages.join` or `motd-lines[0]`, unless a wildcard
 * specifies exact depth (`messages.*` matches direct children only; `messages.**` matches all depths).
 */
export function matchKeyPathPattern(
  segments: ReadonlyArray<PathSegment>,
  pattern: string
): boolean {
  const tokens = parsePatternTokens(pattern);
  if (tokens.length === 0) return false;

  const runtime = normalizeRuntimeSegments(segments);
  if (runtime.length === 0) return false;

  const hasWildcardToken = tokens.some(
    (t) => t.kind === 'any' || t.kind === 'globstar' || t.value.includes('*')
  );

  // Exact match or parent-branch match when there is no wildcard at all
  if (!hasWildcardToken) {
    if (tokens.length > runtime.length) return false;
    for (let i = 0; i < tokens.length; i++) {
      if (!tokenMatchesSegment(tokens[i], runtime[i])) {
        return false;
      }
    }
    return true;
  }

  // Recursive DP matcher supporting `*` (single segment) and `**` (0+ segments)
  const memo = new Map<string, boolean>();
  const matchFrom = (ti: number, si: number): boolean => {
    const key = `${ti}:${si}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    let res = false;
    if (ti === tokens.length && si === runtime.length) {
      res = true;
    } else if (ti < tokens.length) {
      const tok = tokens[ti];
      if (tok.kind === 'globstar') {
        // '**' matches 0 segments or 1+ segments
        res = matchFrom(ti + 1, si) || (si < runtime.length && matchFrom(ti, si + 1));
      } else if (si < runtime.length && tokenMatchesSegment(tok, runtime[si])) {
        res = matchFrom(ti + 1, si + 1);
      }
    }

    memo.set(key, res);
    return res;
  };

  return matchFrom(0, 0);
}

/**
 * Determines whether a string at `segments` should be converted under the given key-path filter.
 */
export function shouldConvertKeyPath(
  segments: ReadonlyArray<PathSegment>,
  config?: KeyPathFilterConfig
): boolean {
  if (!config) return true;

  const activeRules = config.rules.filter(
    (rule) => rule.enabled && rule.pattern.trim().length > 0
  );

  if (config.mode === 'exclude') {
    if (activeRules.length === 0) return true;
    return !activeRules.some((rule) => matchKeyPathPattern(segments, rule.pattern));
  }

  // Include mode: only convert paths matching at least one enabled rule
  if (activeRules.length === 0) return false;
  return activeRules.some((rule) => matchKeyPathPattern(segments, rule.pattern));
}

function addUniquePath(list: string[], seen: Set<string>, segments: PathSegment[]): void {
  const formatted = formatKeyPath(segments);
  if (formatted && !seen.has(formatted)) {
    seen.add(formatted);
    list.push(formatted);
  }
}

function collectJsonKeyPaths(node: JsonNode, path: PathSegment[], out: string[], seen: Set<string>): void {
  if (node.type === 'object' && node.children) {
    for (const prop of node.children) {
      if (prop.type === 'property' && prop.children && prop.children.length >= 2) {
        const keyNode = prop.children[0];
        const valNode = prop.children[1];
        if (keyNode.type === 'string' && typeof keyNode.value === 'string') {
          const nextPath = [...path, keyNode.value];
          addUniquePath(out, seen, nextPath);
          collectJsonKeyPaths(valNode, nextPath, out, seen);
        }
      }
    }
    return;
  }

  if (node.type === 'array' && node.children) {
    for (let i = 0; i < node.children.length; i++) {
      const nextPath = [...path, i];
      collectJsonKeyPaths(node.children[i], nextPath, out, seen);
    }
  }
}

function collectYamlKeyPaths(node: unknown, path: PathSegment[], out: string[], seen: Set<string>): void {
  if (isMap(node)) {
    for (const item of node.items) {
      if (isPair(item) && isScalar(item.key) && typeof item.key.value === 'string') {
        const nextPath = [...path, item.key.value];
        addUniquePath(out, seen, nextPath);
        collectYamlKeyPaths(item.value, nextPath, out, seen);
      }
    }
    return;
  }

  if (isSeq(node)) {
    for (let i = 0; i < node.items.length; i++) {
      collectYamlKeyPaths(node.items[i], [...path, i], out, seen);
    }
  }
}

function extractPropertiesKeys(input: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const lines = input.split(/\r?\n/);
  let inContinuation = false;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (inContinuation) {
      let trailingSlashes = 0;
      for (let i = line.length - 1; i >= 0 && line[i] === '\\'; i--) trailingSlashes++;
      inContinuation = trailingSlashes % 2 === 1;
      continue;
    }

    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }

    let i = 0;
    while (i < line.length && (line[i] === ' ' || line[i] === '\t' || line[i] === '\f')) i++;
    const keyStart = i;
    while (i < line.length) {
      if (line[i] === '\\') {
        i += 2;
        continue;
      }
      if (line[i] === '=' || line[i] === ':' || line[i] === ' ' || line[i] === '\t' || line[i] === '\f') {
        break;
      }
      i++;
    }
    const rawKey = line.slice(keyStart, i).trim();
    if (rawKey.length > 0 && !seen.has(rawKey)) {
      seen.add(rawKey);
      out.push(rawKey);
    }

    let trailingSlashes = 0;
    for (let j = line.length - 1; j >= 0 && line[j] === '\\'; j--) trailingSlashes++;
    inContinuation = trailingSlashes % 2 === 1;
  }

  return out;
}

/**
 * Discovers key paths from the current configuration document for quick-select UI suggestions.
 */
export function extractConfigKeyPaths(
  input: string,
  format: ConfigFormat,
  limit = 40
): string[] {
  if (!input.trim() || format === 'txt') return [];
  const out: string[] = [];
  const seen = new Set<string>();

  try {
    if (format === 'json') {
      const tree = parseTree(input, [], { allowTrailingComma: false, disallowComments: true });
      if (tree) {
        collectJsonKeyPaths(tree, [], out, seen);
      }
    } else if (format === 'yaml') {
      const doc = parseDocument(input, { keepSourceTokens: false, strict: false, uniqueKeys: false });
      if (doc.errors.length === 0 && doc.contents) {
        collectYamlKeyPaths(doc.contents, [], out, seen);
      }
    } else if (format === 'properties') {
      return extractPropertiesKeys(input).slice(0, limit);
    }
  } catch {
    return [];
  }

  return out.slice(0, limit);
}
