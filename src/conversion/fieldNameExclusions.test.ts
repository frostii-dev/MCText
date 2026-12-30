import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROTECTION_RULES,
  compileFieldNameMatchers,
  convertByFormat,
  convertJson,
  convertPlaintext,
  convertProperties,
  convertYaml,
  doesKeyMatchFieldNameExclusion,
  validateFieldNameExclusion,
  type FieldNameExclusion,
  type ProtectionRules,
} from './engine';

const allOn: ProtectionRules = { ...DEFAULT_PROTECTION_RULES };

test('Exact field-name exclusion matches immediate key segment case-sensitively across nesting depths', () => {
  const entries: FieldNameExclusion[] = [
    { id: 'f1', pattern: 'raw', mode: 'exact', enabled: true },
  ];
  const matchers = compileFieldNameMatchers(entries);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', matchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('Raw', matchers), false);
  assert.equal(doesKeyMatchFieldNameExclusion('rawText', matchers), false);
  assert.equal(doesKeyMatchFieldNameExclusion('draw', matchers), false);

  const json = `{
  "raw": "leave me",
  "title": "convert me",
  "messages": {
    "raw": {
      "a": "nested untouched",
      "list": ["also untouched", "still untouched"]
    },
    "label": "convert nested"
  }
}`;
  const res = convertJson(json, { rules: allOn, mode: 'uppercase' }, entries);
  assert.equal(res.ok, true);
  const parsed = JSON.parse(res.output);
  assert.equal(parsed.raw, 'leave me');
  assert.equal(parsed.title, 'CONVERT ME');
  assert.deepEqual(parsed.messages.raw, {
    a: 'nested untouched',
    list: ['also untouched', 'still untouched'],
  });
  assert.equal(parsed.messages.label, 'CONVERT NESTED');
});

test('Regex field-name exclusion compiles without g flag and avoids stateful lastIndex flips', () => {
  const entries: FieldNameExclusion[] = [
    { id: 'r1', pattern: '^raw', mode: 'regex', enabled: true },
  ];
  const validation = validateFieldNameExclusion('^raw', 'regex');
  assert.equal(validation.valid, true);
  assert.ok(validation.regex);
  assert.equal(validation.regex.global, false);
  assert.equal(validation.regex.flags.includes('g'), false);

  // Back-to-back matching keys on the same compiled matcher must all return true.
  const matchers = compileFieldNameMatchers(entries);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', matchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('rawText', matchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', matchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('draw', matchers), false);
  assert.equal(doesKeyMatchFieldNameExclusion('RAW', matchers), false);

  // Verify multiple matching keys in a single document are all skipped consistently.
  const regexRepeatEntries: FieldNameExclusion[] = [
    { id: 'r2', pattern: 'raw', mode: 'regex', enabled: true },
  ];
  const json = `{
  "raw": "one",
  "rawSecond": "two",
  "rawThird": "three",
  "title": "convert"
}`;
  const res = convertJson(json, { rules: allOn, mode: 'uppercase' }, regexRepeatEntries);
  const parsed = JSON.parse(res.output);
  assert.equal(parsed.raw, 'one');
  assert.equal(parsed.rawSecond, 'two');
  assert.equal(parsed.rawThird, 'three');
  assert.equal(parsed.title, 'CONVERT');
});

test('Validation rejects empty, oversized (>500 chars), invalid, and unsafe ReDoS regexes without literal fallback', () => {
  assert.equal(validateFieldNameExclusion('', 'exact').valid, true);
  assert.equal(validateFieldNameExclusion('', 'regex').valid, false);
  assert.equal(validateFieldNameExclusion('a'.repeat(501), 'regex').valid, false);
  assert.equal(validateFieldNameExclusion('(unclosed', 'regex').valid, false);
  assert.equal(validateFieldNameExclusion('(a+)+', 'regex').valid, false);

  // Invalid regex that looks like a literal key must NOT fall back to exact matching.
  const entries: FieldNameExclusion[] = [
    { id: 'bad', pattern: 'raw[unclosed', mode: 'regex', enabled: true },
    { id: 'unsafe', pattern: '(a+)+', mode: 'regex', enabled: true },
    { id: 'disabled', pattern: 'title', mode: 'exact', enabled: false },
  ];
  const matchers = compileFieldNameMatchers(entries);
  assert.equal(matchers.length, 0);

  const json = `{"raw[unclosed": "convert me", "title": "convert too"}`;
  const res = convertJson(json, { rules: allOn, mode: 'uppercase' }, entries);
  const parsed = JSON.parse(res.output);
  assert.equal(parsed['raw[unclosed'], 'CONVERT ME');
  assert.equal(parsed.title, 'CONVERT TOO');
});

test('Unicode regexes add u flag only when needed and match Unicode field names accurately', () => {
  const plainValidation = validateFieldNameExclusion('^raw', 'regex');
  assert.equal(plainValidation.valid, true);
  assert.equal(plainValidation.regex?.unicode, false);

  const unicodeValidation = validateFieldNameExclusion('^\\p{L}+_raw$', 'regex');
  assert.equal(unicodeValidation.valid, true);
  assert.equal(unicodeValidation.regex?.unicode, true);

  const emojiValidation = validateFieldNameExclusion('^🔒', 'regex');
  assert.equal(emojiValidation.valid, true);
  assert.equal(emojiValidation.regex?.unicode, true);

  const matchers = compileFieldNameMatchers([
    { id: 'u1', pattern: '^\\p{L}+_raw$', mode: 'regex', enabled: true },
  ]);
  assert.equal(doesKeyMatchFieldNameExclusion('café_raw', matchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('123_raw', matchers), false);
});

test('Non-string YAML keys (numeric, boolean) never match field-name exclusions', () => {
  const yaml = `123: "convert numeric"\ntrue: "convert bool"\n"123": "wait string"\nraw: "skip raw"\n`;
  const entries: FieldNameExclusion[] = [
    { id: 'num', pattern: '123', mode: 'exact', enabled: true },
    { id: 'bool', pattern: 'true', mode: 'exact', enabled: true },
  ];
  const res = convertYaml(yaml, { rules: allOn, mode: 'uppercase' }, entries);
  assert.equal(res.ok, true);
  // Numeric key 123 and boolean key true are non-string scalars -> converted!
  assert.match(res.output, /^123: "CONVERT NUMERIC"$/m);
  assert.match(res.output, /^true: "CONVERT BOOL"$/m);
  // Quoted "123" IS a scalar string key -> skipped!
  assert.match(res.output, /^"123": "wait string"$/m);
  // "raw" is not in entries -> converted!
  assert.match(res.output, /^raw: "SKIP RAW"$/m);
});

test('YAML, Properties (incl. continuations), and .txt no-op behave consistently', () => {
  const entries: FieldNameExclusion[] = [
    { id: 'f1', pattern: 'raw', mode: 'exact', enabled: true },
  ];

  // YAML subtree skip
  const yaml = `# keep comment\nraw:\n  nested: "untouched"\n  list:\n    - "also untouched"\ntitle: "convert"\n`;
  const yamlRes = convertYaml(yaml, { rules: allOn, mode: 'uppercase' }, entries);
  assert.equal(yamlRes.ok, true);
  assert.match(yamlRes.output, /nested: "untouched"/);
  assert.match(yamlRes.output, /- "also untouched"/);
  assert.match(yamlRes.output, /title: "CONVERT"/);

  // Properties single-line & multi-line continuation verbatim skip
  const props = `raw=first line \\\n  second line\ntitle=hello world\n`;
  const propsRes = convertProperties(props, { rules: allOn, mode: 'uppercase' }, entries);
  assert.equal(propsRes.ok, true);
  assert.equal(propsRes.output, `raw=first line \\\n  second line\ntitle=HELLO WORLD\n`);

  // Plaintext (.txt) is a no-op for field-name exclusions
  const txt = `raw=hello world\ntitle=second line\n`;
  const txtRes = convertPlaintext(txt, { rules: allOn, mode: 'uppercase' }, entries);
  assert.equal(txtRes.ok, true);
  assert.equal(txtRes.output, `RAW=HELLO WORLD\nTITLE=SECOND LINE\n`);

  const dispatchedTxt = convertByFormat(txt, 'txt', { rules: allOn, mode: 'uppercase' }, entries);
  assert.deepEqual(dispatchedTxt, txtRes);
});

test('Complex field-name regexes share ReDoS guard, support lookarounds/alternations/Unicode, and fall back when u-flag rejects identity escapes', () => {
  // Grouped alternation & bounded nested quantifier
  const altMatchers = compileFieldNameMatchers([
    { id: 'fn-alt', pattern: '(?:foo|bar)baz', mode: 'regex', enabled: true },
    { id: 'fn-bnd', pattern: '(?:ab{1,3})+', mode: 'regex', enabled: true },
    { id: 'fn-la', pattern: 'foo(?=bar)', mode: 'regex', enabled: true },
    { id: 'fn-lb', pattern: '(?<=foo)bar', mode: 'regex', enabled: true },
    { id: 'fn-del', pattern: '(?:[a-z]+_)+', mode: 'regex', enabled: true },
    { id: 'fn-lagrp', pattern: '((?=\\w+)raw)+', mode: 'regex', enabled: true },
  ]);
  assert.equal(doesKeyMatchFieldNameExclusion('foobaz', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('barbaz', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('abb', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('foobar', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('msg_', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', altMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('other', altMatchers), false);

  // Ambiguous unsafe ReDoS patterns stay rejected
  for (const unsafe of ['(a+)+', '(a*)*', '(a|aa)+', '(?:x+y?)+']) {
    const res = validateFieldNameExclusion(unsafe, 'regex');
    assert.equal(res.valid, false, `Expected unsafe pattern rejected: ${unsafe}`);
  }

  // Anchored ^raw$ matches multiple consecutive keys without global flag statefulness
  const anchVal = validateFieldNameExclusion('^raw$', 'regex');
  assert.equal(anchVal.valid, true);
  assert.equal(anchVal.regex?.global, false);
  const anchMatchers = compileFieldNameMatchers([
    { id: 'fn-anch', pattern: '^raw$', mode: 'regex', enabled: true },
  ]);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', anchMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('raw', anchMatchers), true);
  assert.equal(doesKeyMatchFieldNameExclusion('raw2', anchMatchers), false);

  // u-flag fallback: emoji + identity escape \- fails with 'u' but succeeds without 'u'
  const fallbackVal = validateFieldNameExclusion('🔒\\-key', 'regex');
  assert.equal(fallbackVal.valid, true);
  assert.equal(fallbackVal.regex?.unicode, false);
  assert.equal(fallbackVal.regex?.global, false);
  const fallbackMatchers = compileFieldNameMatchers([
    { id: 'fn-fb', pattern: '🔒\\-key', mode: 'regex', enabled: true },
  ]);
  assert.equal(doesKeyMatchFieldNameExclusion('🔒-key', fallbackMatchers), true);

  // Near & over 500-char limit
  assert.equal(validateFieldNameExclusion('a'.repeat(500), 'regex').valid, true);
  assert.equal(validateFieldNameExclusion('a'.repeat(501), 'regex').valid, false);
});

