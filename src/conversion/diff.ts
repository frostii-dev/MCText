export interface InlineDiffSpan {
  line: number;
  startColumn: number;
  endColumn: number;
}

export interface DiffComputation {
  changedLines: number[];
  inlineSpans: InlineDiffSpan[];
}

interface CodePointToken {
  value: string;
  unitStart: number;
  unitEnd: number;
}

function tokenizeCodePoints(line: string): CodePointToken[] {
  const tokens: CodePointToken[] = [];
  let offset = 0;
  for (const cp of line) {
    const len = cp.length;
    tokens.push({
      value: cp,
      unitStart: offset,
      unitEnd: offset + len,
    });
    offset += len;
  }
  return tokens;
}

/**
 * Computes exact UTF-16 Monaco column spans on `convertedLine` where characters differ
 * from `originalLine`, preserving unchanged tokens like color codes, placeholders, and exclusions.
 */
function computeLineInlineSpans(
  lineNumber: number,
  originalLine: string,
  convertedLine: string
): InlineDiffSpan[] {
  if (originalLine === convertedLine || convertedLine.length === 0) {
    return [];
  }

  const origTokens = tokenizeCodePoints(originalLine);
  const convTokens = tokenizeCodePoints(convertedLine);

  let prefix = 0;
  const minLen = Math.min(origTokens.length, convTokens.length);
  while (prefix < minLen && origTokens[prefix].value === convTokens[prefix].value) {
    prefix++;
  }

  let origEnd = origTokens.length;
  let convEnd = convTokens.length;
  while (
    origEnd > prefix &&
    convEnd > prefix &&
    origTokens[origEnd - 1].value === convTokens[convEnd - 1].value
  ) {
    origEnd--;
    convEnd--;
  }

  const m = origEnd - prefix;
  const n = convEnd - prefix;

  if (n <= 0) {
    return [];
  }

  // Fallback for unusually huge single lines to keep UI instantaneous
  if (m === 0 || m * n > 160_000) {
    return [
      {
        line: lineNumber,
        startColumn: convTokens[prefix].unitStart + 1,
        endColumn: convTokens[convEnd - 1].unitEnd + 1,
      },
    ];
  }

  // Compute LCS table bottom-up on trimmed middle window
  const cols = n + 1;
  const dp = new Uint32Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i--) {
    const origVal = origTokens[prefix + i].value;
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    for (let j = n - 1; j >= 0; j--) {
      if (origVal === convTokens[prefix + j].value) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  // Trace matched indices in `convTokens`
  const isMatchedConv = new Uint8Array(n);
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (origTokens[prefix + i].value === convTokens[prefix + j].value) {
      isMatchedConv[j] = 1;
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      i++;
    } else {
      j++;
    }
  }

  const rawSpans: InlineDiffSpan[] = [];
  let idx = 0;
  while (idx < n) {
    if (isMatchedConv[idx] === 1) {
      idx++;
      continue;
    }
    const startIdx = idx;
    while (idx < n && isMatchedConv[idx] === 0) {
      idx++;
    }
    rawSpans.push({
      line: lineNumber,
      startColumn: convTokens[prefix + startIdx].unitStart + 1,
      endColumn: convTokens[prefix + idx - 1].unitEnd + 1,
    });
  }

  if (rawSpans.length <= 1) {
    return rawSpans;
  }

  // Coalesce spans separated only by a single space (' ') so converted phrases read cleanly
  // without bridging across placeholders, formatting codes, or excluded words.
  const merged: InlineDiffSpan[] = [rawSpans[0]];
  for (let k = 1; k < rawSpans.length; k++) {
    const prev = merged[merged.length - 1];
    const curr = rawSpans[k];
    const gap = convertedLine.slice(prev.endColumn - 1, curr.startColumn - 1);
    if (gap === ' ') {
      prev.endColumn = curr.endColumn;
    } else {
      merged.push(curr);
    }
  }

  return merged;
}

/**
 * Aligns lines when original and converted files differ in line count (e.g., JSON reformats
 * or multiline string edits) and computes changed line numbers + inline character ranges.
 */
export function computeConfigDiff(original: string, converted: string): DiffComputation {
  if (!original || !converted || original === converted) {
    return { changedLines: [], inlineSpans: [] };
  }

  const origLines = original.split(/\r?\n/);
  const convLines = converted.split(/\r?\n/);
  const changedLines: number[] = [];
  const inlineSpans: InlineDiffSpan[] = [];

  if (origLines.length === convLines.length) {
    for (let i = 0; i < convLines.length; i++) {
      if (origLines[i] === convLines[i]) continue;
      const lineNo = i + 1;
      changedLines.push(lineNo);
      const spans = computeLineInlineSpans(lineNo, origLines[i], convLines[i]);
      for (const span of spans) {
        inlineSpans.push(span);
      }
    }
    return { changedLines, inlineSpans };
  }

  // Fallback for unequal line counts: pair prefix & suffix matching lines, then compare remaining middle
  let prefix = 0;
  const minLines = Math.min(origLines.length, convLines.length);
  while (prefix < minLines && origLines[prefix] === convLines[prefix]) {
    prefix++;
  }

  let origSuffix = origLines.length;
  let convSuffix = convLines.length;
  while (
    origSuffix > prefix &&
    convSuffix > prefix &&
    origLines[origSuffix - 1] === convLines[convSuffix - 1]
  ) {
    origSuffix--;
    convSuffix--;
  }

  const origMidCount = origSuffix - prefix;
  const convMidCount = convSuffix - prefix;
  const pairedCount = Math.min(origMidCount, convMidCount);

  for (let offset = 0; offset < convMidCount; offset++) {
    const lineNo = prefix + offset + 1;
    const convLine = convLines[prefix + offset];
    if (offset < pairedCount) {
      const origLine = origLines[prefix + offset];
      if (origLine === convLine) continue;
      changedLines.push(lineNo);
      const spans = computeLineInlineSpans(lineNo, origLine, convLine);
      for (const span of spans) {
        inlineSpans.push(span);
      }
    } else if (convLine.length > 0) {
      changedLines.push(lineNo);
      inlineSpans.push({
        line: lineNo,
        startColumn: 1,
        endColumn: convLine.length + 1,
      });
    }
  }

  return { changedLines, inlineSpans };
}
