import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROTECTION_RULES,
  FILE_EXTENSION_OPTIONS,
  FILE_EXTENSION_SELECTOR_OPTIONS,
  convertByFormat,
  convertConfig,
  convertJson,
  convertProperties,
  convertProtectedText,
  convertYaml,
  normalizeFormat,
  type ExclusionRule,
  type FileExtension,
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

function withOnlyDisabled(key: keyof ProtectionRules): ProtectionRules {
  return { ...DEFAULT_PROTECTION_RULES, [key]: false };
}

test('Test 1 — JSON converts string values only and preserves keys, numbers, booleans, null, and indentation', () => {
  const input = `{
  "display-name": "Original Text",
  "enabled": true,
  "disabled": false,
  "max-players": 100,
  "version": null,
  "nested": {
    "greeting": "Hello World\\nWelcome!",
    "ratio": 0.75,
    "items": ["First Entry", 42, true, null]
  }
}`;

  const result = convertConfig(input, '.json', { rules: allOn, mode: 'smallCaps' });
  assert.equal(result.ok, true);
  assert.equal(result.error, null);

  const parsed = JSON.parse(result.output);
  assert.deepEqual(Object.keys(parsed), [
    'display-name',
    'enabled',
    'disabled',
    'max-players',
    'version',
    'nested',
  ]);
  assert.equal(parsed['display-name'], 'ᴏʀɪɢɪɴᴀʟ ᴛᴇxᴛ');
  assert.equal(parsed.enabled, true);
  assert.equal(parsed.disabled, false);
  assert.equal(parsed['max-players'], 100);
  assert.equal(parsed.version, null);
  assert.equal(parsed.nested.greeting, 'ʜᴇʟʟᴏ ᴡᴏʀʟᴅ\nᴡᴇʟᴄᴏᴍᴇ!');
  assert.equal(parsed.nested.ratio, 0.75);
  assert.deepEqual(parsed.nested.items, ['ꜰɪʀꜱᴛ ᴇɴᴛʀʏ', 42, true, null]);

  // Ensure formatting / indentation preserved
  assert.match(result.output, /^\{\n  "display-name": /);
  assert.equal(result.stats.stringsScanned, 3);
  assert.equal(result.stats.stringsConverted, 3);
});

test('Test 2 — YAML converts string values only while preserving keys, comments, and non-string values', () => {
  const input = `# Main server messages
server-name: "Skyblock Realm" # inline comment
enabled: true
max-players: 100
empty-value: null
multiplier: 1.5
messages:
  join: "&aWelcome <player> to the server!"
  quit: 'Goodbye {username}'
  lines:
    - "&eFirst Tip"
    - 42
    - false`;

  const result = convertConfig(input, '.yaml', { rules: allOn, mode: 'smallCaps' });
  assert.equal(result.ok, true);
  assert.equal(result.error, null);

  // Comments & keys preserved
  assert.match(result.output, /# Main server messages/);
  assert.match(result.output, /# inline comment/);
  assert.match(result.output, /^server-name:/m);
  assert.match(result.output, /^enabled: true$/m);
  assert.match(result.output, /^max-players: 100$/m);
  assert.match(result.output, /^empty-value: null$/m);
  assert.match(result.output, /^multiplier: 1\.5$/m);
  assert.match(result.output, /- 42$/m);
  assert.match(result.output, /- false$/m);

  // Values converted with placeholders intact
  assert.match(result.output, /ꜱᴋʏʙʟᴏᴄᴋ ʀᴇᴀʟᴍ/);
  assert.match(result.output, /&aᴡᴇʟᴄᴏᴍᴇ <player> ᴛᴏ ᴛʜᴇ ꜱᴇʀᴠᴇʀ!/);
  assert.match(result.output, /ɢᴏᴏᴅʙʏᴇ \{username\}/);
  assert.match(result.output, /&eꜰɪʀꜱᴛ ᴛɪᴘ/);
});

test('Test 3 — Properties preserves keys, comments, escapes, continuations, and non-string literals', () => {
  const propsInput = `# Server properties
! Alternate comment
motd=&aWelcome &l{player}\\nLine Two
max-players=100
online-mode=true
debug=null
escaped\\=key=Hello World
multi=First line \\
  Second line`;

  const propsResult = convertProperties(propsInput, { rules: allOn, mode: 'smallCaps' });
  assert.equal(propsResult.ok, true);
  assert.match(propsResult.output, /^# Server properties$/m);
  assert.match(propsResult.output, /^! Alternate comment$/m);
  assert.match(propsResult.output, /^motd=&aᴡᴇʟᴄᴏᴍᴇ &l\{player\}\\nʟɪɴᴇ ᴛᴡᴏ$/m);
  assert.match(propsResult.output, /^max-players=100$/m);
  assert.match(propsResult.output, /^online-mode=true$/m);
  assert.match(propsResult.output, /^debug=null$/m);
  assert.match(propsResult.output, /^escaped\\=key=ʜᴇʟʟᴏ ᴡᴏʀʟᴅ$/m);
  assert.match(propsResult.output, /^multi=ꜰɪʀꜱᴛ ʟɪɴᴇ \\\n  ꜱᴇᴄᴏɴᴅ ʟɪɴᴇ$/m);
  assert.equal(getMonacoLanguage('.properties'), 'ini');
});

test('Test 3b — Equivalent .yaml and .yml support with shared YAML engine and .ini rejection', () => {
  // Both .yaml and .yml normalize to 'yaml' and preserve their own extension for import/export
  assert.equal(normalizeFormat('.yaml'), 'yaml');
  assert.equal(normalizeFormat('.yml'), 'yaml');
  assert.equal(normalizeFormat('.YML'), 'yaml');
  assert.equal(detectExtensionFromFilename('messages.yaml'), '.yaml');
  assert.equal(detectExtensionFromFilename('messages.yml'), '.yml');
  assert.equal(detectExtensionFromFilename('CONFIG.YML'), '.yml');
  assert.equal(detectFormatFromFilename('messages.yaml'), 'yaml');
  assert.equal(detectFormatFromFilename('CONFIG.YAML'), 'yaml');
  assert.equal(detectFormatFromFilename('messages.yml'), 'yaml');
  assert.equal(detectFormatFromFilename('CONFIG.YML'), 'yaml');
  assert.equal(getSampleConfig('.yaml'), getSampleConfig('yaml'));
  assert.equal(getSampleConfig('.yml'), getSampleConfig('yaml'));
  assert.equal(getMonacoLanguage('.yaml'), 'yaml');
  assert.equal(getMonacoLanguage('.yml'), 'yaml');

  // Filename extension is authoritative even when MIME type is empty or text/plain
  const sample = '# Comment\ntitle: "&aHello <player> from Emerald Realms"\ncount: 5\n';
  assert.equal(
    isSupportedUploadFile(new File([sample], 'messages.yml', { type: '' })),
    true
  );
  assert.equal(
    isSupportedUploadFile(new File([sample], 'messages.yml', { type: 'text/plain' })),
    true
  );
  assert.equal(
    isSupportedUploadFile(new File([sample], 'messages.yaml', { type: 'text/plain' })),
    true
  );
  assert.equal(
    isSupportedUploadFile(new File(['key=value'], 'config.ini', { type: 'text/plain' })),
    false
  );

  // Shared conversion engine produces identical results across .yaml, .yml, and 'yaml'
  const yamlRes = convertConfig(sample, '.yaml', { rules: allOn, mode: 'smallCaps' });
  const ymlRes = convertConfig(sample, '.yml', { rules: allOn, mode: 'smallCaps' });
  const directRes = convertByFormat(sample, 'yaml', { rules: allOn, mode: 'smallCaps' });
  assert.equal(ymlRes.ok, true);
  assert.deepEqual(ymlRes, yamlRes);
  assert.deepEqual(yamlRes, directRes);

  // Exact, regex, and negated exclusions behave identically for .yml and .yaml
  const exclusions: ExclusionRule[] = [
    { id: 'ex-exact', pattern: 'Emerald', mode: 'exact', enabled: true, negate: false },
    { id: 'ex-regex', pattern: 'Realms', mode: 'regex', enabled: true, negate: false },
  ];
  const yamlExcl = convertConfig(sample, '.yaml', { rules: allOn, mode: 'smallCaps', exclusions });
  const ymlExcl = convertConfig(sample, '.yml', { rules: allOn, mode: 'smallCaps', exclusions });
  assert.deepEqual(ymlExcl, yamlExcl);
  assert.match(ymlExcl.output, /&aʜᴇʟʟᴏ <player> ꜰʀᴏᴍ Emerald Realms/);

  const negatedExclusions: ExclusionRule[] = [
    { id: 'ex-neg', pattern: 'Emerald Realms', mode: 'regex', enabled: true, negate: true },
  ];
  const yamlNeg = convertConfig(sample, '.yaml', {
    rules: allOn,
    mode: 'smallCaps',
    exclusions: negatedExclusions,
  });
  const ymlNeg = convertConfig(sample, '.yml', {
    rules: allOn,
    mode: 'smallCaps',
    exclusions: negatedExclusions,
  });
  assert.deepEqual(ymlNeg, yamlNeg);
  assert.match(ymlNeg.output, /ᴇᴍᴇʀᴀʟᴅ ʀᴇᴀʟᴍꜱ/);

  // Malformed YAML produces identical errors for both .yml and .yaml
  const badYaml = 'messages:\n  join: "unterminated string\n';
  const badYamlRes = convertConfig(badYaml, '.yaml', { rules: allOn, mode: 'smallCaps' });
  const badYmlRes = convertConfig(badYaml, '.yml', { rules: allOn, mode: 'smallCaps' });
  assert.equal(badYmlRes.ok, false);
  assert.match(badYmlRes.error?.message ?? '', /Invalid YAML/);
  assert.deepEqual(badYmlRes, badYamlRes);

  // Unified dropdown option represents both .yaml and .yml while keeping both in FILE_EXTENSION_OPTIONS
  assert.deepEqual(
    FILE_EXTENSION_SELECTOR_OPTIONS.map((opt) => opt.label),
    ['JSON (.json)', 'YAML (.yaml, .yml)', 'Properties (.properties)', 'Plain Text (.txt)']
  );
  assert.deepEqual(
    FILE_EXTENSION_OPTIONS.map((opt) => opt.value),
    ['.json', '.yaml', '.yml', '.properties', '.txt']
  );

  // Export filenames preserve original imported extension (.yaml or .yml) and default new YAML files to .yaml
  assert.equal(getDefaultFilename('.yaml', 'messages.yaml'), 'messages.converted.yaml');
  assert.equal(getDefaultFilename('.yml', 'messages.yml'), 'messages.converted.yml');
  assert.equal(getDefaultFilename('.yaml', 'messages.yml'), 'messages.converted.yml');
  assert.equal(getDefaultFilename('.yml', 'messages.yaml'), 'messages.converted.yaml');
  assert.equal(getDefaultFilename('.yaml'), 'config.converted.yaml');
  assert.equal(getDefaultFilename('.yaml', null), 'config.converted.yaml');
  assert.equal(getDefaultFilename('.yml'), 'config.converted.yml');

  // .ini remains rejected everywhere; .json, .properties, and .txt remain supported
  assert.equal(normalizeFormat('.ini'), null);
  assert.equal(detectExtensionFromFilename('config.ini'), null);
  assert.equal(detectFormatFromFilename('config.ini'), null);
  assert.equal(detectExtensionFromFilename('data.json'), '.json');
  assert.equal(detectExtensionFromFilename('server.properties'), '.properties');
  assert.equal(detectExtensionFromFilename('notes.txt'), '.txt');
  assert.equal(detectFormatFromFilename('notes.txt'), 'txt');
  const iniRes = convertConfig('key=value', '.ini' as FileExtension, {
    rules: allOn,
    mode: 'smallCaps',
  });
  assert.equal(iniRes.ok, false);
  assert.match(iniRes.error?.message ?? '', /Unsupported file extension/);
});

test('Test 4 — Minecraft color and formatting codes remain byte-for-byte identical', () => {
  assert.equal(
    convertProtectedText('&cHello &aWorld', allOn, 'smallCaps').value,
    '&cʜᴇʟʟᴏ &aᴡᴏʀʟᴅ'
  );
  assert.equal(
    convertProtectedText('§cHello §aWorld', allOn, 'smallCaps').value,
    '§cʜᴇʟʟᴏ §aᴡᴏʀʟᴅ'
  );
  assert.equal(
    convertProtectedText('&lBold &oItalic &rNormal', allOn, 'smallCaps').value,
    '&lʙᴏʟᴅ &oɪᴛᴀʟɪᴄ &rɴᴏʀᴍᴀʟ'
  );
  assert.equal(
    convertProtectedText('§x§F§F§5§5§0§0Gradient &#00AAFFText', allOn, 'smallCaps').value,
    '§x§F§F§5§5§0§0ɢʀᴀᴅɪᴇɴᴛ &#00AAFFᴛᴇxᴛ'
  );
  // Words immediately after 6-digit hex codes starting with hex letters (B, a, A, e, c, d, f)
  assert.equal(
    convertProtectedText('&#FFAA00Balance: %vault_eco_balance% coins.', allOn, 'smallCaps').value,
    '&#FFAA00ʙᴀʟᴀɴᴄᴇ: %vault_eco_balance% ᴄᴏɪɴꜱ.'
  );
  assert.equal(
    convertProtectedText('#00FF00Awesome #FFAA0080', allOn, 'smallCaps').value,
    '#00FF00ᴀᴡᴇꜱᴏᴍᴇ #FFAA0080'
  );
  // Plain uppercase transform must not alter lowercase code letters
  assert.equal(
    convertProtectedText('&cHello §aWorld &lBold', allOn, 'uppercase').value,
    '&cHELLO §aWORLD &lBOLD'
  );
  // Lone ampersand in ordinary prose is untouched and doesn't eat whitespace
  assert.equal(
    convertProtectedText('Tom & Jerry', allOn, 'smallCaps').value,
    'ᴛᴏᴍ & ᴊᴇʀʀʏ'
  );
});

test('Test 5 — All placeholder syntaxes remain byte-for-byte unchanged', () => {
  assert.equal(
    convertProtectedText('Hello <player>', allOn, 'smallCaps').value,
    'ʜᴇʟʟᴏ <player>'
  );
  assert.equal(
    convertProtectedText('Welcome {username}', allOn, 'smallCaps').value,
    'ᴡᴇʟᴄᴏᴍᴇ {username}'
  );
  assert.equal(
    convertProtectedText('Your balance is %vault_eco_balance%', allOn, 'smallCaps').value,
    'ʏᴏᴜʀ ʙᴀʟᴀɴᴄᴇ ɪꜱ %vault_eco_balance%'
  );
  assert.equal(
    convertProtectedText('[player] joined the server.', allOn, 'smallCaps').value,
    '[player] ᴊᴏɪɴᴇᴅ ᴛʜᴇ ꜱᴇʀᴠᴇʀ.'
  );
  // Adjacent placeholders
  assert.equal(
    convertProtectedText('<prefix>{player}%rank%[vip] Online', allOn, 'smallCaps').value,
    '<prefix>{player}%rank%[vip] ᴏɴʟɪɴᴇ'
  );
  // Regular percent signs with spaces are NOT treated as placeholders
  assert.equal(
    convertProtectedText('Save 50% off and 20% bonus', allOn, 'smallCaps').value,
    'ꜱᴀᴠᴇ 50% ᴏꜰꜰ ᴀɴᴅ 20% ʙᴏɴᴜꜱ'
  );
});

test('Test 6 — Hexadecimal color codes (prefixed and naked) remain untouched', () => {
  for (const hex of ['#FFFFFF', '#FF0000', '#00FF00', '#123ABC', '0xFFFFFF', 'FF00AA', '123ABC']) {
    const res = convertProtectedText(`Color ${hex} sample`, allOn, 'smallCaps');
    assert.equal(res.value, `ᴄᴏʟᴏʀ ${hex} ꜱᴀᴍᴘʟᴇ`);
    assert.equal(res.protectedCount, 1);
  }
  // Common lowercase English words made of hex letters still convert
  assert.equal(
    convertProtectedText('A decade facade', allOn, 'smallCaps').value,
    'ᴀ ᴅᴇᴄᴀᴅᴇ ꜰᴀᴄᴀᴅᴇ'
  );
});

test('Test 7 — Mixed content converts only ordinary text', () => {
  const mixed =
    '&l[Server] §aHello <player>, {username} has %vault_eco_balance% coins in #FF0000 / 0x00FF00 / 123ABC!';
  const expected =
    '&l[Server] §aʜᴇʟʟᴏ <player>, {username} ʜᴀꜱ %vault_eco_balance% ᴄᴏɪɴꜱ ɪɴ #FF0000 / 0x00FF00 / 123ABC!';
  const result = convertProtectedText(mixed, allOn, 'smallCaps');
  assert.equal(result.value, expected);
  assert.equal(result.protectedCount, 9);
});

test('Test 8 — Disabling each individual protection rule affects only that rule', () => {
  assert.equal(
    convertProtectedText('&cHello <player>', withOnlyDisabled('colorCodes'), 'smallCaps').value,
    '&ᴄʜᴇʟʟᴏ <player>'
  );
  assert.equal(
    convertProtectedText('&cHello <player>', withOnlyDisabled('angleBrackets'), 'smallCaps').value,
    '&cʜᴇʟʟᴏ <ᴘʟᴀʏᴇʀ>'
  );
  assert.equal(
    convertProtectedText('{username} <player>', withOnlyDisabled('curlyBraces'), 'smallCaps').value,
    '{ᴜꜱᴇʀɴᴀᴍᴇ} <player>'
  );
  assert.equal(
    convertProtectedText('%vault_eco_balance% [player]', withOnlyDisabled('percentPlaceholders'), 'smallCaps').value,
    '%ᴠᴀᴜʟᴛ_ᴇᴄᴏ_ʙᴀʟᴀɴᴄᴇ% [player]'
  );
  assert.equal(
    convertProtectedText('[player] %rank%', withOnlyDisabled('squareBrackets'), 'smallCaps').value,
    '[ᴘʟᴀʏᴇʀ] %rank%'
  );
  assert.equal(
    convertProtectedText('#FFFFFF 0xFFFFFF &aOk', withOnlyDisabled('hexColors'), 'smallCaps').value,
    '#ꜰꜰꜰꜰꜰꜰ 0xꜰꜰꜰꜰꜰꜰ &aᴏᴋ'
  );
  // Overlapping rule: turning off angleBrackets still protects hex inside <#FF5500>
  assert.equal(
    convertProtectedText('<#FF5500>Hello', withOnlyDisabled('angleBrackets'), 'smallCaps').value,
    '<#FF5500>ʜᴇʟʟᴏ'
  );
});

test('Test 9 — Malformed JSON, malformed YAML, incomplete placeholders, and token collision safety', () => {
  const badJson = '{ "name": "Hello", }';
  const badJsonRes = convertJson(badJson, { rules: allOn, mode: 'smallCaps' });
  assert.equal(badJsonRes.ok, false);
  assert.ok(badJsonRes.error);
  assert.match(badJsonRes.error.message, /Invalid JSON/);

  const badYaml = 'messages:\n  join: "unterminated string\n  quit: valid';
  const badYamlRes = convertYaml(badYaml, { rules: allOn, mode: 'smallCaps' });
  assert.equal(badYamlRes.ok, false);
  assert.ok(badYamlRes.error);
  assert.match(badYamlRes.error.message, /Invalid YAML/);

  const badProps = 'motd=Hello \\u12ZZ world';
  const badPropsRes = convertProperties(badProps, { rules: allOn, mode: 'smallCaps' });
  assert.equal(badPropsRes.ok, false);
  assert.ok(badPropsRes.error);
  assert.match(badPropsRes.error.message, /Invalid Properties/);

  // Incomplete placeholders must not crash or eat subsequent text
  assert.equal(
    convertProtectedText('Hello <player and welcome', allOn, 'smallCaps').value,
    'ʜᴇʟʟᴏ <ᴘʟᴀʏᴇʀ ᴀɴᴅ ᴡᴇʟᴄᴏᴍᴇ'
  );
  assert.equal(
    convertProtectedText('5 < 10 and 20 > 15', allOn, 'smallCaps').value,
    '5 < 10 ᴀɴᴅ 20 > 15'
  );
  assert.equal(
    convertProtectedText('Unclosed {brace text', allOn, 'smallCaps').value,
    'ᴜɴᴄʟᴏꜱᴇᴅ {ʙʀᴀᴄᴇ ᴛᴇxᴛ'
  );
  assert.equal(
    convertProtectedText('Unclosed [bracket text', allOn, 'smallCaps').value,
    'ᴜɴᴄʟᴏꜱᴇᴅ [ʙʀᴀᴄᴋᴇᴛ ᴛᴇxᴛ'
  );

  // Sentinel collision safety: literal sentinel-like text inside input must survive intact
  const collisionInput = '\uE000MC0_0\uE001 &aHello <player>';
  const collisionRes = convertProtectedText(collisionInput, allOn, 'smallCaps');
  assert.equal(collisionRes.value, '\uE000ᴍᴄ0_0\uE001 &aʜᴇʟʟᴏ <player>');
});

test('Test 10 — Transform modes work consistently across string values', () => {
  const input = '&ahello <player> world';
  assert.equal(
    convertProtectedText(input, allOn, 'uppercase').value,
    '&aHELLO <player> WORLD'
  );
  assert.equal(
    convertProtectedText('&aHELLO <PLAYER> WORLD', allOn, 'lowercase').value,
    '&ahello <PLAYER> world'
  );
  assert.equal(
    convertProtectedText(input, allOn, 'titleCase').value,
    '&aHello <player> World'
  );
});

test('Test 11 — Field-name exclusions work across JSON/YAML/Properties, ignore .txt, and override key-path include mode', () => {
  const fieldExclusions = [
    { id: 'fn-1', pattern: 'raw', mode: 'exact' as const, enabled: true },
    { id: 'fn-2', pattern: '^meta_', mode: 'regex' as const, enabled: true },
  ];

  // Key-path `include` mode targets `messages.**`, which includes `messages.raw` and `messages.meta_note`.
  // Field-name exclusions MUST still win and skip those entire subtrees.
  const keyPathFilter = {
    mode: 'include' as const,
    rules: [{ id: 'kp-1', pattern: 'messages.**', enabled: true }],
  };

  const json = `{
  "outside": "stay lower",
  "messages": {
    "title": "convert me",
    "raw": { "nested": "keep raw" },
    "meta_note": "keep meta"
  }
}`;
  const jsonRes = convertConfig(
    json,
    '.json',
    { rules: allOn, mode: 'uppercase', keyPathFilter },
    fieldExclusions
  );
  assert.equal(jsonRes.ok, true);
  const parsedJson = JSON.parse(jsonRes.output);
  assert.equal(parsedJson.outside, 'stay lower');
  assert.equal(parsedJson.messages.title, 'CONVERT ME');
  assert.deepEqual(parsedJson.messages.raw, { nested: 'keep raw' });
  assert.equal(parsedJson.messages.meta_note, 'keep meta');

  const yaml = `outside: "stay lower"
messages:
  title: "convert me"
  raw:
    nested: "keep raw"
  meta_note: "keep meta"
`;
  const yamlRes = convertConfig(
    yaml,
    '.yml',
    { rules: allOn, mode: 'uppercase', keyPathFilter },
    fieldExclusions
  );
  assert.equal(yamlRes.ok, true);
  assert.match(yamlRes.output, /outside: "stay lower"/);
  assert.match(yamlRes.output, /title: "CONVERT ME"/);
  assert.match(yamlRes.output, /nested: "keep raw"/);
  assert.match(yamlRes.output, /meta_note: "keep meta"/);

  const props = `raw=keep single\nmeta_note=first \\\n  second\ntitle=convert me\n`;
  const propsRes = convertConfig(
    props,
    '.properties',
    { rules: allOn, mode: 'uppercase' },
    fieldExclusions
  );
  assert.equal(propsRes.ok, true);
  assert.equal(
    propsRes.output,
    `raw=keep single\nmeta_note=first \\\n  second\ntitle=CONVERT ME\n`
  );

  const txt = `raw=should convert`;
  const txtRes = convertConfig(
    txt,
    '.txt',
    { rules: allOn, mode: 'uppercase' },
    fieldExclusions
  );
  assert.equal(txtRes.ok, true);
  assert.equal(txtRes.output, `RAW=SHOULD CONVERT`);
});
