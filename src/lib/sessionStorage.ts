import {
  DEFAULT_KEY_PATH_FILTER,
  DEFAULT_PROTECTION_RULES,
  EMPTY_STATS,
  FILE_EXTENSION_OPTIONS,
  type ConversionPreset,
  type ConversionStats,
  type ExclusionMatchMode,
  type ExclusionRule,
  type FieldNameExclusion,
  type FileExtension,
  type KeyPathFilterConfig,
  type KeyPathFilterMode,
  type KeyPathRule,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/types';
import type { PreviewMode } from '../conversion/minecraftPreview';

export const SESSION_STORAGE_KEY = 'mctext.session.v1';
export const LEGACY_SESSION_STORAGE_KEYS = ['mctext-session-v1'] as const;
export const SESSION_STORAGE_VERSION = 6;
const MIN_MIGRATABLE_VERSION = 1;

export const VALID_EXTENSIONS: readonly FileExtension[] = FILE_EXTENSION_OPTIONS.map(
  (opt) => opt.value
);
export const VALID_MODES: readonly TransformMode[] = [
  'smallCaps',
  'uppercase',
  'lowercase',
  'titleCase',
];
export const VALID_EXCLUSION_MODES: readonly ExclusionMatchMode[] = ['exact', 'regex'];
export const VALID_KEY_PATH_MODES: readonly KeyPathFilterMode[] = ['exclude', 'include'];
export const VALID_PREVIEW_MODES: readonly PreviewMode[] = ['chat', 'lore', 'motd'];
export const VALID_FONT_SIZES: readonly number[] = [12, 13, 14, 15, 16, 18, 20];

export interface PersistedSessionState {
  version: typeof SESSION_STORAGE_VERSION;
  input: string;
  output: string;
  extension: FileExtension;
  autoConvert: boolean;
  wrapText: boolean;
  fontSize: number;
  syncScroll: boolean;
  diffHighlights: boolean;
  rules: ProtectionRules;
  mode: TransformMode;
  exclusions: ExclusionRule[];
  fieldNameExclusions: FieldNameExclusion[];
  keyPathFilter: KeyPathFilterConfig;
  presets: ConversionPreset[];
  activePresetId: string | null;
  previewOpen: boolean;
  previewMode: PreviewMode;
  importedFilename: string | null;
  isDirty: boolean;
  stats: ConversionStats | null;
}

export type SessionStateInput = Omit<PersistedSessionState, 'version'>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const lastSerializedByStorage = new WeakMap<StorageLike, string>();

function getDefaultSessionStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Accessing sessionStorage can throw in restricted browser contexts.
  }
  return null;
}

function sanitizeNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

function sanitizeStats(raw: unknown): ConversionStats | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  return {
    stringsScanned: sanitizeNonNegativeInt(obj.stringsScanned, 0),
    stringsConverted: sanitizeNonNegativeInt(obj.stringsConverted, 0),
    protectedTokens: sanitizeNonNegativeInt(obj.protectedTokens, 0),
    stringsSkippedByPath: sanitizeNonNegativeInt(obj.stringsSkippedByPath, 0),
  };
}

function sanitizeRules(raw: unknown): ProtectionRules {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PROTECTION_RULES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    colorCodes:
      typeof obj.colorCodes === 'boolean' ? obj.colorCodes : DEFAULT_PROTECTION_RULES.colorCodes,
    angleBrackets:
      typeof obj.angleBrackets === 'boolean'
        ? obj.angleBrackets
        : DEFAULT_PROTECTION_RULES.angleBrackets,
    curlyBraces:
      typeof obj.curlyBraces === 'boolean'
        ? obj.curlyBraces
        : DEFAULT_PROTECTION_RULES.curlyBraces,
    percentPlaceholders:
      typeof obj.percentPlaceholders === 'boolean'
        ? obj.percentPlaceholders
        : DEFAULT_PROTECTION_RULES.percentPlaceholders,
    squareBrackets:
      typeof obj.squareBrackets === 'boolean'
        ? obj.squareBrackets
        : DEFAULT_PROTECTION_RULES.squareBrackets,
    hexColors:
      typeof obj.hexColors === 'boolean' ? obj.hexColors : DEFAULT_PROTECTION_RULES.hexColors,
  };
}

function sanitizeExclusions(raw: unknown, allowLegacyFormat = false): ExclusionRule[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: ExclusionRule[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];

    // v1 migration: plain string exclusions map to exact-match rules.
    if (allowLegacyFormat && typeof item === 'string') {
      let id = `excl-${i + 1}`;
      while (seenIds.has(id)) {
        id = `${id}-${i + 1}`;
      }
      seenIds.add(id);
      sanitized.push({
        id,
        pattern: item,
        mode: 'exact',
        enabled: true,
        negate: false,
      });
      continue;
    }

    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const pattern =
      typeof record.pattern === 'string'
        ? record.pattern
        : allowLegacyFormat && typeof record.text === 'string'
          ? record.text
          : null;
    if (pattern === null) {
      continue;
    }

    let mode: ExclusionMatchMode | null = null;
    if (
      typeof record.mode === 'string' &&
      VALID_EXCLUSION_MODES.includes(record.mode as ExclusionMatchMode)
    ) {
      mode = record.mode as ExclusionMatchMode;
    } else if (allowLegacyFormat && typeof record.isRegex === 'boolean') {
      mode = record.isRegex ? 'regex' : 'exact';
    } else if (allowLegacyFormat && record.mode === undefined) {
      mode = 'exact';
    }

    if (!mode) {
      continue;
    }

    let id =
      typeof record.id === 'string' && record.id.trim().length > 0
        ? record.id
        : `excl-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    sanitized.push({
      id,
      pattern,
      mode,
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
      negate: typeof record.negate === 'boolean' ? record.negate : false,
    });
  }

  return sanitized;
}

function sanitizeFieldNameExclusions(raw: unknown): FieldNameExclusion[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: FieldNameExclusion[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const record = item as Record<string, unknown>;
    if (typeof record.pattern !== 'string') {
      continue;
    }

    if (
      typeof record.mode !== 'string' ||
      !VALID_EXCLUSION_MODES.includes(record.mode as ExclusionMatchMode)
    ) {
      continue;
    }

    let id =
      typeof record.id === 'string' && record.id.trim().length > 0
        ? record.id
        : `fne-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    sanitized.push({
      id,
      pattern: record.pattern,
      mode: record.mode as ExclusionMatchMode,
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
    });
  }

  return sanitized;
}

function sanitizeKeyPathFilter(raw: unknown): KeyPathFilterConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { mode: DEFAULT_KEY_PATH_FILTER.mode, rules: [] };
  }
  const record = raw as Record<string, unknown>;
  const mode: KeyPathFilterMode =
    typeof record.mode === 'string' &&
    VALID_KEY_PATH_MODES.includes(record.mode as KeyPathFilterMode)
      ? (record.mode as KeyPathFilterMode)
      : 'exclude';

  const rules: KeyPathRule[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(record.rules)) {
    for (let i = 0; i < record.rules.length; i++) {
      const item = record.rules[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const ruleObj = item as Record<string, unknown>;
      if (typeof ruleObj.pattern !== 'string') continue;

      let id =
        typeof ruleObj.id === 'string' && ruleObj.id.trim().length > 0
          ? ruleObj.id
          : `kp-${i + 1}`;
      while (seenIds.has(id)) {
        id = `${id}-${i + 1}`;
      }
      seenIds.add(id);

      rules.push({
        id,
        pattern: ruleObj.pattern,
        enabled: typeof ruleObj.enabled === 'boolean' ? ruleObj.enabled : true,
      });
    }
  }

  return { mode, rules };
}

function sanitizePresets(raw: unknown): ConversionPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: ConversionPreset[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== 'string' || record.name.trim().length === 0) continue;

    let id =
      typeof record.id === 'string' && record.id.trim().length > 0
        ? record.id
        : `preset-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    const mode: TransformMode =
      typeof record.mode === 'string' && VALID_MODES.includes(record.mode as TransformMode)
        ? (record.mode as TransformMode)
        : 'smallCaps';

    out.push({
      id,
      name: record.name.trim(),
      builtIn: false,
      mode,
      rules: sanitizeRules(record.rules),
      exclusions: sanitizeExclusions(record.exclusions),
      fieldNameExclusions: sanitizeFieldNameExclusions(record.fieldNameExclusions),
      keyPathFilter: sanitizeKeyPathFilter(record.keyPathFilter),
    });
  }

  return out;
}

/**
 * Explicit allowlist builder so only safe, non-sensitive editor/app fields are
 * ever persisted (never SFTP credentials, passwords, private keys, or tokens).
 */
export function buildPersistedPayload(state: SessionStateInput): PersistedSessionState {
  return {
    version: SESSION_STORAGE_VERSION,
    input: typeof state.input === 'string' ? state.input : '',
    output: typeof state.output === 'string' ? state.output : '',
    extension: VALID_EXTENSIONS.includes(state.extension) ? state.extension : '.yaml',
    autoConvert: typeof state.autoConvert === 'boolean' ? state.autoConvert : true,
    wrapText: typeof state.wrapText === 'boolean' ? state.wrapText : false,
    fontSize: VALID_FONT_SIZES.includes(state.fontSize) ? state.fontSize : 13,
    syncScroll: typeof state.syncScroll === 'boolean' ? state.syncScroll : true,
    diffHighlights: typeof state.diffHighlights === 'boolean' ? state.diffHighlights : true,
    rules: sanitizeRules(state.rules),
    mode: VALID_MODES.includes(state.mode) ? state.mode : 'smallCaps',
    exclusions: sanitizeExclusions(state.exclusions),
    fieldNameExclusions: sanitizeFieldNameExclusions(state.fieldNameExclusions),
    keyPathFilter: sanitizeKeyPathFilter(state.keyPathFilter),
    presets: sanitizePresets(state.presets),
    activePresetId:
      typeof state.activePresetId === 'string' && state.activePresetId.length > 0
        ? state.activePresetId
        : null,
    previewOpen: typeof state.previewOpen === 'boolean' ? state.previewOpen : true,
    previewMode: VALID_PREVIEW_MODES.includes(state.previewMode) ? state.previewMode : 'chat',
    importedFilename:
      typeof state.importedFilename === 'string' && state.importedFilename.length > 0
        ? state.importedFilename
        : null,
    isDirty: typeof state.isDirty === 'boolean' ? state.isDirty : false,
    stats: state.stats ? sanitizeStats(state.stats) : null,
  };
}

function readRawSessionPayload(target: StorageLike): string | null {
  const primary = target.getItem(SESSION_STORAGE_KEY);
  if (primary) return primary;

  for (const legacyKey of LEGACY_SESSION_STORAGE_KEYS) {
    const legacy = target.getItem(legacyKey);
    if (legacy) return legacy;
  }

  return null;
}

/**
 * Safely loads, migrates, and validates persisted session state from sessionStorage.
 * Migrates schema versions 1..5 forward to the current schema and returns null
 * if storage is unavailable, empty, malformed, or from an incompatible version.
 */
export function loadSessionState(storage?: StorageLike | null): PersistedSessionState | null {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!target) return null;

  try {
    const raw = readRawSessionPayload(target);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const data = parsed as Record<string, unknown>;
    if (
      typeof data.version !== 'number' ||
      !Number.isInteger(data.version) ||
      data.version < MIN_MIGRATABLE_VERSION ||
      data.version > SESSION_STORAGE_VERSION
    ) {
      return null;
    }

    const isLegacyVersion = data.version < SESSION_STORAGE_VERSION;

    const extension: FileExtension =
      typeof data.extension === 'string' &&
      VALID_EXTENSIONS.includes(data.extension as FileExtension)
        ? (data.extension as FileExtension)
        : '.yaml';

    const mode: TransformMode =
      typeof data.mode === 'string' && VALID_MODES.includes(data.mode as TransformMode)
        ? (data.mode as TransformMode)
        : 'smallCaps';

    const fontSize: number =
      typeof data.fontSize === 'number' && VALID_FONT_SIZES.includes(data.fontSize)
        ? data.fontSize
        : 13;

    const input = typeof data.input === 'string' ? data.input : '';
    const output = typeof data.output === 'string' ? data.output : '';

    return {
      version: SESSION_STORAGE_VERSION,
      input,
      output,
      extension,
      autoConvert: typeof data.autoConvert === 'boolean' ? data.autoConvert : true,
      wrapText: typeof data.wrapText === 'boolean' ? data.wrapText : false,
      fontSize,
      syncScroll: typeof data.syncScroll === 'boolean' ? data.syncScroll : true,
      diffHighlights: typeof data.diffHighlights === 'boolean' ? data.diffHighlights : true,
      rules: sanitizeRules(data.rules),
      mode,
      exclusions: sanitizeExclusions(data.exclusions, isLegacyVersion),
      fieldNameExclusions: sanitizeFieldNameExclusions(data.fieldNameExclusions),
      keyPathFilter: sanitizeKeyPathFilter(data.keyPathFilter),
      presets: sanitizePresets(data.presets),
      activePresetId:
        typeof data.activePresetId === 'string' && data.activePresetId.length > 0
          ? data.activePresetId
          : null,
      previewOpen: typeof data.previewOpen === 'boolean' ? data.previewOpen : true,
      previewMode:
        typeof data.previewMode === 'string' &&
        VALID_PREVIEW_MODES.includes(data.previewMode as PreviewMode)
          ? (data.previewMode as PreviewMode)
          : 'chat',
      importedFilename:
        typeof data.importedFilename === 'string' && data.importedFilename.length > 0
          ? data.importedFilename
          : null,
      isDirty: typeof data.isDirty === 'boolean' ? data.isDirty : false,
      stats:
        data.stats !== undefined
          ? sanitizeStats(data.stats)
          : input.length === 0
            ? { ...EMPTY_STATS }
            : null,
    };
  } catch {
    return null;
  }
}

/**
 * Safely writes session state to sessionStorage without throwing on quota or privacy errors.
 * Deduplicates identical consecutive writes to avoid unnecessary storage churn.
 */
export function saveSessionState(
  state: SessionStateInput,
  storage?: StorageLike | null
): boolean {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!target) return false;

  try {
    const payload = buildPersistedPayload(state);
    const serialized = JSON.stringify(payload);
    if (
      lastSerializedByStorage.get(target) === serialized &&
      target.getItem(SESSION_STORAGE_KEY) === serialized
    ) {
      return true;
    }
    target.setItem(SESSION_STORAGE_KEY, serialized);
    lastSerializedByStorage.set(target, serialized);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resets last-write memoization for a storage instance (useful in unit tests).
 */
export function resetSessionWriteCache(storage?: StorageLike | null): void {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (target) {
    lastSerializedByStorage.delete(target);
  }
}
