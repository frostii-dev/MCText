import {
  DEFAULT_KEY_PATH_FILTER,
  DEFAULT_PROTECTION_RULES,
  FILE_EXTENSION_OPTIONS,
  type ConversionPreset,
  type ExclusionMatchMode,
  type ExclusionRule,
  type FileExtension,
  type KeyPathFilterConfig,
  type KeyPathFilterMode,
  type KeyPathRule,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/types';

export const SESSION_STORAGE_KEY = 'mctext-session-v1';
export const SESSION_STORAGE_VERSION = 3;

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
export const VALID_FONT_SIZES: readonly number[] = [12, 13, 14, 15, 16, 18, 20];

export interface PersistedSessionState {
  version: typeof SESSION_STORAGE_VERSION;
  input: string;
  output: string;
  extension: FileExtension;
  autoConvert: boolean;
  wrapText: boolean;
  fontSize: number;
  rules: ProtectionRules;
  mode: TransformMode;
  exclusions: ExclusionRule[];
  keyPathFilter: KeyPathFilterConfig;
  presets: ConversionPreset[];
  activePresetId: string | null;
  previewOpen: boolean;
  importedFilename: string | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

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

function sanitizeExclusions(raw: unknown): ExclusionRule[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: ExclusionRule[] = [];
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
        : `excl-${i + 1}`;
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
      keyPathFilter: sanitizeKeyPathFilter(record.keyPathFilter),
    });
  }

  return out;
}

/**
 * Safely loads and validates persisted session state from sessionStorage.
 * Returns null if storage is unavailable, empty, malformed, or uses an outdated schema version.
 */
export function loadSessionState(storage?: StorageLike | null): PersistedSessionState | null {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!target) return null;

  try {
    const raw = target.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const data = parsed as Record<string, unknown>;
    if (data.version !== SESSION_STORAGE_VERSION) {
      return null;
    }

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

    return {
      version: SESSION_STORAGE_VERSION,
      input: typeof data.input === 'string' ? data.input : '',
      output: typeof data.output === 'string' ? data.output : '',
      extension,
      autoConvert: typeof data.autoConvert === 'boolean' ? data.autoConvert : true,
      wrapText: typeof data.wrapText === 'boolean' ? data.wrapText : false,
      fontSize,
      rules: sanitizeRules(data.rules),
      mode,
      exclusions: sanitizeExclusions(data.exclusions),
      keyPathFilter: sanitizeKeyPathFilter(data.keyPathFilter),
      presets: sanitizePresets(data.presets),
      activePresetId:
        typeof data.activePresetId === 'string' && data.activePresetId.length > 0
          ? data.activePresetId
          : null,
      previewOpen: typeof data.previewOpen === 'boolean' ? data.previewOpen : true,
      importedFilename:
        typeof data.importedFilename === 'string' && data.importedFilename.length > 0
          ? data.importedFilename
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * Safely writes session state to sessionStorage without throwing on quota or privacy errors.
 */
export function saveSessionState(
  state: Omit<PersistedSessionState, 'version'>,
  storage?: StorageLike | null
): boolean {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!target) return false;

  try {
    const payload: PersistedSessionState = {
      version: SESSION_STORAGE_VERSION,
      ...state,
    };
    target.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
