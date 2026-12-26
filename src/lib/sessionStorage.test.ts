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

test('Session persistence saves and restores all editor state and settings', () => {
  const storage = createMemoryStorage();

  const saved = saveSessionState(
    {
      input: '{"msg": "Hello <player>"}',
      output: '{"msg": "ʜᴇʟʟᴏ <player>"}',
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
      importedFilename: 'messages.json',
    },
    storage
  );

  assert.equal(saved, true);

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.version, SESSION_STORAGE_VERSION);
  assert.equal(restored.input, '{"msg": "Hello <player>"}');
  assert.equal(restored.output, '{"msg": "ʜᴇʟʟᴏ <player>"}');
  assert.equal(restored.extension, '.json');
  assert.equal(restored.autoConvert, false);
  assert.equal(restored.wrapText, true);
  assert.equal(restored.fontSize, 16);
  assert.equal(restored.rules.percentPlaceholders, false);
  assert.equal(restored.rules.hexColors, false);
  assert.equal(restored.rules.angleBrackets, true);
  assert.equal(restored.mode, 'uppercase');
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
      importedFilename: null,
    },
    storage
  );

  const restored = loadSessionState(storage);
  assert.ok(restored);
  assert.equal(restored.input, '');
  assert.equal(restored.output, '');
  assert.equal(restored.extension, '.properties');
});

test('Malformed JSON, outdated schema version, removed .ini extension, and throwing storage recover safely', () => {
  // Malformed JSON
  const malformed = createMemoryStorage({ [SESSION_STORAGE_KEY]: '{not valid json' });
  assert.equal(loadSessionState(malformed), null);

  // Outdated schema version
  const outdated = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({ version: 0, input: 'old' }),
  });
  assert.equal(loadSessionState(outdated), null);

  // Removed .ini extension & invalid font size / partial rules sanitize safely
  const legacyExt = createMemoryStorage({
    [SESSION_STORAGE_KEY]: JSON.stringify({
      version: SESSION_STORAGE_VERSION,
      input: 'a=b',
      output: 'a=ʙ',
      extension: '.ini',
      fontSize: 999,
      rules: { colorCodes: false },
    }),
  });
  const sanitized = loadSessionState(legacyExt);
  assert.ok(sanitized);
  assert.equal(sanitized.extension, '.yaml');
  assert.equal(sanitized.fontSize, 13);
  assert.equal(sanitized.rules.colorCodes, false);
  assert.equal(sanitized.rules.angleBrackets, true);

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
        importedFilename: null,
      },
      throwingStorage
    ),
    false
  );
});
