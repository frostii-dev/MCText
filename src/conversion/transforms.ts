import type { TransformMode } from './types';

const SMALL_CAPS_MAP: Record<string, string> = {
  a: 'ᴀ',
  b: 'ʙ',
  c: 'ᴄ',
  d: 'ᴅ',
  e: 'ᴇ',
  f: 'ꜰ',
  g: 'ɢ',
  h: 'ʜ',
  i: 'ɪ',
  j: 'ᴊ',
  k: 'ᴋ',
  l: 'ʟ',
  m: 'ᴍ',
  n: 'ɴ',
  o: 'ᴏ',
  p: 'ᴘ',
  q: 'ǫ',
  r: 'ʀ',
  s: 'ꜱ',
  t: 'ᴛ',
  u: 'ᴜ',
  v: 'ᴠ',
  w: 'ᴡ',
  x: 'x',
  y: 'ʏ',
  z: 'ᴢ',
};

export function toSmallCaps(input: string): string {
  let result = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const mapped = SMALL_CAPS_MAP[ch.toLowerCase()];
    result += mapped !== undefined ? mapped : ch;
  }
  return result;
}

export function toTitleCase(input: string): string {
  return input.replace(/[A-Za-z]+/g, (word) => {
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}

export function applyTextTransform(input: string, mode: TransformMode): string {
  switch (mode) {
    case 'smallCaps':
      return toSmallCaps(input);
    case 'uppercase':
      return input.toUpperCase();
    case 'lowercase':
      return input.toLowerCase();
    case 'titleCase':
      return toTitleCase(input);
    default:
      return input;
  }
}
