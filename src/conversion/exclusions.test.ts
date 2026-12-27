import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROTECTION_RULES,
  convertConfig,
  convertJson,
  convertProperties,
  convertProtectedText,
  convertYaml,
  validateExclusionPattern,
  type ExclusionRule,
  type ProtectionRules,
} from './engine';

const allOn: ProtectionRules = { ...DEFAULT_PROTECTION_RULES };

function rule(
  id: string,
  pattern: string,
  mode: 'exact' | 'regex' = 'exact',
  enabled = true
): ExclusionRule {
  return { id, pattern, mode, enabled };
}

test('Exact exclusions: exact match, multiple occurrences, case sensitivity, and multiple entries', () => {
  // Single exact match embedded in sentence
  assert.equal(
    convertProtectedText(
      'Welcome to Minecraft Server!',
      allOn,
      'smallCaps',
      [rule('1', 'Minecraft Server', 'exact')]
    ).value,
    'ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ Minecraft Server!'
  );

  // Multiple occurrences
  assert.equal(
    convertProtectedText(
      'Join EmeraldMC today! EmeraldMC is awesome.',
      allOn,
      'smallCaps',
      [rule('1', 'EmeraldMC', 'exact')]
    ).value,
    'ᴊᴏɪɴ EmeraldMC ᴛᴏᴅᴀʏ! EmeraldMC ɪꜱ ᴀᴡᴇꜱᴏᴍᴇ.'
  );

  // Case-sensitive exact match
  assert.equal(
    convertProtectedText(
      'Minecraft Server vs minecraft server',
      allOn,
      'uppercase',
      [rule('1', 'Minecraft Server', 'exact')]
    ).value,
    'Minecraft Server VS MINECRAFT SERVER'
  );

  // Multiple exact exclusion entries in the same string
  assert.equal(
    convertProtectedText(
      'Welcome to SkyBlock Hub powered by PaperMC.',
      allOn,
      'smallCaps',
      [rule('1', 'SkyBlock Hub', 'exact'), rule('2', 'PaperMC', 'exact')]
    ).value,
    'ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ SkyBlock Hub ᴘᴏᴡᴇʀᴇᴅ ʙʏ PaperMC.'
  );
});

test('Regex exclusions: valid expressions, global matches, multiple entries, overlapping matches, and Unicode', () => {
  // URL protection
  assert.equal(
    convertProtectedText(
      'Visit https://play.emerald.net/vote and http://wiki.local for help.',
      allOn,
      'smallCaps',
      [rule('u', 'https?://\\S+', 'regex')]
    ).value,
    'ᴠɪꜱɪᴛ https://play.emerald.net/vote ᴀɴᴅ http://wiki.local ꜰᴏʀ ʜᴇʟᴘ.'
  );

  // 3+ digit numbers & uppercase identifiers together
  assert.equal(
    convertProtectedText(
      'Server SERVER_ALPHA has 1200 players and 42 worlds (ADMIN_TAG).',
      allOn,
      'lowercase',
      [
        rule('n', '\\b\\d{3,}\\b', 'regex'),
        rule('id', '[A-Z0-9_]{2,}', 'regex'),
      ]
    ).value,
    'server SERVER_ALPHA has 1200 players and 42 worlds (ADMIN_TAG).'
  );

  // Overlapping exclusions must merge cleanly without corruption
  assert.equal(
    convertProtectedText(
      'Welcome to Minecraft Server Network!',
      allOn,
      'uppercase',
      [
        rule('a', 'Minecraft Server', 'exact'),
        rule('b', 'Server Network', 'exact'),
      ]
    ).value,
    'WELCOME TO Minecraft Server Network!'
  );

  // Overlapping regex matches
  assert.equal(
    convertProtectedText(
      'Token ABC123XYZ end',
      allOn,
      'lowercase',
      [
        rule('a', 'ABC123', 'regex'),
        rule('b', '123XYZ', 'regex'),
      ]
    ).value,
    'token ABC123XYZ end'
  );

  // Unicode text with regex exclusions
  assert.equal(
    convertProtectedText(
      'Hello Café Royale & 日本語_KEY welcome!',
      allOn,
      'uppercase',
      [
        rule('u1', 'Café Royale', 'regex'),
        rule('u2', '日本語_KEY', 'regex'),
      ]
    ).value,
    'HELLO Café Royale & 日本語_KEY WELCOME!'
  );
});

test('Invalid and unsafe regexes report errors, never crash, and never fall back to exact matching', () => {
  const invalid = validateExclusionPattern('[unclosed', 'regex');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error && invalid.error.length > 0);

  const emptyRegex = validateExclusionPattern('', 'regex');
  assert.equal(emptyRegex.valid, false);

  const unsafeNested = validateExclusionPattern('(a+)+', 'regex');
  assert.equal(unsafeNested.valid, false);
  assert.match(unsafeNested.error ?? '', /nested quantifiers/i);

  // Invalid regex pattern must NOT be interpreted as an exact string match!
  const res = convertProtectedText(
    'Literal [unclosed should still convert cleanly',
    allOn,
    'uppercase',
    [rule('bad', '[unclosed', 'regex')]
  );
  assert.equal(res.value, 'LITERAL [UNCLOSED SHOULD STILL CONVERT CLEANLY');

  // ReDoS pattern must not crash or hang
  const redosRes = convertProtectedText(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaa!',
    allOn,
    'uppercase',
    [rule('redos', '(a+)+', 'regex')]
  );
  assert.equal(redosRes.value, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAA!');
});

test('Integration: built-in protection rules + exclusions across JSON, YAML, and Properties, plus disabled/removed rules', () => {
  const exclusions: ExclusionRule[] = [
    rule('e1', 'EmeraldMC', 'exact', true),
    rule('e2', 'https?://\\S+', 'regex', true),
    rule('e3', 'DisabledPhrase', 'exact', false),
  ];

  // JSON: keys and non-strings untouched, built-in codes + exclusions both respected
  const jsonInput = `{
  "EmeraldMC-key": "Welcome to EmeraldMC <player>! Visit https://emerald.mc & DisabledPhrase",
  "count": 100,
  "enabled": true
}`;
  const jsonRes = convertJson(jsonInput, { rules: allOn, mode: 'smallCaps', exclusions });
  assert.equal(jsonRes.ok, true);
  const parsedJson = JSON.parse(jsonRes.output);
  assert.ok('EmeraldMC-key' in parsedJson);
  assert.equal(
    parsedJson['EmeraldMC-key'],
    'ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ EmeraldMC <player>! ᴠɪꜱɪᴛ https://emerald.mc & ᴅɪꜱᴀʙʟᴇᴅᴘʜʀᴀꜱᴇ'
  );
  assert.equal(parsedJson.count, 100);
  assert.equal(parsedJson.enabled, true);

  // YAML: comments, keys, numbers untouched; exact + regex + color codes preserved
  const yamlInput = `# EmeraldMC comment
EmeraldMC: "&aJoin EmeraldMC at https://play.emerald.mc <player> DisabledPhrase"
max-players: 50`;
  const yamlRes = convertYaml(yamlInput, { rules: allOn, mode: 'smallCaps', exclusions });
  assert.equal(yamlRes.ok, true);
  assert.match(yamlRes.output, /^# EmeraldMC comment$/m);
  assert.match(yamlRes.output, /^EmeraldMC:/m);
  assert.match(
    yamlRes.output,
    /&aᴊᴏɪɴ EmeraldMC ᴀᴛ https:\/\/play\.emerald\.mc <player> ᴅɪꜱᴀʙʟᴇᴅᴘʜʀᴀꜱᴇ/
  );
  assert.match(yamlRes.output, /^max-players: 50$/m);

  // Properties: keys, comments, escapes preserved; exclusions honored inside value text
  const propsInput = `# Properties header
motd=&bEmeraldMC\\nVisit https://emerald.mc DisabledPhrase
port=25565`;
  const propsRes = convertProperties(propsInput, {
    rules: allOn,
    mode: 'smallCaps',
    exclusions,
  });
  assert.equal(propsRes.ok, true);
  assert.match(
    propsRes.output,
    /^motd=&bEmeraldMC\\nᴠɪꜱɪᴛ https:\/\/emerald\.mc ᴅɪꜱᴀʙʟᴇᴅᴘʜʀᴀꜱᴇ$/m
  );
  assert.match(propsRes.output, /^port=25565$/m);

  // Removed exclusion no longer protects its phrase
  const removedRes = convertConfig('title: "Join EmeraldMC"', '.yaml', {
    rules: allOn,
    mode: 'smallCaps',
    exclusions: [],
  });
  assert.equal(removedRes.ok, true);
  assert.match(removedRes.output, /ᴊᴏɪɴ ᴇᴍᴇʀᴀʟᴅᴍᴄ/);
});
