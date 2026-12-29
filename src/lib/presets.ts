import {
  DEFAULT_KEY_PATH_FILTER,
  DEFAULT_PROTECTION_RULES,
  type ConversionPreset,
  type ExclusionRule,
  type FieldNameExclusion,
  type KeyPathFilterConfig,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/types';

export const BUILT_IN_PRESETS: ConversionPreset[] = [
  {
    id: 'builtin-default-safe',
    name: 'Default Safe',
    builtIn: true,
    mode: 'smallCaps',
    rules: { ...DEFAULT_PROTECTION_RULES },
    exclusions: [],
    keyPathFilter: { mode: 'exclude', rules: [] },
    fieldNameExclusions: [],
  },
  {
    id: 'builtin-minimessage-strict',
    name: 'MiniMessage Strict',
    builtIn: true,
    mode: 'smallCaps',
    rules: {
      colorCodes: true,
      angleBrackets: true,
      curlyBraces: false,
      percentPlaceholders: true,
      squareBrackets: false,
      hexColors: true,
    },
    exclusions: [],
    keyPathFilter: { mode: 'exclude', rules: [] },
    fieldNameExclusions: [],
  },
  {
    id: 'builtin-messages-only',
    name: 'Messages Branch Only',
    builtIn: true,
    mode: 'smallCaps',
    rules: { ...DEFAULT_PROTECTION_RULES },
    exclusions: [],
    keyPathFilter: {
      mode: 'include',
      rules: [
        { id: 'builtin-kp-1', pattern: 'messages.**', enabled: true },
        { id: 'builtin-kp-2', pattern: 'motd**', enabled: true },
      ],
    },
    fieldNameExclusions: [],
  },
];

export function cloneKeyPathFilter(filter: KeyPathFilterConfig): KeyPathFilterConfig {
  return {
    mode: filter.mode,
    rules: filter.rules.map((r) => ({ ...r })),
  };
}

export function cloneExclusions(exclusions: ExclusionRule[]): ExclusionRule[] {
  return exclusions.map((e) => ({ ...e, negate: Boolean(e.negate) }));
}

export function cloneFieldNameExclusions(
  entries: readonly FieldNameExclusion[]
): FieldNameExclusion[] {
  return entries.map((e) => ({
    id: e.id,
    pattern: e.pattern,
    mode: e.mode,
    enabled: e.enabled,
  }));
}

export function clonePresetSnapshot(preset: ConversionPreset): {
  mode: TransformMode;
  rules: ProtectionRules;
  exclusions: ExclusionRule[];
  keyPathFilter: KeyPathFilterConfig;
  fieldNameExclusions: FieldNameExclusion[];
} {
  return {
    mode: preset.mode,
    rules: { ...preset.rules },
    exclusions: cloneExclusions(preset.exclusions),
    keyPathFilter: cloneKeyPathFilter(preset.keyPathFilter ?? DEFAULT_KEY_PATH_FILTER),
    fieldNameExclusions: cloneFieldNameExclusions(preset.fieldNameExclusions ?? []),
  };
}

function stableRulesEqual(a: ProtectionRules, b: ProtectionRules): boolean {
  return (
    a.colorCodes === b.colorCodes &&
    a.angleBrackets === b.angleBrackets &&
    a.curlyBraces === b.curlyBraces &&
    a.percentPlaceholders === b.percentPlaceholders &&
    a.squareBrackets === b.squareBrackets &&
    a.hexColors === b.hexColors
  );
}

function stableExclusionsEqual(a: ExclusionRule[], b: ExclusionRule[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].pattern !== b[i].pattern ||
      a[i].mode !== b[i].mode ||
      a[i].enabled !== b[i].enabled ||
      Boolean(a[i].negate) !== Boolean(b[i].negate)
    ) {
      return false;
    }
  }
  return true;
}

function stableKeyPathFilterEqual(a: KeyPathFilterConfig, b: KeyPathFilterConfig): boolean {
  if (a.mode !== b.mode || a.rules.length !== b.rules.length) return false;
  for (let i = 0; i < a.rules.length; i++) {
    if (a.rules[i].pattern !== b.rules[i].pattern || a.rules[i].enabled !== b.rules[i].enabled) {
      return false;
    }
  }
  return true;
}

function stableFieldNameExclusionsEqual(
  a: readonly FieldNameExclusion[],
  b: readonly FieldNameExclusion[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].pattern !== b[i].pattern ||
      a[i].mode !== b[i].mode ||
      a[i].enabled !== b[i].enabled
    ) {
      return false;
    }
  }
  return true;
}

export function doesStateMatchPreset(
  state: {
    mode: TransformMode;
    rules: ProtectionRules;
    exclusions: ExclusionRule[];
    keyPathFilter: KeyPathFilterConfig;
    fieldNameExclusions: FieldNameExclusion[];
  },
  preset: ConversionPreset
): boolean {
  return (
    state.mode === preset.mode &&
    stableRulesEqual(state.rules, preset.rules) &&
    stableExclusionsEqual(state.exclusions, preset.exclusions) &&
    stableKeyPathFilterEqual(state.keyPathFilter, preset.keyPathFilter) &&
    stableFieldNameExclusionsEqual(
      state.fieldNameExclusions,
      preset.fieldNameExclusions ?? []
    )
  );
}
