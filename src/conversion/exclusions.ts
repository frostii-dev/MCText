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

const UNICODE_SYNTAX_REGEX = /\\[pPu]\{|[\uD800-\uDBFF][\uDC00-\uDFFF]/;
const UNSAFE_REDOS_MESSAGE =
  'Unsafe regular expression: nested quantifiers may cause excessive backtracking.';

const NON_ASCII_LETTER = 1;
const NON_ASCII_NUMBER = 2;
const NON_ASCII_SPACE = 4;
const NON_ASCII_OTHER = 8;
const NON_ASCII_ALL = NON_ASCII_LETTER | NON_ASCII_NUMBER | NON_ASCII_SPACE | NON_ASCII_OTHER;

/**
 * Compact character-set representation using a 4×32-bit ASCII bitmask (code points 0..127),
 * a 4-bit non-ASCII category mask (letter/number/space/other), and optional exact non-ASCII
 * code points so disjointness checks (including `\p{L}` vs `\s`) run cleanly in O(1).
 */
interface CharSet {
  m0: number;
  m1: number;
  m2: number;
  m3: number;
  nonAsciiMask: number;
  nonAsciiPoints?: Set<number>;
}

const ALL_MASK = -1; // 0xffffffff signed 32-bit

function emptyCharSet(): CharSet {
  return { m0: 0, m1: 0, m2: 0, m3: 0, nonAsciiMask: 0 };
}

function allCharSet(): CharSet {
  return { m0: ALL_MASK, m1: ALL_MASK, m2: ALL_MASK, m3: ALL_MASK, nonAsciiMask: NON_ASCII_ALL };
}

function addCodePoint(set: CharSet, cp: number): void {
  if (cp < 0) return;
  if (cp < 32) {
    set.m0 |= 1 << cp;
  } else if (cp < 64) {
    set.m1 |= 1 << (cp - 32);
  } else if (cp < 96) {
    set.m2 |= 1 << (cp - 64);
  } else if (cp < 128) {
    set.m3 |= 1 << (cp - 96);
  } else if (set.nonAsciiMask !== NON_ASCII_ALL) {
    if (!set.nonAsciiPoints) {
      set.nonAsciiPoints = new Set([cp]);
    } else {
      set.nonAsciiPoints.add(cp);
    }
  }
}

function addCodePointRange(set: CharSet, start: number, end: number): void {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const asciiHi = Math.min(hi, 127);
  for (let cp = Math.max(0, lo); cp <= asciiHi; cp++) {
    addCodePoint(set, cp);
  }
  if (hi >= 128) {
    if (hi - Math.max(128, lo) > 64) {
      set.nonAsciiMask = NON_ASCII_ALL;
      set.nonAsciiPoints = undefined;
    } else {
      for (let cp = Math.max(128, lo); cp <= hi; cp++) {
        addCodePoint(set, cp);
      }
    }
  }
}

function mergeCharSet(target: CharSet, source: CharSet): void {
  target.m0 |= source.m0;
  target.m1 |= source.m1;
  target.m2 |= source.m2;
  target.m3 |= source.m3;
  target.nonAsciiMask |= source.nonAsciiMask;
  if (target.nonAsciiMask === NON_ASCII_ALL) {
    target.nonAsciiPoints = undefined;
  } else if (source.nonAsciiPoints && source.nonAsciiPoints.size > 0) {
    if (!target.nonAsciiPoints) {
      target.nonAsciiPoints = new Set(source.nonAsciiPoints);
    } else {
      for (const cp of source.nonAsciiPoints) {
        target.nonAsciiPoints.add(cp);
      }
    }
  }
}

function invertCharSet(set: CharSet): CharSet {
  return {
    m0: ~set.m0,
    m1: ~set.m1,
    m2: ~set.m2,
    m3: ~set.m3,
    nonAsciiMask: ~set.nonAsciiMask & NON_ASCII_ALL,
  };
}

function charSetsOverlap(a: CharSet, b: CharSet): boolean {
  if ((a.m0 & b.m0) !== 0 || (a.m1 & b.m1) !== 0 || (a.m2 & b.m2) !== 0 || (a.m3 & b.m3) !== 0) {
    return true;
  }
  if ((a.nonAsciiMask & b.nonAsciiMask) !== 0) {
    return true;
  }
  if (a.nonAsciiMask !== 0 && b.nonAsciiPoints && b.nonAsciiPoints.size > 0) {
    return true;
  }
  if (b.nonAsciiMask !== 0 && a.nonAsciiPoints && a.nonAsciiPoints.size > 0) {
    return true;
  }
  if (a.nonAsciiPoints && b.nonAsciiPoints) {
    for (const cp of a.nonAsciiPoints) {
      if (b.nonAsciiPoints.has(cp)) {
        return true;
      }
    }
  }
  return false;
}

function digitCharSet(): CharSet {
  const s = emptyCharSet();
  addCodePointRange(s, 0x30, 0x39); // 0-9
  return s;
}

function wordCharSet(): CharSet {
  const s = emptyCharSet();
  addCodePointRange(s, 0x30, 0x39); // 0-9
  addCodePointRange(s, 0x41, 0x5a); // A-Z
  addCodePointRange(s, 0x61, 0x7a); // a-z
  addCodePoint(s, 0x5f); // _
  return s;
}

function spaceCharSet(): CharSet {
  const s = emptyCharSet();
  addCodePoint(s, 0x09); // \t
  addCodePoint(s, 0x0a); // \n
  addCodePoint(s, 0x0b); // \v
  addCodePoint(s, 0x0c); // \f
  addCodePoint(s, 0x0d); // \r
  addCodePoint(s, 0x20); // space
  s.nonAsciiMask = NON_ASCII_SPACE;
  return s;
}

function dotCharSet(): CharSet {
  const s = allCharSet();
  // Exclude \n and \r from standard `.`
  s.m0 &= ~(1 << 0x0a) & ~(1 << 0x0d);
  return s;
}

function unicodePropertyCharSet(kind: string, negated: boolean): CharSet {
  const base = emptyCharSet();
  const normalized = kind.trim();
  if (/^(?:L|Letter|Lu|Ll|Lt|Lm|Lo|General_Category=(?:L|Letter|Lu|Ll|Lt|Lm|Lo))$/i.test(normalized)) {
    if (/^(?:Lu|General_Category=Lu)$/i.test(normalized)) {
      addCodePointRange(base, 0x41, 0x5a);
    } else if (/^(?:Ll|General_Category=Ll)$/i.test(normalized)) {
      addCodePointRange(base, 0x61, 0x7a);
    } else {
      addCodePointRange(base, 0x41, 0x5a);
      addCodePointRange(base, 0x61, 0x7a);
    }
    base.nonAsciiMask = NON_ASCII_LETTER;
  } else if (/^(?:N|Number|Nd|General_Category=(?:N|Number|Nd))$/i.test(normalized)) {
    addCodePointRange(base, 0x30, 0x39);
    base.nonAsciiMask = NON_ASCII_NUMBER;
  } else if (/^(?:Z|Separator|Zs|Zl|Zp|General_Category=(?:Z|Separator|Zs|Zl|Zp))$/i.test(normalized)) {
    addCodePoint(base, 0x20);
    base.nonAsciiMask = NON_ASCII_SPACE;
  } else {
    return allCharSet();
  }
  return negated ? invertCharSet(base) : base;
}

interface Quantifier {
  min: number;
  max: number;
  unbounded: boolean;
}

type RegexNode =
  | { kind: 'atom'; charset: CharSet }
  | { kind: 'assertion' }
  | { kind: 'backref' }
  | { kind: 'quantified'; body: RegexNode; quant: Quantifier }
  | { kind: 'group'; branches: RegexNode[][]; isLookaround: boolean };

interface ParsedEscape {
  kind: 'charset' | 'assertion' | 'backref' | 'codepoint';
  charset?: CharSet;
  codePoint?: number;
  nextIndex: number;
}

function readEscape(pattern: string, index: number, inCharClass: boolean): ParsedEscape | null {
  if (index >= pattern.length) return null;
  const ch = pattern[index];
  const nextIndex = index + 1;

  if (!inCharClass && (ch === 'b' || ch === 'B')) {
    return { kind: 'assertion', nextIndex };
  }

  if (ch === 'd') return { kind: 'charset', charset: digitCharSet(), nextIndex };
  if (ch === 'D') return { kind: 'charset', charset: invertCharSet(digitCharSet()), nextIndex };
  if (ch === 'w') return { kind: 'charset', charset: wordCharSet(), nextIndex };
  if (ch === 'W') return { kind: 'charset', charset: invertCharSet(wordCharSet()), nextIndex };
  if (ch === 's') return { kind: 'charset', charset: spaceCharSet(), nextIndex };
  if (ch === 'S') return { kind: 'charset', charset: invertCharSet(spaceCharSet()), nextIndex };

  if (ch === 't') return { kind: 'codepoint', codePoint: 0x09, nextIndex };
  if (ch === 'n') return { kind: 'codepoint', codePoint: 0x0a, nextIndex };
  if (ch === 'v') return { kind: 'codepoint', codePoint: 0x0b, nextIndex };
  if (ch === 'f') return { kind: 'codepoint', codePoint: 0x0c, nextIndex };
  if (ch === 'r') return { kind: 'codepoint', codePoint: 0x0d, nextIndex };
  if (ch === '0' && !/[0-9]/.test(pattern[nextIndex] ?? '')) {
    return { kind: 'codepoint', codePoint: 0, nextIndex };
  }

  if (ch === 'x' && /^[0-9a-fA-F]{2}/.test(pattern.slice(nextIndex))) {
    const cp = parseInt(pattern.slice(nextIndex, nextIndex + 2), 16);
    return { kind: 'codepoint', codePoint: cp, nextIndex: nextIndex + 2 };
  }

  if (ch === 'u') {
    if (pattern[nextIndex] === '{') {
      const close = pattern.indexOf('}', nextIndex + 1);
      if (close !== -1) {
        const hex = pattern.slice(nextIndex + 1, close);
        if (/^[0-9a-fA-F]+$/.test(hex)) {
          return { kind: 'codepoint', codePoint: parseInt(hex, 16), nextIndex: close + 1 };
        }
      }
    } else if (/^[0-9a-fA-F]{4}/.test(pattern.slice(nextIndex))) {
      const cp = parseInt(pattern.slice(nextIndex, nextIndex + 4), 16);
      return { kind: 'codepoint', codePoint: cp, nextIndex: nextIndex + 4 };
    }
  }

  if ((ch === 'p' || ch === 'P') && pattern[nextIndex] === '{') {
    const close = pattern.indexOf('}', nextIndex + 1);
    if (close !== -1) {
      const prop = pattern.slice(nextIndex + 1, close);
      return {
        kind: 'charset',
        charset: unicodePropertyCharSet(prop, ch === 'P'),
        nextIndex: close + 1,
      };
    }
  }

  if (ch === 'c' && /^[a-zA-Z]/.test(pattern[nextIndex] ?? '')) {
    return {
      kind: 'codepoint',
      codePoint: pattern.charCodeAt(nextIndex) % 32,
      nextIndex: nextIndex + 1,
    };
  }

  if (!inCharClass && ch >= '1' && ch <= '9') {
    let end = nextIndex;
    while (end < pattern.length && pattern[end] >= '0' && pattern[end] <= '9') {
      end++;
    }
    return { kind: 'backref', nextIndex: end };
  }

  if (!inCharClass && ch === 'k' && pattern[nextIndex] === '<') {
    const close = pattern.indexOf('>', nextIndex + 1);
    if (close !== -1) {
      return { kind: 'backref', nextIndex: close + 1 };
    }
  }

  const cp = pattern.codePointAt(index) ?? ch.charCodeAt(0);
  const step = cp > 0xffff ? 2 : 1;
  return { kind: 'codepoint', codePoint: cp, nextIndex: index + step };
}

function parseCharClass(pattern: string, startIndex: number): { charset: CharSet; nextIndex: number } | null {
  let i = startIndex + 1; // skip '['
  if (i >= pattern.length) return null;

  let negated = false;
  if (pattern[i] === '^') {
    negated = true;
    i++;
  }

  const set = emptyCharSet();

  while (i < pattern.length && pattern[i] !== ']') {
    let startCp: number | null = null;

    if (pattern[i] === '\\') {
      const esc = readEscape(pattern, i + 1, true);
      if (!esc) return null;
      i = esc.nextIndex;
      if (esc.kind === 'charset' && esc.charset) {
        mergeCharSet(set, esc.charset);
      } else if (esc.kind === 'codepoint' && esc.codePoint !== undefined) {
        startCp = esc.codePoint;
      }
    } else {
      const cp = pattern.codePointAt(i) ?? pattern.charCodeAt(i);
      startCp = cp;
      i += cp > 0xffff ? 2 : 1;
    }

    if (startCp !== null) {
      if (pattern[i] === '-' && i + 1 < pattern.length && pattern[i + 1] !== ']') {
        let endCp: number | null = null;
        const dashIndex = i;
        i++; // skip '-'
        if (pattern[i] === '\\') {
          const escEnd = readEscape(pattern, i + 1, true);
          if (!escEnd) return null;
          if (escEnd.kind === 'codepoint' && escEnd.codePoint !== undefined) {
            endCp = escEnd.codePoint;
            i = escEnd.nextIndex;
          } else {
            // Range cannot end with a shorthand class; treat startCp and '-' literally.
            addCodePoint(set, startCp);
            addCodePoint(set, 0x2d);
            i = dashIndex + 1;
            continue;
          }
        } else {
          endCp = pattern.codePointAt(i) ?? pattern.charCodeAt(i);
          i += endCp > 0xffff ? 2 : 1;
        }
        addCodePointRange(set, startCp, endCp);
      } else {
        addCodePoint(set, startCp);
      }
    }
  }

  if (i >= pattern.length || pattern[i] !== ']') {
    return null;
  }

  return { charset: negated ? invertCharSet(set) : set, nextIndex: i + 1 };
}

function parseQuantifier(pattern: string, index: number): { quant: Quantifier; nextIndex: number } | null {
  if (index >= pattern.length) return null;
  const ch = pattern[index];
  let quant: Quantifier | null = null;
  let end = index;

  if (ch === '*') {
    quant = { min: 0, max: Infinity, unbounded: true };
    end = index + 1;
  } else if (ch === '+') {
    quant = { min: 1, max: Infinity, unbounded: true };
    end = index + 1;
  } else if (ch === '?') {
    quant = { min: 0, max: 1, unbounded: false };
    end = index + 1;
  } else if (ch === '{') {
    const match = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index));
    if (match) {
      const min = Number(match[1]);
      const max =
        match[2] === undefined ? min : match[2] === '' ? Infinity : Number(match[2]);
      // Treat open-ended `{m,}` or wide `{m,n}` where n - m > 50 as unbounded.
      const unbounded = max === Infinity || max - min > 50;
      quant = { min, max, unbounded };
      end = index + match[0].length;
    }
  }

  if (!quant) return null;

  if (pattern[end] === '?' || pattern[end] === '+') {
    end++;
  }
  return { quant, nextIndex: end };
}

function parseGroupPrefix(pattern: string, openParenIndex: number): { isLookaround: boolean; nextIndex: number } {
  const i = openParenIndex + 1;
  if (pattern[i] !== '?') {
    return { isLookaround: false, nextIndex: i };
  }
  const next = pattern[i + 1];
  if (next === ':' || next === '=') {
    return { isLookaround: next === '=', nextIndex: i + 2 };
  }
  if (next === '!') {
    return { isLookaround: true, nextIndex: i + 2 };
  }
  if (next === '<') {
    const afterLt = pattern[i + 2];
    if (afterLt === '=' || afterLt === '!') {
      return { isLookaround: true, nextIndex: i + 3 };
    }
    const closeGt = pattern.indexOf('>', i + 2);
    if (closeGt !== -1) {
      return { isLookaround: false, nextIndex: closeGt + 1 };
    }
  }
  // Inline modifier group `(?i:...)` / `(?i-s:...)`
  const modMatch = /^[imsuxv]*(?:-[imsuxv]*)?:/.exec(pattern.slice(i + 1));
  if (modMatch) {
    return { isLookaround: false, nextIndex: i + 1 + modMatch[0].length };
  }
  return { isLookaround: false, nextIndex: i };
}

function parseAlternation(
  pattern: string,
  startIndex: number,
  stopAtCloseParen: boolean
): { branches: RegexNode[][]; nextIndex: number } | null {
  const branches: RegexNode[][] = [];
  let current: RegexNode[] = [];
  let i = startIndex;

  while (i < pattern.length) {
    const ch = pattern[i];

    if (ch === ')' && stopAtCloseParen) {
      branches.push(current);
      return { branches, nextIndex: i + 1 };
    }

    if (ch === '|') {
      branches.push(current);
      current = [];
      i++;
      continue;
    }

    let node: RegexNode | null = null;
    if (ch === '(') {
      const header = parseGroupPrefix(pattern, i);
      const inner = parseAlternation(pattern, header.nextIndex, true);
      if (!inner) return null;
      i = inner.nextIndex;
      node = { kind: 'group', branches: inner.branches, isLookaround: header.isLookaround };
    } else if (ch === '[') {
      const cls = parseCharClass(pattern, i);
      if (!cls) return null;
      i = cls.nextIndex;
      node = { kind: 'atom', charset: cls.charset };
    } else if (ch === '\\') {
      const esc = readEscape(pattern, i + 1, false);
      if (!esc) return null;
      i = esc.nextIndex;
      if (esc.kind === 'assertion') {
        node = { kind: 'assertion' };
      } else if (esc.kind === 'backref') {
        node = { kind: 'backref' };
      } else if (esc.kind === 'charset' && esc.charset) {
        node = { kind: 'atom', charset: esc.charset };
      } else if (esc.kind === 'codepoint' && esc.codePoint !== undefined) {
        const s = emptyCharSet();
        addCodePoint(s, esc.codePoint);
        node = { kind: 'atom', charset: s };
      }
    } else if (ch === '.') {
      i++;
      node = { kind: 'atom', charset: dotCharSet() };
    } else if (ch === '^' || ch === '$') {
      i++;
      node = { kind: 'assertion' };
    } else if (ch === '*' || ch === '+' || ch === '?') {
      // Stray quantifier: syntax error will be reported by `new RegExp`.
      return null;
    } else {
      const cp = pattern.codePointAt(i) ?? pattern.charCodeAt(i);
      i += cp > 0xffff ? 2 : 1;
      const s = emptyCharSet();
      addCodePoint(s, cp);
      node = { kind: 'atom', charset: s };
    }

    if (!node) return null;

    const parsedQuant = parseQuantifier(pattern, i);
    if (parsedQuant) {
      i = parsedQuant.nextIndex;
      node = { kind: 'quantified', body: node, quant: parsedQuant.quant };
    }

    current.push(node);
  }

  if (stopAtCloseParen) {
    return null;
  }

  branches.push(current);
  return { branches, nextIndex: i };
}

interface NodeStats {
  minLength: number;
  maxLength: number;
  containsUnbounded: boolean;
  firstChars: CharSet;
  lastChars: CharSet;
}

function getSequenceStats(seq: readonly RegexNode[]): NodeStats {
  let minLength = 0;
  let maxLength = 0;
  let containsUnbounded = false;
  const firstChars = emptyCharSet();
  let firstDone = false;

  for (const node of seq) {
    const st = getNodeStats(node);
    minLength += st.minLength;
    maxLength = maxLength === Infinity || st.maxLength === Infinity ? Infinity : maxLength + st.maxLength;
    if (st.containsUnbounded) containsUnbounded = true;
    if (!firstDone && st.maxLength > 0) {
      mergeCharSet(firstChars, st.firstChars);
      if (st.minLength > 0) {
        firstDone = true;
      }
    }
  }

  const lastChars = emptyCharSet();
  for (let i = seq.length - 1; i >= 0; i--) {
    const st = getNodeStats(seq[i]);
    if (st.maxLength > 0) {
      mergeCharSet(lastChars, st.lastChars);
      if (st.minLength > 0) break;
    }
  }

  return { minLength, maxLength, containsUnbounded, firstChars, lastChars };
}

function getNodeStats(node: RegexNode): NodeStats {
  if (node.kind === 'atom') {
    return {
      minLength: 1,
      maxLength: 1,
      containsUnbounded: false,
      firstChars: node.charset,
      lastChars: node.charset,
    };
  }
  if (node.kind === 'assertion') {
    return {
      minLength: 0,
      maxLength: 0,
      containsUnbounded: false,
      firstChars: emptyCharSet(),
      lastChars: emptyCharSet(),
    };
  }
  if (node.kind === 'backref') {
    const all = allCharSet();
    return {
      minLength: 0,
      maxLength: Infinity,
      containsUnbounded: false,
      firstChars: all,
      lastChars: all,
    };
  }
  if (node.kind === 'quantified') {
    const bodyStats = getNodeStats(node.body);
    // Lookarounds never propagate unbounded repeat risk to enclosing groups.
    if (node.body.kind === 'group' && node.body.isLookaround) {
      return {
        minLength: 0,
        maxLength: 0,
        containsUnbounded: false,
        firstChars: emptyCharSet(),
        lastChars: emptyCharSet(),
      };
    }
    const minLength = bodyStats.minLength * node.quant.min;
    const maxLength =
      node.quant.max === Infinity || bodyStats.maxLength === Infinity
        ? node.quant.max === 0 || bodyStats.maxLength === 0
          ? 0
          : Infinity
        : bodyStats.maxLength * node.quant.max;
    return {
      minLength,
      maxLength,
      containsUnbounded:
        bodyStats.containsUnbounded || (node.quant.unbounded && bodyStats.maxLength > 0),
      firstChars: node.quant.max === 0 ? emptyCharSet() : bodyStats.firstChars,
      lastChars: node.quant.max === 0 ? emptyCharSet() : bodyStats.lastChars,
    };
  }
  // group
  if (node.isLookaround) {
    return {
      minLength: 0,
      maxLength: 0,
      containsUnbounded: false,
      firstChars: emptyCharSet(),
      lastChars: emptyCharSet(),
    };
  }
  let minLength = Infinity;
  let maxLength = 0;
  let containsUnbounded = false;
  const firstChars = emptyCharSet();
  const lastChars = emptyCharSet();
  for (const branch of node.branches) {
    const st = getSequenceStats(branch);
    if (st.minLength < minLength) minLength = st.minLength;
    if (st.maxLength > maxLength) maxLength = st.maxLength;
    if (st.containsUnbounded) containsUnbounded = true;
    mergeCharSet(firstChars, st.firstChars);
    mergeCharSet(lastChars, st.lastChars);
  }
  if (minLength === Infinity) minLength = 0;
  return { minLength, maxLength, containsUnbounded, firstChars, lastChars };
}

/**
 * Extracts a fixed-length sequence of character sets when a branch contains only
 * single-character atoms (and zero-width assertions / non-alternating fixed groups),
 * enabling accurate prefix-overlap detection like `(a|aa)+` or `(ab|aba)+`.
 */
function extractFixedCharSequence(seq: readonly RegexNode[]): CharSet[] | null {
  const out: CharSet[] = [];
  for (const node of seq) {
    if (node.kind === 'assertion') continue;
    if (node.kind === 'atom') {
      out.push(node.charset);
    } else if (node.kind === 'group') {
      if (node.isLookaround) continue;
      if (node.branches.length !== 1) return null;
      const inner = extractFixedCharSequence(node.branches[0]);
      if (!inner) return null;
      out.push(...inner);
    } else {
      return null;
    }
  }
  return out;
}

function findAdjacentNonAssertion(
  seq: readonly RegexNode[],
  fromIndex: number,
  step: 1 | -1
): RegexNode | null {
  for (let i = fromIndex + step; i >= 0 && i < seq.length; i += step) {
    const st = getNodeStats(seq[i]);
    if (st.maxLength === 0) continue; // skip zero-width assertions/lookarounds
    return seq[i];
  }
  return null;
}

function isSimpleAtomQuantified(node: RegexNode): CharSet | null {
  if (node.kind === 'quantified' && node.quant.unbounded && node.body.kind === 'atom') {
    return node.body.charset;
  }
  return null;
}

function hasAmbiguousLoopAlternation(branches: readonly RegexNode[][]): boolean {
  if (branches.length < 2) return false;

  const statsList = branches.map((b) => getSequenceStats(b));
  const allFirstChars = emptyCharSet();

  for (const st of statsList) {
    if (st.minLength === 0) {
      // Nullable branch inside an unbounded loop (e.g. `(a|)+`, `(a?|b)+`)
      return true;
    }
    mergeCharSet(allFirstChars, st.firstChars);
  }

  const fixedSeqs = branches.map((b) => extractFixedCharSequence(b));

  for (let i = 0; i < branches.length; i++) {
    for (let j = i + 1; j < branches.length; j++) {
      const a = fixedSeqs[i];
      const b = fixedSeqs[j];
      if (!a || !b || a.length === 0 || b.length === 0) continue;

      if (a.length === 1 && b.length === 1 && charSetsOverlap(a[0], b[0])) {
        // Overlapping single-char alternatives inside an unbounded repeat, e.g. `(\w|\d)+`, `(a|a)+`
        return true;
      }

      if (a.length !== b.length) {
        const short = a.length < b.length ? a : b;
        const long = a.length < b.length ? b : a;
        let isPrefix = true;
        for (let k = 0; k < short.length; k++) {
          if (!charSetsOverlap(short[k], long[k])) {
            isPrefix = false;
            break;
          }
        }
        // Prefix overlap whose remainder overlaps a branch start, e.g. `(a|aa)+`, `(aa|a)+`, `(ab|aba)+`
        if (isPrefix && charSetsOverlap(long[short.length], allFirstChars)) {
          return true;
        }
      }
    }
  }

  return false;
}

function checkSequenceInLoop(seq: readonly RegexNode[]): string | null {
  for (let i = 0; i < seq.length; i++) {
    const node = seq[i];
    const err = checkNode(node, false);
    if (err) return err;

    const st = getNodeStats(node);
    if (!st.containsUnbounded) continue;

    // A nested unbounded group or backref inside an unbounded loop is unsafe (e.g. `((?:\d+\.)+)+`, `(a+)+`).
    const atomSet = isSimpleAtomQuantified(node);
    if (!atomSet) {
      return UNSAFE_REDOS_MESSAGE;
    }

    // Safe only when bounded by a mandatory (`minLength >= 1`) disjoint delimiter:
    // either immediately following, OR (at the end of the loop) preceded by one AND wrapping to a disjoint start.
    const nextNode = findAdjacentNonAssertion(seq, i, 1);
    if (nextNode) {
      const nextStats = getNodeStats(nextNode);
      if (nextStats.minLength >= 1 && !charSetsOverlap(atomSet, nextStats.firstChars)) {
        continue;
      }
      return UNSAFE_REDOS_MESSAGE;
    }

    const prevNode = findAdjacentNonAssertion(seq, i, -1);
    const firstNode = findAdjacentNonAssertion(seq, -1, 1);
    if (prevNode && firstNode && firstNode !== node) {
      const prevStats = getNodeStats(prevNode);
      const firstStats = getNodeStats(firstNode);
      if (
        prevStats.minLength >= 1 &&
        firstStats.minLength >= 1 &&
        !charSetsOverlap(atomSet, prevStats.lastChars) &&
        !charSetsOverlap(atomSet, firstStats.firstChars)
      ) {
        continue;
      }
    }

    return UNSAFE_REDOS_MESSAGE;
  }

  return null;
}

function checkNode(node: RegexNode, insideUnboundedLoop: boolean): string | null {
  if (node.kind === 'atom' || node.kind === 'assertion' || node.kind === 'backref') {
    return null;
  }

  if (node.kind === 'quantified') {
    if (node.body.kind === 'group' && node.body.isLookaround) {
      // Analyze inside lookaround independently so `(?:(?=(a+)+)foo)` is caught
      // while `((?=\w+)foo)+` does not propagate unbounded risk outward.
      return checkGroupBranches(node.body.branches, false);
    }

    if (node.quant.unbounded) {
      const bodyStats = getNodeStats(node.body);
      if (bodyStats.maxLength > 0 && bodyStats.containsUnbounded) {
        if (node.body.kind === 'group') {
          if (hasAmbiguousLoopAlternation(node.body.branches)) {
            return UNSAFE_REDOS_MESSAGE;
          }
          for (const branch of node.body.branches) {
            const err = checkSequenceInLoop(branch);
            if (err) return err;
          }
          return null;
        }
        return UNSAFE_REDOS_MESSAGE;
      }

      if (node.body.kind === 'group') {
        if (hasAmbiguousLoopAlternation(node.body.branches)) {
          return UNSAFE_REDOS_MESSAGE;
        }
        return checkGroupBranches(node.body.branches, true);
      }
    }

    return checkNode(node.body, insideUnboundedLoop);
  }

  // group
  if (node.isLookaround) {
    return checkGroupBranches(node.branches, false);
  }
  if (insideUnboundedLoop && hasAmbiguousLoopAlternation(node.branches)) {
    return UNSAFE_REDOS_MESSAGE;
  }
  return checkGroupBranches(node.branches, insideUnboundedLoop);
}

function checkGroupBranches(branches: readonly RegexNode[][], insideUnboundedLoop: boolean): string | null {
  for (const branch of branches) {
    for (const node of branch) {
      const err = checkNode(node, insideUnboundedLoop);
      if (err) return err;
    }
  }
  return null;
}

/**
 * Static safety check to catch catastrophic backtracking (ReDoS) constructs such as
 * ambiguous nested unbounded quantifiers (`(a+)+`, `(a*)*`, `(?:x+y?)+`) and overlapping
 * loop alternations (`(a|aa)+`, `(\w|\d)+`), while allowing safe bounded quantifiers,
 * disjoint delimited repeats (`(?:[a-z]+\s+)+`, `(?:<[^>]+>)+`), and lookarounds.
 */
export function hasUnsafeRegexPattern(pattern: string): string | null {
  if (pattern.length > MAX_REGEX_PATTERN_LENGTH) {
    return `Regular expression exceeds maximum length of ${MAX_REGEX_PATTERN_LENGTH} characters.`;
  }

  const parsed = parseAlternation(pattern, 0, false);
  if (!parsed) {
    // Let `new RegExp` report syntax errors for malformed patterns.
    return null;
  }

  return checkGroupBranches(parsed.branches, false);
}

/**
 * Shared validated regex compiler used by both string exclusions (`global: true`) and
 * field-name exclusions (`global: false`).
 *
 * Adds the `'u'` flag when Unicode property/code-point escapes or UTF-16 surrogate pairs
 * are detected; if `'u'` compilation throws (e.g. identity escapes like `\-`, `\/`, `\:`
 * outside a character class), retries once without `'u'` before declaring the pattern
 * invalid. Never falls back to literal exact matching.
 */
export function compileRegexPattern(
  pattern: string,
  options: { global: boolean }
): ExclusionValidationResult {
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

  const baseFlags = options.global ? 'g' : '';

  if (UNICODE_SYNTAX_REGEX.test(pattern)) {
    try {
      const unicodeRegex = new RegExp(pattern, `${baseFlags}u`);
      return { valid: true, error: null, regex: unicodeRegex };
    } catch {
      // Retry without 'u' so valid non-unicode patterns (e.g. identity escapes) still compile.
    }
  }

  try {
    const regex = new RegExp(pattern, baseFlags);
    return { valid: true, error: null, regex };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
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

  return compileRegexPattern(pattern, { global: true });
}

/**
 * Computes the character-span complement `[0, textLength) \ matchedSpans` for a single
 * negated exclusion rule, merging overlapping or adjacent matches first.
 */
export function invertSpans(textLength: number, matchedSpans: readonly TextSpan[]): TextSpan[] {
  if (textLength <= 0) {
    return [];
  }
  if (matchedSpans.length === 0) {
    return [{ start: 0, end: textLength }];
  }

  const sorted = [...matchedSpans]
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  if (sorted.length === 0) {
    return [{ start: 0, end: textLength }];
  }

  const merged: TextSpan[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const current = merged[merged.length - 1];
    const next = sorted[i];
    if (next.start <= current.end) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push({ ...next });
    }
  }

  const inverted: TextSpan[] = [];
  let cursor = 0;

  for (const span of merged) {
    const start = Math.max(0, Math.min(span.start, textLength));
    const end = Math.max(0, Math.min(span.end, textLength));
    if (start > cursor) {
      inverted.push({ start: cursor, end: start });
    }
    if (end > cursor) {
      cursor = end;
    }
  }

  if (cursor < textLength) {
    inverted.push({ start: cursor, end: textLength });
  }

  return inverted;
}

/**
 * Finds all non-empty character spans matched by a single active, valid exclusion rule.
 * Returns `null` when the rule is disabled, empty, or has an invalid/unsafe regex so
 * negation never treats inactive or invalid rules as matching nothing.
 */
function collectRuleMatchSpans(input: string, rule: ExclusionRule): TextSpan[] | null {
  if (!rule.enabled || rule.pattern.length === 0) {
    return null;
  }

  if (rule.mode === 'exact') {
    const spans: TextSpan[] = [];
    let searchFrom = 0;
    while (searchFrom < input.length) {
      const idx = input.indexOf(rule.pattern, searchFrom);
      if (idx === -1) break;
      spans.push({ start: idx, end: idx + rule.pattern.length });
      searchFrom = idx + rule.pattern.length;
    }
    return spans;
  }

  if (rule.mode === 'regex') {
    const compiled = validateExclusionPattern(rule.pattern, 'regex');
    if (!compiled.valid || !compiled.regex) {
      // Invalid or unsafe regexes are never executed or inverted.
      return null;
    }

    const spans: TextSpan[] = [];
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

    return spans;
  }

  return null;
}

/**
 * Collects all non-empty protected character spans `[start, end)` determined by
 * enabled user-defined exact and regex exclusions within a single string value.
 * When a rule has `negate: true`, that rule's matching predicate is inverted so
 * spans not matching its pattern are excluded instead.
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
    const matched = collectRuleMatchSpans(input, rule);
    if (matched === null) {
      continue;
    }
    const effectiveSpans = rule.negate ? invertSpans(input.length, matched) : matched;
    for (const span of effectiveSpans) {
      spans.push(span);
    }
  }

  return spans;
}
