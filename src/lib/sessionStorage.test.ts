import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_KEY_PATH_FILTER, DEFAULT_PROTECTION_RULES } from '../conversion/types';
import {
  SESSION_STORAGE_KEY,
  SESSION_STORAGE_VERSION,
  loadSessionState,
  saveSessionState,
  type StorageLike,
} from './sessionStorage';

function createMemoryStorage(initial?: Record<string, string>): StorageLike {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('Session persistence saves and restores all editor state, exclusions, key paths, presets, and preview state', () => {
  const storage = createMemoryStorage();

  const saved = saveSessionState(
    {
      input: '{"msg": "Hello Minecraft Server <player>"}',
      output: '{"msg": "ʜᴇʟʟᴏ Minecraft Server <player>"}',
      extension: '.json',
      autoConvert: false,
      wrapText: true,
      fontSize: 16,
      rules: {
        ...DEFAULT_PROTECTION_RULES,
        percentPlaceholders: false,
        hexColors: false,
      },
      mode: 'uppercase',
      exclusions: [
        { id: 'ex-1', pattern: 'Minecraft Server', mode: 'exact', enabled: true },
        { id: 'ex-2', pattern: 'https?://\\S+', mode: 'regex', enabled: false },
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
          keyPathFilter: {
            mode: 'exclude',
            rules: [{ id: 'kp-p1', pattern: 'database.**', enabled: true }],
          },
        },
      ],
      activePresetId: 'custom-1',
      previewOpen: false,
      importedFilename: 'messages.json',
    },
    storage
  );

  assert.equal(saved, true);

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.version, SESSION_STORAGE_VERSION);
  assert.equal(restored.input, '{"msg": "Hello Minecraft Server <player>"}');
  assert.equal(restored.output, '{"msg": "ʜᴇʟʟᴏ Minecraft Server <player>"}');
  assert.equal(restored.extension, '.json');
  assert.equal(restored.autoConvert, false);
  assert.equal(restored.wrapText, true);
  assert.equal(restored.fontSize, 16);
  assert.equal(restored.rules.percentPlaceholders, false);
  assert.equal(restored.rules.hexColors, false);
  assert.equal(restored.rules.angleBrackets, true);
  assert.equal(restored.mode, 'uppercase');
  assert.deepEqual(restored.exclusions, [
    { id: 'ex-1', pattern: 'Minecraft Server', mode: 'exact', enabled: true },
    { id: 'ex-2', pattern: 'https?://\\S+', mode: 'regex', enabled: false },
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
  assert.equal(restored.presets[0].keyPathFilter.rules[0].pattern, 'database.**');
  assert.equal(restored.activePresetId, 'custom-1');
  assert.equal(restored.previewOpen, false);
  assert.equal(restored.importedFilename, 'messages.json');
});

test('Cleared empty editor state persists without reverting to null or sample data', () => {
  const storage = createMemoryStorage();
  saveSessionState(
    {
      input: '',
      output: '',
      extension: '.properties',
      autoConvert: true,
      wrapText: false,
      fontSize: 14,
      rules: { ...DEFAULT_PROTECTION_RULES },
      mode: 'smallCaps',
      exclusions: [{ id: 'ex-1', pattern: 'KeepMe', mode: 'exact', enabled: true }],
      keyPathFilter: { ...DEFAULT_KEY_PATH_FILTER, rules: [] },
      presets: [],
      activePresetId: null,
      previewOpen: true,
      importedFilename: null,
    },
    storage
  );

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.input, '');
  assert.equal(restored.output, '');
  assert.equal(restored.extension, '.properties');
  assert.equal(restored.exclusions.length, 1);
  assert.equal(restored.exclusions[0].pattern, 'KeepMe');
  assert.equal(restored.previewOpen, true);
});

test('Malformed JSON, outdated schema versions, malformed keyPaths/presets, and throwing storage recover safely', () => {
  // Malformed JSON
  const malformed = createMemoryStorage({ [SESSION_STORAGE_KEY]: '{not valid json' });
  assert.equal(loadSessionState(malformed), null);

  // Outdated schema versions (v0, v1, v2)
  for (const oldVersion of [0, 1, 2]) {
    const outdated = createMemoryStorage({
      [SESSION_STORAGE_KEY]: JSON.stringify({ version: oldVersion, input: 'old' }),
    });
    assert.equal(loadSessionState(outdated), null);
  }

  // Removed .ini extension, invalid font size, partial rules, and mixed valid/malformed exclusions/keyPaths/presets
  const legacyAndMixed = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: SESSION_STORAGE_VERSION,
      input: 'a=b',
      output: 'a=ʙ',
      extension: '.ini',
      fontSize: 999,
      rules: { colorCodes: false },
      exclusions: [
        null,
        'not-an-object',
        { id: 'bad1', pattern: 123, mode: 'exact', enabled: true },
        { id: 'bad2', pattern: 'ValidText', mode: 'unknown-mode', enabled: true },
        { id: '', pattern: 'ServerName', mode: 'exact', enabled: 'yes' },
        { id: 'good-regex', pattern: '\\b\\d{3,}\\b', mode: 'regex', enabled: false },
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
    }),
  });
  const sanitized = loadSessionState(legacyAndMixed);
  assert.ok(sanitized);
  assert.equal(sanitized.extension, '.yaml');
  assert.equal(sanitized.fontSize, 13);
  assert.equal(sanitized.rules.colorCodes, false);
  assert.equal(sanitized.rules.angleBrackets, true);
  assert.deepEqual(sanitized.exclusions, [
    { id: 'excl-5', pattern: 'ServerName', mode: 'exact', enabled: true },
    { id: 'good-regex', pattern: '\\b\\d{3,}\\b', mode: 'regex', enabled: false },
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
  assert.equal(
    saveSessionState(
      {
        input: 'x',
        output: 'x',
        extension: '.yaml',
        autoConvert: true,
        wrapText: false,
        fontSize: 13,
        rules: { ...DEFAULT_PROTECTION_RULES },
        mode: 'smallCaps',
        exclusions: [],
        keyPathFilter: { ...DEFAULT_KEY_PATH_FILTER, rules: [] },
        presets: [],
        activePresetId: null,
        previewOpen: true,
        importedFilename: null,
      },
      throwingStorage
    ),
    false
  );
});
