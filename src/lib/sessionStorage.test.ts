import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROTECTION_RULES } from '../conversion/types';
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

test('Session persistence saves and restores all editor state, settings, and exclusions', () => {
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
});

test('Malformed JSON, outdated schema version, malformed exclusions, removed extensions, and throwing storage recover safely', () => {
  // Malformed JSON
  const malformed = createMemoryStorage({ [SESSION_STORAGE_KEY]: '{not valid json' });
  assert.equal(loadSessionState(malformed), null);

  // Outdated schema versions
  const outdatedV0 = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({ version: 0, input: 'old' }),
  });
  assert.equal(loadSessionState(outdatedV0), null);

  const outdatedV1 = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({ version: 1, input: 'old' }),
  });
  assert.equal(loadSessionState(outdatedV1), null);

  // Removed .ini extension, invalid font size, partial rules, and mixed valid/malformed exclusions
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
        importedFilename: null,
      },
      throwingStorage
    ),
    false
  );
});
