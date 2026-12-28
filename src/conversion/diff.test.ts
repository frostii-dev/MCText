import assert from 'node:assert/strict';
import test from 'node:test';
import { computeConfigDiff } from './diff';

test('computeConfigDiff returns empty diff for identical or empty configs', () => {
  assert.deepEqual(computeConfigDiff('', ''), { changedLines: [], inlineSpans: [] });
  assert.deepEqual(computeConfigDiff('a: "1"', ''), { changedLines: [], inlineSpans: [] });
  assert.deepEqual(computeConfigDiff('a: "hello"', 'a: "hello"'), {
    changedLines: [],
    inlineSpans: [],
  });
});

test('computeConfigDiff isolates converted text spans while leaving keys, color codes, placeholders, and exclusions untouched', () => {
  const original = [
    'server-name: "Emerald Realms"',
    'messages:',
    '  join: "§aWelcome <player> to &lEmerald Realms&r!"',
    '  kept: "%vault_rank%"',
  ].join('\n');

  const converted = [
    'server-name: "ᴇᴍᴇʀᴀʟᴅ ʀᴇᴀʟᴍꜱ"',
    'messages:',
    '  join: "§aᴡᴇʟᴄᴏᴍᴇ <player> ᴛᴏ &lᴇᴍᴇʀᴀʟᴅ ʀᴇᴀʟᴍꜱ&r!"',
    '  kept: "%vault_rank%"',
  ].join('\n');

  const diff = computeConfigDiff(original, converted);
  assert.deepEqual(diff.changedLines, [1, 3]);

  const line1Texts = diff.inlineSpans
    .filter((s) => s.line === 1)
    .map((s) => converted.split('\n')[0].slice(s.startColumn - 1, s.endColumn - 1));
  assert.deepEqual(line1Texts, ['ᴇᴍᴇʀᴀʟᴅ ʀᴇᴀʟᴍꜱ']);

  const line3Texts = diff.inlineSpans
    .filter((s) => s.line === 3)
    .map((s) => converted.split('\n')[2].slice(s.startColumn - 1, s.endColumn - 1));
  assert.deepEqual(line3Texts, ['ᴡᴇʟᴄᴏᴍᴇ', 'ᴛᴏ', 'ᴇᴍᴇʀᴀʟᴅ ʀᴇᴀʟᴍꜱ']);
});

test('computeConfigDiff respects excluded substrings and surrogate-pair UTF-16 columns', () => {
  const original = 'motd: "🔥 Welcome Emerald World"';
  const converted = 'motd: "🔥 ᴡᴇʟᴄᴏᴍᴇ Emerald ᴡᴏʀʟᴅ"';
  const diff = computeConfigDiff(original, converted);
  assert.deepEqual(diff.changedLines, [1]);

  const highlighted = diff.inlineSpans.map((s) =>
    converted.slice(s.startColumn - 1, s.endColumn - 1)
  );
  assert.deepEqual(highlighted, ['ᴡᴇʟᴄᴏᴍᴇ', 'ᴡᴏʀʟᴅ']);
});

test('computeConfigDiff handles unequal line counts gracefully', () => {
  const original = 'a=Hello\nb=World';
  const converted = 'a=ʜᴇʟʟᴏ\nb=ᴡᴏʀʟᴅ\nc=ᴇxᴛʀᴀ';
  const diff = computeConfigDiff(original, converted);
  assert.deepEqual(diff.changedLines, [1, 2, 3]);
  assert.equal(diff.inlineSpans.some((s) => s.line === 3), true);
});
