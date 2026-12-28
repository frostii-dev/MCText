import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROTECTION_RULES,
  convertByFormat,
  convertConfig,
  convertPlaintext,
  normalizeFormat,
  validateExclusionPattern,
  type ExclusionRule,
  type ProtectionRules,
} from './engine';
import {
  detectExtensionFromFilename,
  detectFormatFromFilename,
  getDefaultFilename,
  getMonacoLanguage,
  isSupportedUploadFile,
} from '../lib/fileHandling';
import { getSampleConfig } from '../lib/samples';

const allOn: ProtectionRules = { ...DEFAULT_PROTECTION_RULES };

test('Plaintext — multi-line conversion preserves line breaks, indentation, and whitespace', () => {
  const input = [
    'Header Line',
    '  Indented with two spaces',
    '\tTabbed line\r',
    '',
    'Footer   with   spacing  ',
  ].join('\n');

  const res = convertConfig(input, '.txt', { rules: allOn, mode: 'smallCaps' });
  assert.equal(res.ok, true);
  assert.equal(res.error, null);
  assert.equal(
    res.output,
    [
      'ʜᴇᴀᴅᴇʀ ʟɪɴᴇ',
      '  ɪɴᴅᴇɴᴛᴇᴅ ᴡɪᴛʜ ᴛᴡᴏ ꜱᴘᴀᴄᴇꜱ',
      '\tᴛᴀʙʙᴇᴅ ʟɪɴᴇ\r',
      '',
      'ꜰᴏᴏᴛᴇʀ   ᴡɪᴛʜ   ꜱᴘᴀᴄɪɴɢ  ',
    ].join('\n')
  );
  assert.equal(res.stats.stringsScanned, 1);
  assert.equal(res.stats.stringsConverted, 1);

  const upper = convertByFormat('Hello World\nSecond Line', 'txt', {
    rules: allOn,
    mode: 'uppercase',
  });
  assert.equal(upper.output, 'HELLO WORLD\nSECOND LINE');
});

test('Plaintext — built-in protected syntax and individual rule toggles work identically to structured configs', () => {
  const input =
    '&aWelcome <player> to §lEmerald§r!\nBalance: &#FFAA00%vault_eco_balance% for {username} [VIP] #FF0000 0x00FF00';

  const res = convertPlaintext(input, { rules: allOn, mode: 'smallCaps' });
  assert.equal(res.ok, true);
  assert.equal(
    res.output,
    '&aᴡᴇʟᴄᴏᴍᴇ <player> ᴛᴏ §lᴇᴍᴇʀᴀʟᴅ§r!\nʙᴀʟᴀɴᴄᴇ: &#FFAA00%vault_eco_balance% ꜰᴏʀ {username} [VIP] #FF0000 0x00FF00'
  );
  assert.equal(res.stats.protectedTokens, 10);

  // Respects individual protection rule disable
  const noAngle = convertPlaintext('Hi <player> and {user}', {
    rules: { ...allOn, angleBrackets: false },
    mode: 'smallCaps',
  });
  assert.equal(noAngle.output, 'ʜɪ <ᴘʟᴀʏᴇʀ> ᴀɴᴅ {user}');
});

test('Plaintext — literal, regex, overlapping, disabled, and invalid exclusions behave safely', () => {
  const exclusions: ExclusionRule[] = [
    { id: 'ex-1', pattern: 'Emerald Realms', mode: 'exact', enabled: true },
    { id: 'ex-2', pattern: 'https?://\\S+', mode: 'regex', enabled: true },
    { id: 'ex-3', pattern: 'v\\d+\\.\\d+', mode: 'regex', enabled: true },
    { id: 'ex-disabled', pattern: 'announcements', mode: 'exact', enabled: false },
    { id: 'ex-invalid', pattern: '[unclosed', mode: 'regex', enabled: true },
    { id: 'ex-unsafe', pattern: '(a+)+', mode: 'regex', enabled: true },
  ];

  // Validation still flags invalid and unsafe regexes accurately
  assert.ok(validateExclusionPattern('[unclosed', 'regex'));
  assert.ok(validateExclusionPattern('(a+)+', 'regex'));

  const input = [
    'Welcome to Emerald Realms announcements [unclosed!',
    'Visit https://play.example.com and https://wiki.example.org for v1.2 & v2.0 notes.',
    'Overlapping Emerald Realms v1.2 server info.',
  ].join('\n');

  // Add an overlapping regex rule covering "Realms v1.2" to verify span merging
  const withOverlap: ExclusionRule[] = [
    ...exclusions,
    { id: 'ex-overlap', pattern: 'Realms v1\\.2', mode: 'regex', enabled: true },
  ];

  const res = convertPlaintext(input, {
    rules: allOn,
    mode: 'smallCaps',
    exclusions: withOverlap,
  });

  assert.equal(res.ok, true);
  assert.equal(
    res.output,
    [
      'ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ Emerald Realms ᴀɴɴᴏᴜɴᴄᴇᴍᴇɴᴛꜱ [ᴜɴᴄʟᴏꜱᴇᴅ!',
      'ᴠɪꜱɪᴛ https://play.example.com ᴀɴᴅ https://wiki.example.org ꜰᴏʀ v1.2 & v2.0 ɴᴏᴛᴇꜱ.',
      'ᴏᴠᴇʀʟᴀᴘᴘɪɴɢ Emerald Realms v1.2 ꜱᴇʀᴠᴇʀ ɪɴꜰᴏ.',
    ].join('\n')
  );
});

test('Plaintext — empty and whitespace-only inputs are handled safely', () => {
  const emptyRes = convertPlaintext('', { rules: allOn, mode: 'smallCaps' });
  assert.equal(emptyRes.ok, true);
  assert.equal(emptyRes.output, '');
  assert.equal(emptyRes.error, null);
  assert.equal(emptyRes.stats.stringsScanned, 0);
  assert.equal(emptyRes.stats.stringsConverted, 0);

  const blankRes = convertPlaintext('   \n\t  ', { rules: allOn, mode: 'smallCaps' });
  assert.equal(blankRes.ok, true);
  assert.equal(blankRes.output, '   \n\t  ');
  assert.equal(blankRes.stats.stringsScanned, 1);
  assert.equal(blankRes.stats.stringsConverted, 0);
});

test('Plaintext — .txt file import, export, Monaco language, and sample configuration', () => {
  assert.equal(normalizeFormat('.txt'), 'txt');
  assert.equal(detectExtensionFromFilename('motd.txt'), '.txt');
  assert.equal(detectExtensionFromFilename('ANNOUNCEMENTS.TXT'), '.txt');
  assert.equal(detectFormatFromFilename('rules.txt'), 'txt');
  assert.equal(getMonacoLanguage('.txt'), 'plaintext');
  assert.equal(getMonacoLanguage('txt'), 'plaintext');
  assert.equal(getDefaultFilename('.txt'), 'text.converted.txt');
  assert.equal(getDefaultFilename('.txt', 'announcements.txt'), 'announcements.converted.txt');
  assert.equal(isSupportedUploadFile({ name: 'lore.txt' } as File), true);
  assert.ok(getSampleConfig('.txt').includes('<player>'));
});
