import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROTECTION_RULES,
  convertByFormat,
  extractConfigKeyPaths,
  matchKeyPathPattern,
  shouldConvertKeyPath,
} from './engine';

const allOn = { ...DEFAULT_PROTECTION_RULES };

test('Key-path matcher handles exact keys, single-level *, recursive **, and array indices', () => {
  assert.equal(matchKeyPathPattern(['server-name'], 'server-name'), true);
  assert.equal(matchKeyPathPattern(['server-name-alt'], 'server-name'), false);
  assert.equal(matchKeyPathPattern(['messages', 'join'], 'messages'), true);
  assert.equal(matchKeyPathPattern(['messages', 'join'], 'messages.*'), true);
  assert.equal(matchKeyPathPattern(['messages', 'nested', 'deep'], 'messages.*'), false);
  assert.equal(matchKeyPathPattern(['messages', 'nested', 'deep'], 'messages.**'), true);
  assert.equal(matchKeyPathPattern(['motd-lines', 0], 'motd-lines[0]'), true);
  assert.equal(matchKeyPathPattern(['motd-lines', 1], 'motd-lines[0]'), false);
  assert.equal(matchKeyPathPattern(['motd-lines', 1], 'motd-lines[*]'), true);
  assert.equal(matchKeyPathPattern(['motd-lines', 1], 'motd-lines.*'), true);
  assert.equal(matchKeyPathPattern(['kits', 0, 'lore'], '**.lore'), true);
});

test('shouldConvertKeyPath handles exclude and include modes cleanly', () => {
  const excludeConfig = {
    mode: 'exclude' as const,
    rules: [
      { id: '1', pattern: 'server-name', enabled: true },
      { id: '2', pattern: 'messages.quit', enabled: false },
    ],
  };
  assert.equal(shouldConvertKeyPath(['server-name'], excludeConfig), false);
  assert.equal(shouldConvertKeyPath(['messages', 'join'], excludeConfig), true);
  assert.equal(shouldConvertKeyPath(['messages', 'quit'], excludeConfig), true);

  const includeConfig = {
    mode: 'include' as const,
    rules: [{ id: '1', pattern: 'messages.*', enabled: true }],
  };
  assert.equal(shouldConvertKeyPath(['messages', 'join'], includeConfig), true);
  assert.equal(shouldConvertKeyPath(['server-name'], includeConfig), false);

  assert.equal(
    shouldConvertKeyPath(['server-name'], { mode: 'include', rules: [] }),
    false
  );
});

test('Key-path filtering works across JSON, YAML, and Properties', () => {
  const yamlInput = `server-name: "Emerald Realms"
messages:
  join: "Welcome <player>"
  quit: "Goodbye {username}"
motd-lines:
  - "First line"
  - "Second line"`;

  const yamlInclude = convertByFormat(yamlInput, 'yaml', {
    rules: allOn,
    mode: 'smallCaps',
    keyPathFilter: {
      mode: 'include',
      rules: [{ id: 'k1', pattern: 'messages.join', enabled: true }],
    },
  });
  assert.equal(yamlInclude.ok, true);
  assert.match(yamlInclude.output, /server-name: "Emerald Realms"/);
  assert.match(yamlInclude.output, /join: "ᴡᴇʟᴄᴏᴍᴇ <player>"/);
  assert.match(yamlInclude.output, /quit: "Goodbye \{username\}"/);
  assert.equal(yamlInclude.stats.stringsSkippedByPath, 4);

  const jsonInput = JSON.stringify(
    {
      prefix: 'Server',
      messages: { join: 'Welcome', quit: 'Bye' },
      lines: ['Alpha', 'Beta'],
    },
    null,
    2
  );
  const jsonExclude = convertByFormat(jsonInput, 'json', {
    rules: allOn,
    mode: 'uppercase',
    keyPathFilter: {
      mode: 'exclude',
      rules: [
        { id: 'j1', pattern: 'prefix', enabled: true },
        { id: 'j2', pattern: 'lines[0]', enabled: true },
      ],
    },
  });
  assert.equal(jsonExclude.ok, true);
  const parsed = JSON.parse(jsonExclude.output);
  assert.equal(parsed.prefix, 'Server');
  assert.equal(parsed.messages.join, 'WELCOME');
  assert.deepEqual(parsed.lines, ['Alpha', 'BETA']);

  const propsInput = `messages.join=Welcome home\nmessages.quit=See ya\nserver-name=Emerald`;
  const propsInclude = convertByFormat(propsInput, 'properties', {
    rules: allOn,
    mode: 'smallCaps',
    keyPathFilter: {
      mode: 'include',
      rules: [{ id: 'p1', pattern: 'messages.*', enabled: true }],
    },
  });
  assert.equal(propsInclude.ok, true);
  assert.match(propsInclude.output, /^messages\.join=ᴡᴇʟᴄᴏᴍᴇ ʜᴏᴍᴇ$/m);
  assert.match(propsInclude.output, /^messages\.quit=ꜱᴇᴇ ʏᴀ$/m);
  assert.match(propsInclude.output, /^server-name=Emerald$/m);
});

test('extractConfigKeyPaths discovers YAML, JSON, and Properties paths', () => {
  const paths = extractConfigKeyPaths(
    `server-name: "Realm"\nmessages:\n  join: "Hi"\n  lines:\n    - "One"`,
    'yaml'
  );
  assert.deepEqual(paths, ['server-name', 'messages', 'messages.join', 'messages.lines']);
});
