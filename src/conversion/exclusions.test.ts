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
  enabled = true,
  negate = false
): ExclusionRule {
  return { id, pattern, mode, enabled, negate };
}

test('Test A — Basic URL Protection preserves https?://\\S+ while converting surrounding text', () => {
  const res = convertProtectedText(
    'Visit https://example.com for more information.',
    allOn,
    'smallCaps',
    [rule('url', 'https?://\\S+', 'regex')]
  );
  assert.equal(res.value, 'ᴠɪꜱɪᴛ https://example.com ꜰᴏʀ ᴍᴏʀᴇ ɪɴꜰᴏʀᴍᴀᴛɪᴏɴ.');
});

test('Test B — Multiple Matches protects every \\d+ occurrence in the same string', () => {
  const res = convertProtectedText(
    'Server 123 has 456 players and 789 slots.',
    allOn,
    'smallCaps',
    [rule('digits', '\\d+', 'regex')]
  );
  assert.equal(res.value, 'ꜱᴇʀᴠᴇʀ 123 ʜᴀꜱ 456 ᴘʟᴀʏᴇʀꜱ ᴀɴᴅ 789 ꜱʟᴏᴛꜱ.');
});

test('Test C — Exact Match vs Regex isolates a.b literal matching from wildcard matching', () => {
  const input = 'a.b axb a-b';

  const exactRes = convertProtectedText(input, allOn, 'uppercase', [
    rule('dot-exact', 'a.b', 'exact'),
  ]);
  assert.equal(exactRes.value, 'a.b AXB A-B');

  const regexRes = convertProtectedText(input, allOn, 'uppercase', [
    rule('dot-regex', 'a.b', 'regex'),
  ]);
  assert.equal(regexRes.value, 'a.b axb a-b');
});

test('Test D — Multiple Exclusion Rules preserve independent exact and regex matches together', () => {
  const res = convertProtectedText(
    'Visit https://example.com with Server_99 and SkyBlock Hub (Admin) today.',
    allOn,
    'smallCaps',
    [
      rule('1', 'https?://\\S+', 'regex'),
      rule('2', 'Server_\\d+', 'regex'),
      rule('3', 'SkyBlock Hub', 'exact'),
      rule('4', '^Visit', 'regex'),
      rule('5', 'today\\.$', 'regex'),
    ]
  );
  assert.equal(
    res.value,
    'Visit https://example.com ᴡɪᴛʜ Server_99 ᴀɴᴅ SkyBlock Hub (ᴀᴅᴍɪɴ) today.'
  );
});

test('Test E — Unicode characters, Unicode property escapes, and astral emoji restore intact', () => {
  const res = convertProtectedText(
    'Hello Café Royale & 日本語_KEY and 🎮🎮 welcome!',
    allOn,
    'uppercase',
    [
      rule('u1', 'Café Royale', 'regex'),
      rule('u2', '\\p{Script=Han}+_KEY', 'regex'),
      rule('u3', '🎮+', 'regex'),
    ]
  );
  assert.equal(res.value, 'HELLO Café Royale & 日本語_KEY AND 🎮🎮 WELCOME!');
});

test('Test F — Overlapping Matches and zero-width patterns do not duplicate or corrupt text', () => {
  const overlappingRegex = convertProtectedText(
    'Token ABC123XYZ end',
    allOn,
    'lowercase',
    [rule('a', 'ABC123', 'regex'), rule('b', '123XYZ', 'regex')]
  );
  assert.equal(overlappingRegex.value, 'token ABC123XYZ end');

  // Regex overlapping with built-in <player> token and adjacent matches
  const overlapWithBuiltIn = convertProtectedText(
    'Welcome <player> to Network!',
    allOn,
    'uppercase',
    [rule('c', '<player> to', 'regex')]
  );
  assert.equal(overlapWithBuiltIn.value, 'WELCOME <player> to NETWORK!');

  // Zero-width-capable pattern (e.g. a*) must advance safely without infinite loops
  const zeroWidth = convertProtectedText('baaab', allOn, 'uppercase', [
    rule('zw', 'a*', 'regex'),
  ]);
  assert.equal(zeroWidth.value, 'BaaaB');
});

test('Test G — Invalid and unsafe regexes report errors, never crash, and never fall back to literal matching', () => {
  const invalid = validateExclusionPattern('[abc', 'regex');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error && invalid.error.length > 0);

  const emptyRegex = validateExclusionPattern('', 'regex');
  assert.equal(emptyRegex.valid, false);

  const unsafeNested = validateExclusionPattern('(a+)+', 'regex');
  assert.equal(unsafeNested.valid, false);
  assert.match(unsafeNested.error ?? '', /nested quantifiers/i);

  // Invalid regex pattern must NOT be interpreted as an exact string match!
  const res = convertProtectedText(
    'Literal [abc should still convert cleanly',
    allOn,
    'uppercase',
    [rule('bad', '[abc', 'regex')]
  );
  assert.equal(res.value, 'LITERAL [ABC SHOULD STILL CONVERT CLEANLY');

  // ReDoS pattern must not crash or hang
  const redosRes = convertProtectedText(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaa!',
    allOn,
    'uppercase',
    [rule('redos', '(a+)+', 'regex')]
  );
  assert.equal(redosRes.value, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAA!');
});

test('Test H & J — Configuration Integration across JSON, YAML, and Properties + disabled exclusion', () => {
  const exclusions: ExclusionRule[] = [
    rule('e1', 'EmeraldMC', 'exact', true),
    rule('e2', 'https?://\\S+', 'regex', true),
    rule('e3', '\\d+', 'regex', true),
    rule('e4', 'DisabledRegex\\w+', 'regex', false),
  ];

  // JSON: keys and non-strings untouched, regex + exact + built-in codes respected, disabled converted
  const jsonInput = `{
  "EmeraldMC-key": "Visit https://emerald.mc on port 25565 with DisabledRegexOne",
  "count": 100,
  "enabled": true
}`;
  const jsonRes = convertJson(jsonInput, { rules: allOn, mode: 'smallCaps', exclusions });
  assert.equal(jsonRes.ok, true);
  const parsedJson = JSON.parse(jsonRes.output);
  assert.ok('EmeraldMC-key' in parsedJson);
  assert.equal(
    parsedJson['EmeraldMC-key'],
    'ᴠɪꜱɪᴛ https://emerald.mc ᴏɴ ᴘᴏʀᴛ 25565 ᴡɪᴛʜ ᴅɪꜱᴀʙʟᴇᴅʀᴇɢᴇxᴏɴᴇ'
  );
  assert.equal(parsedJson.count, 100);
  assert.equal(parsedJson.enabled, true);

  // YAML: comments, keys, numbers untouched; regex + exact + color codes preserved
  const yamlInput = `# EmeraldMC comment
EmeraldMC: "&aVisit https://play.emerald.mc server 42 DisabledRegexTwo"
max-players: 50`;
  const yamlRes = convertYaml(yamlInput, { rules: allOn, mode: 'smallCaps', exclusions });
  assert.equal(yamlRes.ok, true);
  assert.match(yamlRes.output, /^# EmeraldMC comment$/m);
  assert.match(yamlRes.output, /^EmeraldMC:/m);
  assert.match(
    yamlRes.output,
    /&aᴠɪꜱɪᴛ https:\/\/play\.emerald\.mc ꜱᴇʀᴠᴇʀ 42 ᴅɪꜱᴀʙʟᴇᴅʀᴇɢᴇxᴛᴡᴏ/
  );
  assert.match(yamlRes.output, /^max-players: 50$/m);

  // Properties: keys, comments, escapes preserved; regex honored inside value text
  const propsInput = `# Properties header
motd=&bEmeraldMC\\nVisit https://emerald.mc slots 99 DisabledRegexThree
port=25565`;
  const propsRes = convertProperties(propsInput, {
    rules: allOn,
    mode: 'smallCaps',
    exclusions,
  });
  assert.equal(propsRes.ok, true);
  assert.match(
    propsRes.output,
    /^motd=&bEmeraldMC\\nᴠɪꜱɪᴛ https:\/\/emerald\.mc ꜱʟᴏᴛꜱ 99 ᴅɪꜱᴀʙʟᴇᴅʀᴇɢᴇxᴛʜʀᴇᴇ$/m
  );
  assert.match(propsRes.output, /^port=25565$/m);

  // Disabled or removed exclusion no longer protects matches
  const disabledRes = convertConfig('title: "Visit https://emerald.mc"', '.yaml', {
    rules: allOn,
    mode: 'smallCaps',
    exclusions: [rule('off', 'https?://\\S+', 'regex', false)],
  });
  assert.equal(disabledRes.ok, true);
  assert.match(disabledRes.output, /ᴠɪꜱɪᴛ ʜᴛᴛᴘꜱ:\/\/ᴇᴍᴇʀᴀʟᴅ\.ᴍᴄ/);
});

test('Negate Expression — literal matching inverts only the rule predicate and preserves case sensitivity', () => {
  // Normal literal exclusion: matching "Emerald" is protected; rest converts
  const normal = convertProtectedText('Hello Emerald World', allOn, 'smallCaps', [
    rule('lit-normal', 'Emerald', 'exact', true, false),
  ]);
  assert.equal(normal.value, 'ʜᴇʟʟᴏ Emerald ᴡᴏʀʟᴅ');

  // Negated literal exclusion: non-matching "Hello " & " World" are protected; matching "Emerald" converts
  const negated = convertProtectedText('Hello Emerald World', allOn, 'smallCaps', [
    rule('lit-neg', 'Emerald', 'exact', true, true),
  ]);
  assert.equal(negated.value, 'Hello ᴇᴍᴇʀᴀʟᴅ World');

  // Non-matching string with negated rule is completely protected
  const noMatch = convertProtectedText('Hello World', allOn, 'smallCaps', [
    rule('lit-nomatch', 'Emerald', 'exact', true, true),
  ]);
  assert.equal(noMatch.value, 'Hello World');

  // Case-sensitive preservation: lowercase "emerald" does not match "Emerald" so only "Emerald" converts
  const caseCheck = convertProtectedText('emerald Emerald', allOn, 'uppercase', [
    rule('lit-case', 'Emerald', 'exact', true, true),
  ]);
  assert.equal(caseCheck.value, 'emerald EMERALD');
});

test('Negate Expression — regex matching inverts matched spans across multiple matches', () => {
  // Normal regex exclusion
  const normalRegex = convertProtectedText('vip_123 Hello vip_456', allOn, 'uppercase', [
    rule('rx-normal', 'vip_\\d+', 'regex', true, false),
  ]);
  assert.equal(normalRegex.value, 'vip_123 HELLO vip_456');

  // Negated regex exclusion: only spans matching [a-z]+ convert; uppercase/digits stay untouched
  const negatedRegex = convertProtectedText('VIP hello 123 world', allOn, 'smallCaps', [
    rule('rx-neg', '[a-z]+', 'regex', true, true),
  ]);
  assert.equal(negatedRegex.value, 'VIP ʜᴇʟʟᴏ 123 ᴡᴏʀʟᴅ');

  // Multiple regex matches in the same string
  const multiMatch = convertProtectedText('id_10 and id_20', allOn, 'uppercase', [
    rule('rx-multi', 'id_\\d+', 'regex', true, true),
  ]);
  assert.equal(multiMatch.value, 'ID_10 and ID_20');
});

test('Negate Expression — multiple rules with mixed negation and built-in protection never reverse other rules', () => {
  // Rule 1 negated ("VIP"), Rule 2 normal ("Admin"):
  // On "VIP Admin Player", Rule 1 protects " Admin Player", Rule 2 protects "Admin" -> only "VIP" converts
  const mixedRules = convertProtectedText('VIP Admin Player', allOn, 'smallCaps', [
    rule('r1', 'VIP', 'exact', true, true),
    rule('r2', 'Admin', 'exact', true, false),
  ]);
  assert.equal(mixedRules.value, 'ᴠɪᴘ Admin Player');

  // Negated rule protecting non-"Admin" must NOT un-protect "Admin" when another normal rule explicitly protects "Admin"
  const bothOverlap = convertProtectedText('Hello Admin World', allOn, 'smallCaps', [
    rule('r-neg', 'Admin', 'exact', true, true),
    rule('r-pos', 'Admin', 'exact', true, false),
  ]);
  assert.equal(bothOverlap.value, 'Hello Admin World');

  // Combined with built-in protection: even when negated rule matches inside "<player>", built-in angleBrackets still protects <player>
  const withBuiltIn = convertProtectedText('&aWelcome <player> Emerald', allOn, 'smallCaps', [
    rule('neg-welcome', 'Welcome', 'exact', true, true),
  ]);
  assert.equal(withBuiltIn.value, '&aᴡᴇʟᴄᴏᴍᴇ <player> Emerald');

  const builtInOverlap = convertProtectedText('<player> Welcome', allOn, 'smallCaps', [
    rule('neg-player', 'player', 'exact', true, true),
  ]);
  assert.equal(builtInOverlap.value, '<player> Welcome');
});

test('Negate Expression — disabled rules, invalid regexes, empty patterns, and zero-length matches behave safely', () => {
  // Disabled negated rule must remain completely inactive
  const disabledNegated = convertProtectedText('Hello Emerald World', allOn, 'uppercase', [
    rule('dis', 'Emerald', 'exact', false, true),
  ]);
  assert.equal(disabledNegated.value, 'HELLO EMERALD WORLD');

  // Invalid regex with negation enabled must stay inactive (must NOT protect whole string or crash)
  const invalidNegated = convertProtectedText('Literal [abc text', allOn, 'uppercase', [
    rule('bad-neg', '[abc', 'regex', true, true),
  ]);
  assert.equal(invalidNegated.value, 'LITERAL [ABC TEXT');

  // Unsafe ReDoS regex with negation enabled must stay inactive
  const redosNegated = convertProtectedText('aaaaa!', allOn, 'uppercase', [
    rule('redos-neg', '(a+)+', 'regex', true, true),
  ]);
  assert.equal(redosNegated.value, 'AAAAA!');

  // Empty pattern (exact or regex) with negation enabled must remain inactive
  const emptyExactNegated = convertProtectedText('Hello World', allOn, 'uppercase', [
    rule('empty-exact', '', 'exact', true, true),
  ]);
  assert.equal(emptyExactNegated.value, 'HELLO WORLD');

  const emptyRegexNegated = convertProtectedText('Hello World', allOn, 'uppercase', [
    rule('empty-regex', '', 'regex', true, true),
  ]);
  assert.equal(emptyRegexNegated.value, 'HELLO WORLD');

  // Zero-length-capable regex (e.g., a*) with negation enabled handles non-empty and empty spans safely
  const zeroWidthNegated = convertProtectedText('baaab', allOn, 'uppercase', [
    rule('zw-neg', 'a*', 'regex', true, true),
  ]);
  assert.equal(zeroWidthNegated.value, 'bAAAb');

  const onlyZeroWidthNegated = convertProtectedText('bbb', allOn, 'uppercase', [
    rule('zw-only', 'a*', 'regex', true, true),
  ]);
  assert.equal(onlyZeroWidthNegated.value, 'bbb');

  // Empty input string returns empty safely
  const emptyInput = convertProtectedText('', allOn, 'uppercase', [
    rule('lit-empty', 'Admin', 'exact', true, true),
  ]);
  assert.equal(emptyInput.value, '');
});

test('Complex Regex — grouped alternation, bounded nested quantifiers, and lookarounds match cleanly', () => {
  // Grouped alternation: (?:foo|bar)baz
  const alt = convertProtectedText('foobarbaz and barbaz plus other', allOn, 'uppercase', [
    rule('alt', '(?:foo|bar)baz', 'regex'),
  ]);
  assert.equal(alt.value, 'FOObarbaz AND barbaz PLUS OTHER');

  // Bounded nested quantifier: (?:ab{1,3})+
  const bounded = convertProtectedText('hello ab abb abbb ababbb world', allOn, 'uppercase', [
    rule('bnd', '(?:ab{1,3})+', 'regex'),
  ]);
  assert.equal(bounded.value, 'HELLO ab abb abbb ababbb WORLD');

  // Safe repeated groups with disjoint delimiters/classes (previously false-positived by ReDoS heuristic)
  for (const safePattern of [
    '(?:<[^>]+>)+',
    '(?:[a-z]+\\s+)+',
    '(?:[a-z]+,)+',
    '(?:\\d+\\.)+',
    '(?:foo\\d+bar|baz)+',
    '((?=\\w+)foo)+',
    '(?:foo|bar)+',
  ]) {
    const check = validateExclusionPattern(safePattern, 'regex');
    assert.equal(check.valid, true, `Expected safe pattern to be accepted: ${safePattern} (${check.error})`);
  }

  // Lookahead-wrapped group matches correctly
  const lookaheadGroup = convertProtectedText('foofoo bar', allOn, 'uppercase', [
    rule('la-grp', '((?=\\w+)foo)+', 'regex'),
  ]);
  assert.equal(lookaheadGroup.value, 'foofoo BAR');

  // Disjoint literal-delimited repeat matches correctly
  const dotNums = convertProtectedText('ver 1.2.3. ok', allOn, 'uppercase', [
    rule('dot-nums', '(?:\\d+\\.)+', 'regex'),
  ]);
  assert.equal(dotNums.value, 'VER 1.2.3. OK');

  // Lookahead: foo(?=bar)
  const lookahead = convertProtectedText('foobar foobaz', allOn, 'uppercase', [
    rule('la', 'foo(?=bar)', 'regex'),
  ]);
  assert.equal(lookahead.value, 'fooBAR FOOBAZ');

  // Lookbehind: (?<=foo)bar
  const lookbehind = convertProtectedText('foobar bazbar', allOn, 'uppercase', [
    rule('lb', '(?<=foo)bar', 'regex'),
  ]);
  assert.equal(lookbehind.value, 'FOObar BAZBAR');
});

test('Complex Regex — ReDoS guard still rejects genuinely ambiguous nested unbounded quantifiers and alternations', () => {
  for (const unsafePattern of [
    '(a+)+',
    '(a*)*',
    '(a+)*',
    '(a|aa)+',
    '(aa|a)+',
    '(?:x+y?)+',
    '(?:a+\\s*)+',
    '(\\w+)*',
    '(?:.*)+',
    '(\\w|\\d)+',
    '(?:(?=(a+)+)foo)',
  ]) {
    const check = validateExclusionPattern(unsafePattern, 'regex');
    assert.equal(check.valid, false, `Expected unsafe pattern to be rejected: ${unsafePattern}`);
    assert.match(check.error ?? '', /unsafe|nested|backtracking/i);
  }
});

test('Complex Regex — anchored patterns do not leak lastIndex state across consecutive strings', () => {
  const rules = [rule('anch', '^raw$', 'regex')];
  const first = convertProtectedText('raw', allOn, 'uppercase', rules);
  const second = convertProtectedText('raw', allOn, 'uppercase', rules);
  const nonMatch = convertProtectedText('raw text', allOn, 'uppercase', rules);

  assert.equal(first.value, 'raw');
  assert.equal(second.value, 'raw');
  assert.equal(nonMatch.value, 'RAW TEXT');
});

test('Complex Regex — Unicode property escape, astral emoji u-flag, and u-flag fallback for identity escapes', () => {
  // Unicode property escape uses 'gu'
  const propCheck = validateExclusionPattern('\\p{L}+', 'regex');
  assert.equal(propCheck.valid, true);
  assert.equal(propCheck.regex?.unicode, true);
  assert.equal(propCheck.regex?.global, true);

  const propRes = convertProtectedText('café 123', allOn, 'uppercase', [
    rule('up', '\\p{L}+', 'regex'),
  ]);
  assert.equal(propRes.value, 'café 123');

  // Astral emoji pattern enables 'u' flag properly in exclusions.ts too
  const emojiCheck = validateExclusionPattern('🎮+', 'regex');
  assert.equal(emojiCheck.valid, true);
  assert.equal(emojiCheck.regex?.unicode, true);
  assert.equal(emojiCheck.regex?.global, true);

  const emojiRes = convertProtectedText('play 🎮🎮 now', allOn, 'uppercase', [
    rule('em', '🎮+', 'regex'),
  ]);
  assert.equal(emojiRes.value, 'PLAY 🎮🎮 NOW');

  // Identity escape \- outside a character class throws under 'u' but compiles via fallback without 'u'
  const fallbackEmoji = validateExclusionPattern('🔒\\-key', 'regex');
  assert.equal(fallbackEmoji.valid, true);
  assert.equal(fallbackEmoji.regex?.unicode, false);
  const fallbackEmojiRes = convertProtectedText('use 🔒-key now', allOn, 'uppercase', [
    rule('fb-em', '🔒\\-key', 'regex'),
  ]);
  assert.equal(fallbackEmojiRes.value, 'USE 🔒-key NOW');

  const fallbackProp = validateExclusionPattern('\\p{L}+\\-foo', 'regex');
  assert.equal(fallbackProp.valid, true);
  assert.equal(fallbackProp.regex?.unicode, false);

  // Pattern that fails BOTH 'u' and non-'u' compilation stays invalid
  const trulyInvalid = validateExclusionPattern('🔒\\-key[unclosed', 'regex');
  assert.equal(trulyInvalid.valid, false);
  assert.ok(trulyInvalid.error);
});

test('Complex Regex — 500-char limit and 5000-match cap behave as specified without hanging', () => {
  const atLimit = validateExclusionPattern('a'.repeat(500), 'regex');
  assert.equal(atLimit.valid, true);

  const overLimit = validateExclusionPattern('a'.repeat(501), 'regex');
  assert.equal(overLimit.valid, false);
  assert.match(overLimit.error ?? '', /500/);

  // Dense pattern matching 6000 characters caps at 5000 protected spans; rule remains active
  const denseInput = 'a'.repeat(6000);
  const denseRes = convertProtectedText(denseInput, allOn, 'uppercase', [
    rule('dense', 'a', 'regex'),
  ]);
  assert.equal(denseRes.value.slice(0, 5000), 'a'.repeat(5000));
  assert.equal(denseRes.value.slice(5000), 'A'.repeat(1000));

  // Zero-width lookaround on astral emoji string terminates cleanly
  const zwEmoji = convertProtectedText('a🎮b', allOn, 'uppercase', [
    rule('zw-em', '(?=🎮)', 'regex'),
  ]);
  assert.equal(zwEmoji.value, 'A🎮B');
});


