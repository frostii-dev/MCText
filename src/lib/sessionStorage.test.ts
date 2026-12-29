import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_KEY_PATH_FILTER,
  DEFAULT_PROTECTION_RULES,
  EMPTY_STATS,
} from '../conversion/types';
import {
  LEGACY_SESSION_STORAGE_KEYS,
  SESSION_STORAGE_KEY,
  SESSION_STORAGE_VERSION,
  loadSessionState,
  resetSessionWriteCache,
  saveSessionState,
  type SessionStateInput,
  type StorageLike,
} from './sessionStorage';

function createMemoryStorage(initial?: Record<string, string>): StorageLike & {
  writeCount: number;
} {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    writeCount: 0,
    getItem: (key) => map.get(key) ?? null,
    setItem(key, value) {
      this.writeCount += 1;
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function createSampleState(overrides: Partial<SessionStateInput> = {}): SessionStateInput {
  return {
    input: '{"msg": "Hello Minecraft Server <player>"}',
    output: '{"msg": "ʜᴇʟʟᴏ Minecraft Server <player>"}',
    extension: '.json',
    autoConvert: false,
    wrapText: true,
    fontSize: 16,
    syncScroll: false,
    diffHighlights: false,
    rules: {
      ...DEFAULT_PROTECTION_RULES,
      percentPlaceholders: false,
      hexColors: false,
    },
    mode: 'uppercase',
    exclusions: [
      { id: 'ex-1', pattern: 'Minecraft Server', mode: 'exact', enabled: true, negate: false },
      { id: 'ex-2', pattern: 'https?://\\S+', mode: 'regex', enabled: false, negate: true },
    ],
    fieldNameExclusions: [
      { id: 'fne-1', pattern: 'raw', mode: 'exact', enabled: true },
      { id: 'fne-2', pattern: '^meta_', mode: 'regex', enabled: false },
    ],
    keyPathFilter: {
      mode: 'include',
      rules: [
        { id: 'kp-1', pattern: 'messages.**', enabled: true },
        { id: 'kp-2', pattern: 'server-name', enabled: false },
      ],
    },
    presets: [
      {
        id: 'custom-1',
        name: 'My Server Preset',
        builtIn: false,
        mode: 'uppercase',
        rules: { ...DEFAULT_PROTECTION_RULES, hexColors: false },
        exclusions: [{ id: 'ex-p1', pattern: 'Hub', mode: 'exact', enabled: true }],
        fieldNameExclusions: [{ id: 'fne-p1', pattern: 'raw', mode: 'exact', enabled: true }],
        keyPathFilter: {
          mode: 'exclude',
          rules: [{ id: 'kp-p1', pattern: 'database.**', enabled: true }],
        },
      },
    ],
    activePresetId: 'custom-1',
    previewOpen: false,
    previewMode: 'lore',
    importedFilename: 'messages.json',
    isDirty: true,
    stats: {
      stringsScanned: 1,
      stringsConverted: 1,
      protectedTokens: 2,
      stringsSkippedByPath: 0,
    },
    ...overrides,
  };
}

test('Session persistence saves and restores all editor state, preferences, rules, exclusions, key paths, and presets', () => {
  const storage = createMemoryStorage();
  const state = createSampleState();

  const saved = saveSessionState(state, storage);
  assert.equal(saved, true);
  assert.equal(storage.writeCount, 1);

  // Consecutive save with identical content skips redundant setItem serialization
  const savedAgain = saveSessionState(state, storage);
  assert.equal(savedAgain, true);
  assert.equal(storage.writeCount, 1);

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.version, SESSION_STORAGE_VERSION);
  assert.equal(restored.input, '{"msg": "Hello Minecraft Server <player>"}');
  assert.equal(restored.output, '{"msg": "ʜᴇʟʟᴏ Minecraft Server <player>"}');
  assert.equal(restored.extension, '.json');
  assert.equal(restored.autoConvert, false);
  assert.equal(restored.wrapText, true);
  assert.equal(restored.fontSize, 16);
  assert.equal(restored.syncScroll, false);
  assert.equal(restored.diffHighlights, false);
  assert.equal(restored.rules.percentPlaceholders, false);
  assert.equal(restored.rules.hexColors, false);
  assert.equal(restored.rules.angleBrackets, true);
  assert.equal(restored.mode, 'uppercase');
  assert.deepEqual(restored.exclusions, [
    { id: 'ex-1', pattern: 'Minecraft Server', mode: 'exact', enabled: true, negate: false },
    { id: 'ex-2', pattern: 'https?://\\S+', mode: 'regex', enabled: false, negate: true },
  ]);
  assert.deepEqual(restored.fieldNameExclusions, [
    { id: 'fne-1', pattern: 'raw', mode: 'exact', enabled: true },
    { id: 'fne-2', pattern: '^meta_', mode: 'regex', enabled: false },
  ]);
  assert.deepEqual(restored.keyPathFilter, {
    mode: 'include',
    rules: [
      { id: 'kp-1', pattern: 'messages.**', enabled: true },
      { id: 'kp-2', pattern: 'server-name', enabled: false },
    ],
  });
  assert.equal(restored.presets.length, 1);
  assert.equal(restored.presets[0].name, 'My Server Preset');
  assert.deepEqual(restored.presets[0].fieldNameExclusions, [
    { id: 'fne-p1', pattern: 'raw', mode: 'exact', enabled: true },
  ]);
  assert.equal(restored.presets[0].keyPathFilter.rules[0].pattern, 'database.**');
  assert.equal(restored.activePresetId, 'custom-1');
  assert.equal(restored.previewOpen, false);
  assert.equal(restored.previewMode, 'lore');
  assert.equal(restored.importedFilename, 'messages.json');
  assert.equal(restored.isDirty, true);
  assert.deepEqual(restored.stats, {
    stringsScanned: 1,
    stringsConverted: 1,
    protectedTokens: 2,
    stringsSkippedByPath: 0,
  });
});

test('Cleared editor content persists empty editors without resetting unrelated preferences or exclusions', () => {
  const storage = createMemoryStorage();
  saveSessionState(
    createSampleState({
      input: '',
      output: '',
      importedFilename: null,
      isDirty: false,
      stats: { ...EMPTY_STATS },
    }),
    storage
  );

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.input, '');
  assert.equal(restored.output, '');
  assert.equal(restored.importedFilename, null);
  assert.equal(restored.isDirty, false);
  // Preferences & conversion config stay intact
  assert.equal(restored.extension, '.json');
  assert.equal(restored.autoConvert, false);
  assert.equal(restored.wrapText, true);
  assert.equal(restored.fontSize, 16);
  assert.equal(restored.syncScroll, false);
  assert.equal(restored.previewOpen, false);
  assert.equal(restored.exclusions.length, 2);
  assert.equal(restored.rules.percentPlaceholders, false);
  assert.equal(restored.presets.length, 1);
});

test('Outdated v1/v2/v3 schemas and legacy storage key migrate forward cleanly while missing fields receive defaults', () => {
  // v1 payload stored under previous key name with string + legacy isRegex exclusions & minimal fields
  const legacyKeyStorage = createMemoryStorage({
    [LEGACY_SESSION_STORAGE_KEYS[0]]: JSON.stringify({
      version: 1,
      input: 'title: "Hello Server"',
      output: 'title: "ʜᴇʟʟᴏ Server"',
      exclusions: ['Server', { text: '\\d+', isRegex: true, enabled: false }],
    }),
  });
  const migratedV1 = loadSessionState(legacyKeyStorage);
  assert.ok(migratedV1);
  assert.equal(migratedV1.version, SESSION_STORAGE_VERSION);
  assert.equal(migratedV1.input, 'title: "Hello Server"');
  assert.equal(migratedV1.output, 'title: "ʜᴇʟʟᴏ Server"');
  assert.equal(migratedV1.extension, '.yaml');
  assert.equal(migratedV1.autoConvert, true);
  assert.equal(migratedV1.wrapText, false);
  assert.equal(migratedV1.fontSize, 13);
  assert.equal(migratedV1.syncScroll, true);
  assert.equal(migratedV1.previewOpen, true);
  assert.deepEqual(migratedV1.rules, DEFAULT_PROTECTION_RULES);
  assert.deepEqual(migratedV1.exclusions, [
    { id: 'excl-1', pattern: 'Server', mode: 'exact', enabled: true, negate: false },
    { id: 'excl-2', pattern: '\\d+', mode: 'regex', enabled: false, negate: false },
  ]);

  // v3 payload on primary key missing new v4 fields (syncScroll, isDirty, stats)
  const v3Storage = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: 3,
      input: 'motd: "Welcome"',
      output: 'motd: "ᴡᴇʟᴄᴏᴍᴇ"',
      extension: '.yaml',
      autoConvert: true,
      wrapText: true,
      fontSize: 15,
      rules: { ...DEFAULT_PROTECTION_RULES },
      mode: 'smallCaps',
      exclusions: [{ id: 'e1', pattern: 'Welcome', mode: 'exact', enabled: true }],
      keyPathFilter: { ...DEFAULT_KEY_PATH_FILTER, rules: [] },
      presets: [],
      activePresetId: null,
      previewOpen: false,
      importedFilename: 'config.yml',
    }),
  });
  const migratedV3 = loadSessionState(v3Storage);
  assert.ok(migratedV3);
  assert.equal(migratedV3.version, SESSION_STORAGE_VERSION);
  assert.equal(migratedV3.wrapText, true);
  assert.equal(migratedV3.fontSize, 15);
  assert.equal(migratedV3.syncScroll, true);
  assert.equal(migratedV3.diffHighlights, true);
  assert.equal(migratedV3.isDirty, false);
  assert.equal(migratedV3.stats, null);
  assert.equal(migratedV3.previewOpen, false);
  assert.equal(migratedV3.previewMode, 'chat');
  assert.deepEqual(migratedV3.exclusions, [
    { id: 'e1', pattern: 'Welcome', mode: 'exact', enabled: true, negate: false },
  ]);
});

test('Malformed JSON, unsupported schema versions, invalid fields, throwing storage, and sensitive credentials are handled safely', () => {
  // Malformed JSON
  const malformed = createMemoryStorage({ [SESSION_STORAGE_KEY]: '{not valid json' });
  assert.equal(loadSessionState(malformed), null);

  // Incompatible / future / invalid versions
  for (const badVersion of [0, -1, 999, '3', null]) {
    const incompatible = createMemoryStorage({
      [SESSION_STORAGE_KEY]: JSON.stringify({ version: badVersion, input: 'old' }),
    });
    assert.equal(loadSessionState(incompatible), null);
  }

  // Removed .ini extension, invalid font size, partial rules, and mixed valid/malformed entries
  const mixedStorage = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: SESSION_STORAGE_VERSION,
      input: 'a=b',
      output: 'a=ʙ',
      extension: '.ini',
      fontSize: 999,
      syncScroll: 'nope',
      rules: { colorCodes: false },
      exclusions: [
        null,
        'not-an-object',
        { id: 'bad1', pattern: 123, mode: 'exact', enabled: true },
        { id: 'bad2', pattern: 'ValidText', mode: 'unknown-mode', enabled: true },
        { id: '', pattern: 'ServerName', mode: 'exact', enabled: 'yes' },
        { id: 'good-regex', pattern: '\\b\\d{3,}\\b', mode: 'regex', enabled: false },
      ],
      fieldNameExclusions: [
        null,
        'raw',
        { id: 'bad-f1', pattern: 42, mode: 'exact', enabled: true },
        { id: 'bad-f2', pattern: 'raw', mode: 'fuzzy', enabled: true },
        { id: '', pattern: 'raw', mode: 'exact', enabled: 'yes', negate: true },
        { id: 'f-ok', pattern: '^meta_', mode: 'regex', enabled: false },
      ],
      keyPathFilter: {
        mode: 'invalid-mode',
        rules: [
          null,
          { id: 'bad-kp', pattern: 42 },
          { id: '', pattern: 'messages.*', enabled: 'yes' },
          { id: 'kp-ok', pattern: 'motd', enabled: false },
        ],
      },
      presets: [
        null,
        { id: 'no-name', name: '   ' },
        {
          id: 'p-valid',
          name: '  BossBar  ',
          mode: 'invalid-mode',
          rules: { hexColors: false },
          exclusions: [{ id: 'e1', pattern: 'Boss', mode: 'exact', enabled: true }],
          keyPathFilter: { mode: 'include', rules: [{ id: 'k1', pattern: 'bossbar.**', enabled: true }] },
        },
      ],
      previewOpen: 'invalid',
      previewMode: 'invalid-mode',
      diffHighlights: 'invalid',
    }),
  });
  const sanitized = loadSessionState(mixedStorage);
  assert.ok(sanitized);
  assert.equal(sanitized.extension, '.yaml');
  assert.equal(sanitized.fontSize, 13);
  assert.equal(sanitized.syncScroll, true);
  assert.equal(sanitized.diffHighlights, true);
  assert.equal(sanitized.rules.colorCodes, false);
  assert.equal(sanitized.rules.angleBrackets, true);
  assert.deepEqual(sanitized.exclusions, [
    { id: 'excl-5', pattern: 'ServerName', mode: 'exact', enabled: true, negate: false },
    { id: 'good-regex', pattern: '\\b\\d{3,}\\b', mode: 'regex', enabled: false, negate: false },
  ]);
  assert.deepEqual(sanitized.fieldNameExclusions, [
    { id: 'fne-5', pattern: 'raw', mode: 'exact', enabled: true },
    { id: 'f-ok', pattern: '^meta_', mode: 'regex', enabled: false },
  ]);
  assert.deepEqual(sanitized.keyPathFilter, {
    mode: 'exclude',
    rules: [
      { id: 'kp-3', pattern: 'messages.*', enabled: true },
      { id: 'kp-ok', pattern: 'motd', enabled: false },
    ],
  });
  assert.equal(sanitized.presets.length, 1);
  assert.equal(sanitized.presets[0].name, 'BossBar');
  assert.equal(sanitized.presets[0].mode, 'smallCaps');
  assert.equal(sanitized.presets[0].rules.hexColors, false);
  assert.equal(sanitized.presets[0].keyPathFilter.mode, 'include');
  assert.equal(sanitized.previewOpen, true);
  assert.equal(sanitized.previewMode, 'chat');

  // Storage that throws (e.g., quota exceeded / disabled)
  const throwingStorage: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(loadSessionState(throwingStorage), null);
  assert.equal(saveSessionState(createSampleState(), throwingStorage), false);

  // Allowlist guarantee: accidental extra credential fields are never serialized
  const secretCheckStorage = createMemoryStorage();
  resetSessionWriteCache(secretCheckStorage);
  const stateWithAccidentalSecrets = {
    ...createSampleState(),
    sshPassword: 'super-secret-password',
    privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----',
    token: 'ghp_secretTokenValue',
    credentials: { user: 'root', password: '123' },
  } as unknown as SessionStateInput;
  saveSessionState(stateWithAccidentalSecrets, secretCheckStorage);
  const rawWritten = secretCheckStorage.getItem(SESSION_STORAGE_KEY) ?? '';
  assert.equal(rawWritten.includes('super-secret-password'), false);
  assert.equal(rawWritten.includes('OPENSSH PRIVATE KEY'), false);
  assert.equal(rawWritten.includes('ghp_secretTokenValue'), false);
  assert.equal(rawWritten.includes('credentials'), false);
});

test('Session persistence saves and restores .txt extension, plaintext input, and converted output', () => {
  const storage = createMemoryStorage();
  const txtState = createSampleState({
    extension: '.txt',
    input: '&aWelcome <player>\n  Second line',
    output: '&aᴡᴇʟᴄᴏᴍᴇ <player>\n  ꜱᴇᴄᴏɴᴅ ʟɪɴᴇ',
    importedFilename: 'announcements.txt',
    exclusions: [{ id: 'ex-txt', pattern: 'Emerald', mode: 'exact', enabled: true }],
  });

  assert.equal(saveSessionState(txtState, storage), true);
  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.extension, '.txt');
  assert.equal(restored.input, '&aWelcome <player>\n  Second line');
  assert.equal(restored.output, '&aᴡᴇʟᴄᴏᴍᴇ <player>\n  ꜱᴇᴄᴏɴᴅ ʟɪɴᴇ');
  assert.equal(restored.importedFilename, 'announcements.txt');
  assert.equal(restored.exclusions[0].pattern, 'Emerald');
  assert.equal(restored.exclusions[0].negate, false);
});

test('Session persistence migrates v4 exclusion entries without negate field defaulting to false and preserves independent negate values', () => {
  const v4Storage = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: 4,
      input: 'title: "Hello Admin"',
      output: 'title: "ʜᴇʟʟᴏ Admin"',
      extension: '.yaml',
      exclusions: [
        { id: 'legacy-1', pattern: 'Admin', mode: 'exact', enabled: true },
        { id: 'legacy-2', pattern: '\\d+', mode: 'regex', enabled: false },
      ],
    }),
  });

  const migrated = loadSessionState(v4Storage);
  assert.ok(migrated);
  assert.equal(migrated.version, SESSION_STORAGE_VERSION);
  assert.deepEqual(migrated.exclusions, [
    { id: 'legacy-1', pattern: 'Admin', mode: 'exact', enabled: true, negate: false },
    { id: 'legacy-2', pattern: '\\d+', mode: 'regex', enabled: false, negate: false },
  ]);

  const independentNegateStorage = createMemoryStorage();
  saveSessionState(
    createSampleState({
      exclusions: [
        { id: 'n1', pattern: 'Admin', mode: 'exact', enabled: true, negate: true },
        { id: 'n2', pattern: 'VIP', mode: 'exact', enabled: true, negate: false },
      ],
    }),
    independentNegateStorage
  );

  const restored = loadSessionState(independentNegateStorage);
  assert.ok(restored);
  assert.equal(restored.exclusions[0].negate, true);
  assert.equal(restored.exclusions[1].negate, false);
});

test('Session persistence saves and restores .yml and .yaml extensions verbatim for the unified YAML selector', () => {
  const storage = createMemoryStorage();
  const ymlState = createSampleState({
    extension: '.yml',
    input: 'title: "&aWelcome <player>"\n',
    output: 'title: "&aᴡᴇʟᴄᴏᴍᴇ <player>"\n',
    importedFilename: 'config.yml',
    exclusions: [{ id: 'ex-yml', pattern: 'Welcome', mode: 'exact', enabled: true, negate: true }],
  });

  assert.equal(saveSessionState(ymlState, storage), true);
  const restoredYml = loadSessionState(storage);
  assert.ok(restoredYml);
  assert.equal(restoredYml.extension, '.yml');
  assert.equal(restoredYml.importedFilename, 'config.yml');
  assert.equal(restoredYml.input, 'title: "&aWelcome <player>"\n');
  assert.equal(restoredYml.output, 'title: "&aᴡᴇʟᴄᴏᴍᴇ <player>"\n');
  assert.equal(restoredYml.exclusions[0].negate, true);

  const yamlState = createSampleState({
    extension: '.yaml',
    input: 'title: "&aHello <player>"\n',
    output: 'title: "&aʜᴇʟʟᴏ <player>"\n',
    importedFilename: 'config.yaml',
  });
  assert.equal(saveSessionState(yamlState, storage), true);
  const restoredYaml = loadSessionState(storage);
  assert.ok(restoredYaml);
  assert.equal(restoredYaml.extension, '.yaml');
  assert.equal(restoredYaml.importedFilename, 'config.yaml');
});

test('Session persistence migrates v5 schema to v6 defaulting fieldNameExclusions to []', () => {
  const v5Storage = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: 5,
      input: '{"raw": "hello"}',
      output: '{"raw": "ʜᴇʟʟᴏ"}',
      extension: '.json',
      exclusions: [{ id: 'e1', pattern: 'hello', mode: 'exact', enabled: true, negate: false }],
      presets: [
        {
          id: 'p1',
          name: 'Legacy Preset',
          mode: 'smallCaps',
          rules: { ...DEFAULT_PROTECTION_RULES },
          exclusions: [],
          keyPathFilter: { mode: 'exclude', rules: [] },
        },
      ],
    }),
  });

  const migrated = loadSessionState(v5Storage);
  assert.ok(migrated);
  assert.equal(migrated.version, 6);
  assert.equal(migrated.version, SESSION_STORAGE_VERSION);
  assert.deepEqual(migrated.fieldNameExclusions, []);
  assert.deepEqual(migrated.presets[0].fieldNameExclusions, []);
});
