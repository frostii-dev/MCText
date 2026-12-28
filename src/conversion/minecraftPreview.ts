import { parseTree, type Node as JsonNode } from 'jsonc-parser';
import { isMap, isPair, isScalar, isSeq, parseDocument } from 'yaml';
import { formatKeyPath, type PathSegment } from './keyPaths';
import type { ConfigFormat } from './types';

export type PreviewMode = 'chat' | 'lore' | 'motd';

export interface PreviewSegment {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  obfuscated: boolean;
  isPlaceholder?: boolean;
}

export interface PreviewEntry {
  path: string;
  rawText: string;
  segments: PreviewSegment[];
  line: number;
}

export interface ParseMinecraftTextOptions {
  defaultColor?: string;
  defaultItalic?: boolean;
}

export const DEFAULT_MC_COLOR = '#FFFFFF';
export const DEFAULT_LORE_COLOR = '#AA00AA';
export const DEFAULT_MOTD_COLOR = '#AAAAAA';

function buildLineOffsets(text: string): number[] {
  const offsets = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

function offsetToLine(lineOffsets: number[], offset: number): number {
  if (offset <= 0 || lineOffsets.length <= 1) return 1;
  let lo = 0;
  let hi = lineOffsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineOffsets[mid] <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(1, lo);
}

export const LEGACY_COLOR_MAP: Record<string, string> = {
  '0': '#000000',
  '1': '#0000AA',
  '2': '#00AA00',
  '3': '#00AAAA',
  '4': '#AA0000',
  '5': '#AA00AA',
  '6': '#FFAA00',
  '7': '#AAAAAA',
  '8': '#555555',
  '9': '#5555FF',
  a: '#55FF55',
  b: '#55FFFF',
  c: '#FF5555',
  d: '#FF55FF',
  e: '#FFFF55',
  f: '#FFFFFF',
};

export const MINIMESSAGE_NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  dark_blue: '#0000AA',
  dark_green: '#00AA00',
  dark_aqua: '#00AAAA',
  dark_red: '#AA0000',
  dark_purple: '#AA00AA',
  gold: '#FFAA00',
  gray: '#AAAAAA',
  grey: '#AAAAAA',
  dark_gray: '#555555',
  dark_grey: '#555555',
  blue: '#5555FF',
  green: '#55FF55',
  aqua: '#55FFFF',
  red: '#FF5555',
  light_purple: '#FF55FF',
  yellow: '#FFFF55',
  white: '#FFFFFF',
};

interface TextStyleState {
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  obfuscated: boolean;
}

function defaultStyleState(options?: ParseMinecraftTextOptions): TextStyleState {
  return {
    color: options?.defaultColor ?? DEFAULT_MC_COLOR,
    bold: false,
    italic: options?.defaultItalic ?? false,
    underline: false,
    strikethrough: false,
    obfuscated: false,
  };
}

function explicitColorResetState(color: string): TextStyleState {
  return {
    color,
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    obfuscated: false,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function interpolateGradient(stops: string[], ratio: number): string {
  if (stops.length === 0) return DEFAULT_MC_COLOR;
  if (stops.length === 1) return stops[0];
  const clamped = Math.max(0, Math.min(1, ratio));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  const [r1, g1, b1] = hexToRgb(stops[idx]);
  const [r2, g2, b2] = hexToRgb(stops[idx + 1]);
  return rgbToHex(r1 + (r2 - r1) * localT, g1 + (g2 - g1) * localT, b1 + (b2 - b1) * localT);
}

const RAINBOW_STOPS = ['#FF5555', '#FFAA00', '#FFFF55', '#55FF55', '#55FFFF', '#5555FF', '#FF55FF'];

function pushSegment(
  segments: PreviewSegment[],
  text: string,
  state: TextStyleState,
  isPlaceholder = false
): void {
  if (!text) return;
  const prev = segments[segments.length - 1];
  if (
    prev &&
    !prev.isPlaceholder &&
    !isPlaceholder &&
    prev.color === state.color &&
    prev.bold === state.bold &&
    prev.italic === state.italic &&
    prev.underline === state.underline &&
    prev.strikethrough === state.strikethrough &&
    prev.obfuscated === state.obfuscated
  ) {
    prev.text += text;
    return;
  }
  segments.push({
    text,
    color: state.color,
    bold: state.bold,
    italic: state.italic,
    underline: state.underline,
    strikethrough: state.strikethrough,
    obfuscated: state.obfuscated,
    ...(isPlaceholder ? { isPlaceholder: true } : {}),
  });
}

function resolveMiniMessageColorArg(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (MINIMESSAGE_NAMED_COLORS[lower]) {
    return MINIMESSAGE_NAMED_COLORS[lower];
  }
  if (/^#[0-9a-f]{6}$/i.test(lower)) {
    return lower.toUpperCase();
  }
  if (/^#[0-9a-f]{3}$/i.test(lower)) {
    const [, a, b, c] = lower.split('');
    return `#${a}${a}${b}${b}${c}${c}`.toUpperCase();
  }
  return null;
}

/**
 * Parses legacy (& / §), hex (&#RRGGBB / §x§R§R...), and MiniMessage tags into styled segments.
 */
export function parseMinecraftFormattedText(
  rawText: string,
  options?: ParseMinecraftTextOptions
): PreviewSegment[] {
  const segments: PreviewSegment[] = [];
  let state = defaultStyleState(options);
  const colorStack: string[] = [];
  let activeGradientStops: string[] | null = null;

  const sectionHexRe = /^[§&][xX](?:[§&][0-9a-fA-F]){6}/;
  const hashHexRe = /^[§&]#([0-9a-fA-F]{6})/;
  const percentPlaceholderRe = /^%[^\s%\r\n]+%/;
  const curlyPlaceholderRe = /^\{[^}\r\n]+\}/;
  const angleTagRe = /^<(\/?[a-zA-Z0-9_:#-]+)>/;

  const emitStyledText = (text: string, isPlaceholder = false) => {
    if (!text) return;
    if (activeGradientStops && activeGradientStops.length >= 2 && !isPlaceholder) {
      const chars = Array.from(text);
      const len = Math.max(chars.length - 1, 1);
      for (let idx = 0; idx < chars.length; idx++) {
        const ratio = chars.length === 1 ? 0 : idx / len;
        pushSegment(
          segments,
          chars[idx],
          { ...state, color: interpolateGradient(activeGradientStops, ratio) },
          false
        );
      }
      return;
    }
    pushSegment(segments, text, state, isPlaceholder);
  };

  let i = 0;
  let plainBuffer = '';

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      emitStyledText(plainBuffer);
      plainBuffer = '';
    }
  };

  while (i < rawText.length) {
    const ch = rawText[i];

    // Legacy & or § formatting / hex sequence
    if ((ch === '&' || ch === '§') && i + 1 < rawText.length) {
      const rest = rawText.slice(i);
      const secMatch = sectionHexRe.exec(rest);
      if (secMatch) {
        flushPlain();
        const digits = secMatch[0].replace(/[§&xX]/g, '');
        state = explicitColorResetState(`#${digits.toUpperCase()}`);
        i += secMatch[0].length;
        continue;
      }

      const hashMatch = hashHexRe.exec(rest);
      if (hashMatch) {
        flushPlain();
        state = explicitColorResetState(`#${hashMatch[1].toUpperCase()}`);
        i += hashMatch[0].length;
        continue;
      }

      const code = rawText[i + 1].toLowerCase();
      if (LEGACY_COLOR_MAP[code]) {
        flushPlain();
        state = explicitColorResetState(LEGACY_COLOR_MAP[code]);
        i += 2;
        continue;
      }
      if (code === 'l') {
        flushPlain();
        state.bold = true;
        i += 2;
        continue;
      }
      if (code === 'o') {
        flushPlain();
        state.italic = true;
        i += 2;
        continue;
      }
      if (code === 'n') {
        flushPlain();
        state.underline = true;
        i += 2;
        continue;
      }
      if (code === 'm') {
        flushPlain();
        state.strikethrough = true;
        i += 2;
        continue;
      }
      if (code === 'k') {
        flushPlain();
        state.obfuscated = true;
        i += 2;
        continue;
      }
      if (code === 'r') {
        flushPlain();
        state = defaultStyleState(options);
        activeGradientStops = null;
        colorStack.length = 0;
        i += 2;
        continue;
      }
    }

    // MiniMessage tags vs <placeholder>
    if (ch === '<') {
      const rest = rawText.slice(i);
      const tagMatch = angleTagRe.exec(rest);
      if (tagMatch) {
        const rawTag = tagMatch[1];
        const lowerTag = rawTag.toLowerCase();
        const isClosing = lowerTag.startsWith('/');
        const tagBody = isClosing ? lowerTag.slice(1) : lowerTag;
        const [tagName, ...tagArgs] = tagBody.split(':');

        // Closing tags
        if (isClosing) {
          if (tagName === 'gradient' || tagName === 'rainbow') {
            flushPlain();
            activeGradientStops = null;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'bold' || tagName === 'b') {
            flushPlain();
            state.bold = false;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'italic' || tagName === 'em' || tagName === 'i') {
            flushPlain();
            state.italic = false;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'underlined' || tagName === 'u') {
            flushPlain();
            state.underline = false;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'strikethrough' || tagName === 'st') {
            flushPlain();
            state.strikethrough = false;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'obfuscated' || tagName === 'obf') {
            flushPlain();
            state.obfuscated = false;
            i += tagMatch[0].length;
            continue;
          }
          if (
            tagName === 'color' ||
            tagName === 'c' ||
            MINIMESSAGE_NAMED_COLORS[tagName] ||
            /^#[0-9a-f]{3,6}$/i.test(tagName)
          ) {
            flushPlain();
            state.color = colorStack.pop() ?? (options?.defaultColor ?? DEFAULT_MC_COLOR);
            i += tagMatch[0].length;
            continue;
          }
        } else {
          if (tagName === 'reset' || tagName === 'r') {
            flushPlain();
            state = defaultStyleState(options);
            activeGradientStops = null;
            colorStack.length = 0;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'bold' || tagName === 'b') {
            flushPlain();
            state.bold = true;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'italic' || tagName === 'em' || tagName === 'i') {
            flushPlain();
            state.italic = true;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'underlined' || tagName === 'u') {
            flushPlain();
            state.underline = true;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'strikethrough' || tagName === 'st') {
            flushPlain();
            state.strikethrough = true;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'obfuscated' || tagName === 'obf') {
            flushPlain();
            state.obfuscated = true;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'rainbow') {
            flushPlain();
            activeGradientStops = RAINBOW_STOPS;
            i += tagMatch[0].length;
            continue;
          }
          if (tagName === 'gradient') {
            const stops = tagArgs
              .map(resolveMiniMessageColorArg)
              .filter((c): c is string => Boolean(c));
            if (stops.length >= 2) {
              flushPlain();
              activeGradientStops = stops;
              i += tagMatch[0].length;
              continue;
            }
          }
          if (tagName === 'color' || tagName === 'c') {
            const resolved = tagArgs[0] ? resolveMiniMessageColorArg(tagArgs[0]) : null;
            if (resolved) {
              flushPlain();
              colorStack.push(state.color);
              state.color = resolved;
              i += tagMatch[0].length;
              continue;
            }
          }
          const directColor = resolveMiniMessageColorArg(tagName);
          if (directColor) {
            flushPlain();
            colorStack.push(state.color);
            state.color = directColor;
            i += tagMatch[0].length;
            continue;
          }
        }

        // Otherwise treat <player> / <command> etc. as a placeholder token!
        flushPlain();
        emitStyledText(tagMatch[0], true);
        i += tagMatch[0].length;
        continue;
      }
    }

    // %placeholder% or {placeholder}
    if (ch === '%') {
      const match = percentPlaceholderRe.exec(rawText.slice(i));
      if (match) {
        flushPlain();
        emitStyledText(match[0], true);
        i += match[0].length;
        continue;
      }
    }
    if (ch === '{') {
      const match = curlyPlaceholderRe.exec(rawText.slice(i));
      if (match) {
        flushPlain();
        emitStyledText(match[0], true);
        i += match[0].length;
        continue;
      }
    }

    plainBuffer += ch;
    i++;
  }

  flushPlain();
  return segments;
}

function collectJsonPreviewEntries(
  node: JsonNode,
  rawInput: string,
  lineOffsets: number[],
  path: PathSegment[],
  out: PreviewEntry[]
): void {
  if (node.type === 'object' && node.children) {
    for (const prop of node.children) {
      if (prop.type === 'property' && prop.children && prop.children.length >= 2) {
        const keyNode = prop.children[0];
        const key =
          keyNode.type === 'string' && typeof keyNode.value === 'string'
            ? keyNode.value
            : String(keyNode.value ?? '');
        collectJsonPreviewEntries(prop.children[1], rawInput, lineOffsets, [...path, key], out);
      }
    }
    return;
  }

  if (node.type === 'array' && node.children) {
    for (let i = 0; i < node.children.length; i++) {
      collectJsonPreviewEntries(node.children[i], rawInput, lineOffsets, [...path, i], out);
    }
    return;
  }

  if (node.type === 'string') {
    const rawToken = rawInput.slice(node.offset, node.offset + node.length);
    const decoded = JSON.parse(rawToken) as string;
    out.push({
      path: formatKeyPath(path) || '(root)',
      rawText: decoded,
      segments: parseMinecraftFormattedText(decoded),
      line: offsetToLine(lineOffsets, node.offset),
    });
  }
}

function collectYamlPreviewEntries(
  node: unknown,
  lineOffsets: number[],
  path: PathSegment[],
  out: PreviewEntry[]
): void {
  if (isMap(node)) {
    for (const item of node.items) {
      if (isPair(item)) {
        const keyName =
          isScalar(item.key) && item.key.value !== null && item.key.value !== undefined
            ? String(item.key.value)
            : '';
        collectYamlPreviewEntries(
          item.value,
          lineOffsets,
          keyName ? [...path, keyName] : path,
          out
        );
      }
    }
    return;
  }

  if (isSeq(node)) {
    for (let i = 0; i < node.items.length; i++) {
      collectYamlPreviewEntries(node.items[i], lineOffsets, [...path, i], out);
    }
    return;
  }

  if (isScalar(node) && typeof node.value === 'string') {
    const range = (node as { range?: [number, number, number] | null }).range;
    const startOffset = Array.isArray(range) && typeof range[0] === 'number' ? range[0] : 0;
    out.push({
      path: formatKeyPath(path) || '(root)',
      rawText: node.value,
      segments: parseMinecraftFormattedText(node.value),
      line: offsetToLine(lineOffsets, startOffset),
    });
  }
}

function unescapePropertiesValueForDisplay(raw: string): string {
  return raw
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '  ')
    .replace(/\\(.)/g, '$1');
}

function collectPropertiesPreviewEntries(output: string): PreviewEntry[] {
  const entries: PreviewEntry[] = [];
  const lines = output.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      i++;
      continue;
    }

    let pos = 0;
    while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t' || line[pos] === '\f')) {
      pos++;
    }
    const keyStart = pos;
    let keyEnd = pos;
    let valStart = line.length;
    let hasSeparator = false;
    while (pos < line.length) {
      const c = line[pos];
      if (c === '\\') {
        pos += 2;
        continue;
      }
      if (c === '=' || c === ':') {
        hasSeparator = true;
        keyEnd = pos;
        valStart = pos + 1;
        while (
          valStart < line.length &&
          (line[valStart] === ' ' || line[valStart] === '\t' || line[valStart] === '\f')
        ) {
          valStart++;
        }
        break;
      }
      if (c === ' ' || c === '\t' || c === '\f') {
        hasSeparator = true;
        keyEnd = pos;
        while (
          pos < line.length &&
          (line[pos] === ' ' || line[pos] === '\t' || line[pos] === '\f')
        ) {
          pos++;
        }
        if (line[pos] === '=' || line[pos] === ':') {
          pos++;
          while (
            pos < line.length &&
            (line[pos] === ' ' || line[pos] === '\t' || line[pos] === '\f')
          ) {
            pos++;
          }
        }
        valStart = pos;
        break;
      }
      pos++;
    }

    const entryLine = i + 1;
    const rawKey = line.slice(keyStart, keyEnd).replace(/\\(.)/g, '$1').trim();
    let combinedVal = line.slice(valStart);
    let last = line;
    const hasOddTrailingSlash = (s: string) => {
      let c = 0;
      for (let k = s.length - 1; k >= 0 && s[k] === '\\'; k--) c++;
      return c % 2 === 1;
    };

    if (hasOddTrailingSlash(last)) {
      combinedVal = combinedVal.slice(0, -1);
      while (hasOddTrailingSlash(last) && i + 1 < lines.length) {
        i++;
        last = lines[i];
        const nextTrimmed = last.replace(/^[ \t\f]+/, '');
        combinedVal += hasOddTrailingSlash(last) ? nextTrimmed.slice(0, -1) : nextTrimmed;
      }
    }

    const decoded = unescapePropertiesValueForDisplay(combinedVal);
    const trimmedVal = decoded.trim();
    if (
      hasSeparator &&
      rawKey &&
      (trimmedVal.length === 0 ||
        !/^(?:true|false|null|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|0[xX][0-9a-fA-F]+)$/i.test(
          trimmedVal
        ))
    ) {
      entries.push({
        path: rawKey,
        rawText: decoded,
        segments: parseMinecraftFormattedText(decoded),
        line: entryLine,
      });
    }
    i++;
  }

  return entries;
}

function collectPlaintextPreviewEntries(output: string): PreviewEntry[] {
  const entries: PreviewEntry[] = [];
  const lines = output.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().length === 0) continue;
    entries.push({
      path: `line ${i + 1}`,
      rawText: line,
      segments: parseMinecraftFormattedText(line),
      line: i + 1,
    });
  }

  return entries;
}

/**
 * Extracts all previewable string entries from converted configuration output in document order.
 */
export function extractPreviewEntries(
  output: string,
  format: ConfigFormat
): PreviewEntry[] {
  if (!output.trim()) return [];
  const entries: PreviewEntry[] = [];
  const lineOffsets = buildLineOffsets(output);

  try {
    if (format === 'json') {
      const tree = parseTree(output, [], { allowTrailingComma: false, disallowComments: true });
      if (tree) {
        collectJsonPreviewEntries(tree, output, lineOffsets, [], entries);
      }
    } else if (format === 'yaml') {
      const doc = parseDocument(output, {
        keepSourceTokens: false,
        strict: false,
        uniqueKeys: false,
      });
      if (doc.errors.length === 0 && doc.contents) {
        collectYamlPreviewEntries(doc.contents, lineOffsets, [], entries);
      }
    } else if (format === 'properties') {
      return collectPropertiesPreviewEntries(output);
    } else if (format === 'txt') {
      return collectPlaintextPreviewEntries(output);
    }
  } catch {
    return [];
  }

  return entries;
}

export interface ItemLoreLine {
  entry: PreviewEntry;
  segments: PreviewSegment[];
}

export interface ItemLoreGroup {
  id: string;
  label: string;
  titleEntry: PreviewEntry | null;
  titleSegments: PreviewSegment[];
  fallbackTitle: string;
  lines: ItemLoreLine[];
}

const TITLE_KEY_NAMES = ['display-name', 'display_name', 'displayname', 'name', 'title', 'server-name', 'server_name'];

function leafKeyName(path: string): string {
  const withoutIndex = path.replace(/\[\d+\]$/, '');
  const parts = withoutIndex.split('.');
  return (parts[parts.length - 1] ?? withoutIndex).toLowerCase();
}

function parentPathOfArray(path: string): string | null {
  const match = /^(.*)\[\d+\]$/.exec(path);
  return match ? match[1] : null;
}

function findBestTitleEntry(
  entries: PreviewEntry[],
  siblingPrefix: string | null
): PreviewEntry | null {
  if (siblingPrefix) {
    const parentDotIdx = siblingPrefix.lastIndexOf('.');
    const containerPrefix = parentDotIdx > 0 ? siblingPrefix.slice(0, parentDotIdx + 1) : '';
    if (containerPrefix) {
      for (const candidate of entries) {
        if (!candidate.path.startsWith(containerPrefix)) continue;
        if (TITLE_KEY_NAMES.includes(leafKeyName(candidate.path))) {
          return candidate;
        }
      }
    }
  }

  for (const preferredKey of TITLE_KEY_NAMES) {
    const hit = entries.find((e) => !/\[\d+\]$/.test(e.path) && leafKeyName(e.path) === preferredKey);
    if (hit) return hit;
  }

  return null;
}

/**
 * Organizes extracted config entries into realistic Minecraft Item Lore tooltip groups.
 */
export function extractItemLoreGroups(entries: PreviewEntry[]): ItemLoreGroup[] {
  if (entries.length === 0) return [];

  const arrayGroupMap = new Map<string, PreviewEntry[]>();
  for (const entry of entries) {
    const parent = parentPathOfArray(entry.path);
    if (!parent) continue;
    const list = arrayGroupMap.get(parent) ?? [];
    list.push(entry);
    arrayGroupMap.set(parent, list);
  }

  if (arrayGroupMap.size > 0) {
    const groups: ItemLoreGroup[] = [];
    for (const [groupPath, groupEntries] of arrayGroupMap.entries()) {
      const titleEntry = findBestTitleEntry(entries, groupPath);
      const leaf = leafKeyName(groupPath) || groupPath;
      groups.push({
        id: groupPath,
        label: groupPath,
        titleEntry,
        titleSegments: titleEntry
          ? parseMinecraftFormattedText(titleEntry.rawText, { defaultColor: '#FFFFFF' })
          : [],
        fallbackTitle: leaf,
        lines: groupEntries.map((entry) => ({
          entry,
          segments: parseMinecraftFormattedText(entry.rawText, {
            defaultColor: DEFAULT_LORE_COLOR,
            defaultItalic: true,
          }),
        })),
      });
    }
    return groups;
  }

  const titleEntry = findBestTitleEntry(entries, null);
  const bodyEntries = entries.filter((e) => e !== titleEntry);
  const loreLines = (bodyEntries.length > 0 ? bodyEntries : entries).map((entry) => ({
    entry,
    segments: parseMinecraftFormattedText(entry.rawText, {
      defaultColor: DEFAULT_LORE_COLOR,
      defaultItalic: true,
    }),
  }));

  return [
    {
      id: 'all-strings',
      label: 'All Config Strings',
      titleEntry,
      titleSegments: titleEntry
        ? parseMinecraftFormattedText(titleEntry.rawText, { defaultColor: '#FFFFFF' })
        : [],
      fallbackTitle: 'Item Preview',
      lines: loreLines,
    },
  ];
}

export interface MotdLinePreview {
  text: string;
  segments: PreviewSegment[];
  line: number;
  path: string;
}

export interface MotdPreviewData {
  serverNameEntry: PreviewEntry | null;
  serverNameSegments: PreviewSegment[];
  serverNameText: string;
  maxPlayersText: string;
  sourceLabel: string;
  lines: MotdLinePreview[];
}

/**
 * Builds a Minecraft Multiplayer server-list MOTD preview from converted config entries.
 */
export function extractMotdPreview(entries: PreviewEntry[], rawOutput: string): MotdPreviewData | null {
  if (entries.length === 0) return null;

  const serverNameEntry =
    entries.find((e) => {
      const leaf = leafKeyName(e.path);
      return leaf === 'server-name' || leaf === 'server_name' || leaf === 'servername';
    }) ??
    entries.find((e) => {
      const leaf = leafKeyName(e.path);
      return leaf === 'display-name' || leaf === 'display_name' || leaf === 'name' || leaf === 'title';
    }) ??
    null;

  const maxPlayersMatch = /(?:max[-_]players|maxPlayers)["']?\s*[:=]\s*(\d+)/i.exec(rawOutput);
  const maxPlayersText = maxPlayersMatch ? maxPlayersMatch[1] : '200';

  const arrayMotdLines = entries.filter((e) => {
    const parent = parentPathOfArray(e.path);
    return parent ? /motd/i.test(parent) : false;
  });

  let lines: MotdLinePreview[] = [];
  let sourceLabel = 'Config Preview';

  if (arrayMotdLines.length > 0) {
    sourceLabel = parentPathOfArray(arrayMotdLines[0].path) ?? 'motd';
    lines = arrayMotdLines.slice(0, 2).map((entry) => ({
      text: entry.rawText,
      segments: parseMinecraftFormattedText(entry.rawText, { defaultColor: DEFAULT_MOTD_COLOR }),
      line: entry.line,
      path: entry.path,
    }));
  } else {
    const directMotd = entries.find((e) => {
      const leaf = leafKeyName(e.path);
      return leaf === 'motd' || leaf === 'server-motd' || leaf === 'description';
    });

    if (directMotd) {
      sourceLabel = directMotd.path;
      const splitLines = directMotd.rawText.split(/\r?\n/).slice(0, 2);
      lines = splitLines.map((lineText) => ({
        text: lineText,
        segments: parseMinecraftFormattedText(lineText, { defaultColor: DEFAULT_MOTD_COLOR }),
        line: directMotd.line,
        path: directMotd.path,
      }));
    } else {
      const pool = entries.filter((e) => e !== serverNameEntry && e.rawText.trim().length > 0);
      const chosen = (pool.length > 0 ? pool : entries).slice(0, 2);
      sourceLabel = chosen.map((c) => c.path).join(' · ');
      lines = chosen.flatMap((entry) =>
        entry.rawText
          .split(/\r?\n/)
          .slice(0, 2)
          .map((lineText) => ({
            text: lineText,
            segments: parseMinecraftFormattedText(lineText, { defaultColor: DEFAULT_MOTD_COLOR }),
            line: entry.line,
            path: entry.path,
          }))
      ).slice(0, 2);
    }
  }

  return {
    serverNameEntry,
    serverNameSegments: serverNameEntry
      ? parseMinecraftFormattedText(serverNameEntry.rawText, { defaultColor: '#FFFFFF' })
      : parseMinecraftFormattedText('Minecraft Server', { defaultColor: '#FFFFFF' }),
    serverNameText: serverNameEntry?.rawText || 'Minecraft Server',
    maxPlayersText,
    sourceLabel,
    lines,
  };
}
