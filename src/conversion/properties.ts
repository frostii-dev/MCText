import {
  compileFieldNameMatchers,
  doesKeyMatchFieldNameExclusion,
} from './fieldNameExclusions';
import { shouldConvertKeyPath } from './keyPaths';
import { convertProtectedText } from './protection';
import {
  EMPTY_STATS,
  type ConversionOptions,
  type ConversionResult,
  type FieldNameExclusion,
} from './types';

const NON_STRING_LITERAL_REGEX =
  /^(?:true|false|null|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|0[xX][0-9a-fA-F]+)$/i;

function isNonStringLiteral(trimmedValue: string): boolean {
  return NON_STRING_LITERAL_REGEX.test(trimmedValue);
}

/**
 * Counts consecutive trailing backslashes at the end of a line segment.
 */
function hasOddTrailingBackslash(line: string): boolean {
  let count = 0;
  for (let i = line.length - 1; i >= 0; i--) {
    if (line[i] === '\\') {
      count++;
    } else {
      break;
    }
  }
  return count % 2 === 1;
}

/**
 * Splits a single line into content and its original newline suffix (\r\n, \n, or '').
 */
function splitLinesWithEndings(input: string): Array<{ text: string; ending: string }> {
  const result: Array<{ text: string; ending: string }> = [];
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    if (input[i] === '\r' && input[i + 1] === '\n') {
      result.push({ text: input.slice(start, i), ending: '\r\n' });
      i++;
      start = i + 1;
    } else if (input[i] === '\n') {
      result.push({ text: input.slice(start, i), ending: '\n' });
      start = i + 1;
    }
  }

  if (start < input.length) {
    result.push({ text: input.slice(start), ending: '' });
  } else if (input.length === 0) {
    result.push({ text: '', ending: '' });
  }

  return result;
}

/**
 * Detects malformed \uXXXX Unicode escape sequences per the Java Properties specification.
 */
function findMalformedUnicodeEscape(
  text: string,
  lineNumber: number,
  columnOffset: number
): { message: string; line: number; column: number } | null {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\\') continue;
    const next = text[i + 1];
    if (next === 'u') {
      const hex = text.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        const col = columnOffset + i + 1;
        return {
          message: `Invalid Properties: Malformed \\uXXXX escape sequence at line ${lineNumber}, column ${col}.`,
          line: lineNumber,
          column: col,
        };
      }
      i += 5;
    } else if (next !== undefined) {
      i += 1;
    }
  }
  return null;
}

/**
 * Converts a .properties value while keeping escape sequences (like \n, \t, \r, \uXXXX, \\)
 * untouched so Java properties escaping is never corrupted.
 */
function convertPropertiesValueText(
  rawValue: string,
  options: ConversionOptions
): { value: string; protectedCount: number } {
  // Split around escape sequences so they stay byte-for-byte identical.
  const escapeRegex = /(\\u[0-9a-fA-F]{4}|\\.)/g;
  const parts = rawValue.split(escapeRegex);

  let output = '';
  let protectedCount = 0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) {
      output += part;
    } else if (part.length > 0) {
      const converted = convertProtectedText(
        part,
        options.rules,
        options.mode,
        options.exclusions
      );
      output += converted.value;
      protectedCount += converted.protectedCount;
    }
  }

  return { value: output, protectedCount };
}

/**
 * Finds the delimiter boundary in a Java .properties logical line.
 * Returns { keyEnd, valueStart } or null if no separator is present.
 */
function findPropertiesSeparator(line: string): { keyEnd: number; valueStart: number } | null {
  let i = 0;
  while (i < line.length && (line[i] === ' ' || line[i] === '\t' || line[i] === '\f')) {
    i++;
  }

  const keyStart = i;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '\\') {
      // Skip escaped character so \= or \: inside a key isn't treated as a separator.
      i += 2;
      continue;
    }
    if (ch === '=' || ch === ':') {
      let valueStart = i + 1;
      while (
        valueStart < line.length &&
        (line[valueStart] === ' ' || line[valueStart] === '\t' || line[valueStart] === '\f')
      ) {
        valueStart++;
      }
      return { keyEnd: i, valueStart };
    }
    if (ch === ' ' || ch === '\t' || ch === '\f') {
      const keyEnd = i;
      while (
        i < line.length &&
        (line[i] === ' ' || line[i] === '\t' || line[i] === '\f')
      ) {
        i++;
      }
      if (line[i] === '=' || line[i] === ':') {
        i++;
        while (
          i < line.length &&
          (line[i] === ' ' || line[i] === '\t' || line[i] === '\f')
        ) {
          i++;
        }
      }
      return { keyEnd, valueStart: i };
    }
    i++;
  }

  if (i > keyStart) {
    return { keyEnd: i, valueStart: i };
  }
  return null;
}

function unescapePropertiesKey(rawKey: string): string {
  return rawKey.replace(/\\(.)/g, '$1').trim();
}

function getPropertiesPathSegments(rawKey: string): string[] {
  const clean = unescapePropertiesKey(rawKey);
  if (!clean) return [];
  if (clean.includes('.')) {
    const parts = clean.split('.').filter((part) => part.length > 0);
    return parts.length > 0 ? parts : [clean];
  }
  return [clean];
}

export function convertProperties(
  input: string,
  options: ConversionOptions,
  fieldNameExclusions?: readonly FieldNameExclusion[]
): ConversionResult {
  if (input.length === 0) {
    return {
      ok: true,
      output: '',
      error: null,
      stats: { ...EMPTY_STATS },
    };
  }

  const fieldNameMatchers = compileFieldNameMatchers(fieldNameExclusions);
  const lines = splitLinesWithEndings(input);
  let output = '';
  let stringsScanned = 0;
  let stringsConverted = 0;
  let protectedTokens = 0;
  let stringsSkippedByPath = 0;

  let i = 0;
  while (i < lines.length) {
    const current = lines[i];
    const lineNumber = i + 1;
    const trimmed = current.text.trimStart();

    // Blank line or comment line (# or !)
    if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      output += current.text + current.ending;
      i++;
      continue;
    }

    // Validate Unicode escapes in the line per Java Properties spec
    const escapeError = findMalformedUnicodeEscape(current.text, lineNumber, 0);
    if (escapeError) {
      return {
        ok: false,
        output: '',
        error: escapeError,
        stats: { ...EMPTY_STATS },
      };
    }

    const sep = findPropertiesSeparator(current.text);
    if (!sep) {
      output += current.text + current.ending;
      i++;
      continue;
    }

    const prefix = current.text.slice(0, sep.valueStart);
    const firstRawValue = current.text.slice(sep.valueStart);
    const pathSegments = getPropertiesPathSegments(current.text.slice(0, sep.keyEnd));

    // Check continuation lines if first line ends with an odd number of backslashes.
    const rawValueLines: Array<{
      lineNumber: number;
      text: string;
      ending: string;
      leadingWs: string;
      body: string;
    }> = [
      {
        lineNumber,
        text: firstRawValue,
        ending: current.ending,
        leadingWs: '',
        body: firstRawValue,
      },
    ];

    let lastLine = current.text;
    while (hasOddTrailingBackslash(lastLine) && i + 1 < lines.length) {
      i++;
      const nextLine = lines[i];
      const nextEscapeError = findMalformedUnicodeEscape(nextLine.text, i + 1, 0);
      if (nextEscapeError) {
        return {
          ok: false,
          output: '',
          error: nextEscapeError,
          stats: { ...EMPTY_STATS },
        };
      }
      const match = /^([ \t\f]*)(.*)$/.exec(nextLine.text);
      const leadingWs = match ? match[1] : '';
      const body = match ? match[2] : nextLine.text;
      rawValueLines.push({
        lineNumber: i + 1,
        text: nextLine.text,
        ending: nextLine.ending,
        leadingWs,
        body,
      });
      lastLine = nextLine.text;
    }

    // Precedence: field-name exclusions are an absolute exclusion layer and emit the
    // entire logical property (including continuation lines) verbatim, regardless of
    // key-path `include` vs `exclude` mode.
    const fieldKey = unescapePropertiesKey(current.text.slice(0, sep.keyEnd));
    if (fieldKey.length > 0 && doesKeyMatchFieldNameExclusion(fieldKey, fieldNameMatchers)) {
      output += prefix;
      for (let k = 0; k < rawValueLines.length; k++) {
        output += rawValueLines[k].text + rawValueLines[k].ending;
      }
      i++;
      continue;
    }

    // For single-line properties, skip pure booleans, numbers, or null.
    if (rawValueLines.length === 1) {
      const trimmedVal = firstRawValue.trim();
      if (trimmedVal.length === 0 || isNonStringLiteral(trimmedVal)) {
        output += current.text + current.ending;
        i++;
        continue;
      }

      stringsScanned++;
      if (!shouldConvertKeyPath(pathSegments, options.keyPathFilter)) {
        stringsSkippedByPath++;
        output += current.text + current.ending;
        i++;
        continue;
      }

      const converted = convertPropertiesValueText(firstRawValue, options);
      protectedTokens += converted.protectedCount;
      if (converted.value !== firstRawValue) {
        stringsConverted++;
      }
      output += prefix + converted.value + current.ending;
      i++;
      continue;
    }

    // Multi-line continued property value: convert each segment preserving line breaks & leading indent.
    stringsScanned++;
    if (!shouldConvertKeyPath(pathSegments, options.keyPathFilter)) {
      stringsSkippedByPath++;
      output += prefix;
      for (let k = 0; k < rawValueLines.length; k++) {
        const seg = rawValueLines[k];
        output += seg.text + seg.ending;
      }
      i++;
      continue;
    }

    let anyChanged = false;
    output += prefix;
    for (let k = 0; k < rawValueLines.length; k++) {
      const seg = rawValueLines[k];
      const hasContinuation = k < rawValueLines.length - 1 && hasOddTrailingBackslash(seg.body);
      const contentToConvert = hasContinuation ? seg.body.slice(0, -1) : seg.body;
      const trailSlash = hasContinuation ? '\\' : '';

      const converted = convertPropertiesValueText(contentToConvert, options);
      protectedTokens += converted.protectedCount;
      if (converted.value !== contentToConvert) {
        anyChanged = true;
      }
      output += seg.leadingWs + converted.value + trailSlash + seg.ending;
    }
    if (anyChanged) {
      stringsConverted++;
    }

    i++;
  }

  const stats =
    stringsSkippedByPath > 0
      ? { stringsScanned, stringsConverted, protectedTokens, stringsSkippedByPath }
      : { stringsScanned, stringsConverted, protectedTokens };

  return {
    ok: true,
    output,
    error: null,
    stats,
  };
}
