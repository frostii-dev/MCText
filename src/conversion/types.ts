export type FileExtension = '.json' | '.yaml' | '.yml' | '.properties' | '.txt';

export type ConfigFormat = 'json' | 'yaml' | 'properties' | 'txt';

export type MonacoLanguage = 'json' | 'yaml' | 'ini' | 'plaintext';

export type TransformMode =
  | 'smallCaps'
  | 'uppercase'
  | 'lowercase'
  | 'titleCase';

export interface ProtectionRules {
  colorCodes: boolean;
  angleBrackets: boolean;
  curlyBraces: boolean;
  percentPlaceholders: boolean;
  squareBrackets: boolean;
  hexColors: boolean;
}

export type ProtectionRuleKey = keyof ProtectionRules;

export interface RuleMetadata {
  key: ProtectionRuleKey;
  label: string;
  syntax?: string;
  description: string;
  examples: string;
}

export const RULE_METADATA: RuleMetadata[] = [
  {
    key: 'colorCodes',
    label: 'Minecraft Color Codes',
    syntax: '& / §',
    description: 'Preserves legacy &/§ formatting codes and hex sequences like &#FF5500 and §x§F§F…',
    examples: '&a &l &r §c §x…',
  },
  {
    key: 'angleBrackets',
    label: 'Angle Brackets',
    syntax: '<>',
    description: 'Preserves MiniMessage tags and angle-bracket placeholders with their contents.',
    examples: '<player> <server_name>',
  },
  {
    key: 'curlyBraces',
    label: 'Curly Braces',
    syntax: '{}',
    description: 'Preserves brace-enclosed variables and template placeholders.',
    examples: '{player} {username}',
  },
  {
    key: 'percentPlaceholders',
    label: 'Percentage Placeholders',
    syntax: '%%',
    description: 'Preserves PlaceholderAPI-style percentage tokens.',
    examples: '%player% %vault_prefix%',
  },
  {
    key: 'squareBrackets',
    label: 'Square Brackets',
    syntax: '[]',
    description: 'Preserves bracketed placeholders and tags.',
    examples: '[player] [server]',
  },
  {
    key: 'hexColors',
    label: 'Hexadecimal Color Codes',
    syntax: '# / 0x',
    description: 'Preserves prefixed (#FFFFFF, 0xFFFFFF) and naked 6-digit hex color values.',
    examples: '#FF0000 0xFFFFFF 123ABC',
  },
];

export const DEFAULT_PROTECTION_RULES: ProtectionRules = {
  colorCodes: true,
  angleBrackets: true,
  curlyBraces: true,
  percentPlaceholders: true,
  squareBrackets: true,
  hexColors: true,
};

export interface TransformModeMetadata {
  value: TransformMode;
  label: string;
  description: string;
  preview: string;
}

export const TRANSFORM_MODES: TransformModeMetadata[] = [
  {
    value: 'smallCaps',
    label: 'Small Caps',
    description: 'Converts letters to Minecraft-friendly Unicode small caps.',
    preview: 'ʜᴇʟʟᴏ ᴡᴏʀʟᴅ',
  },
  {
    value: 'uppercase',
    label: 'Uppercase',
    description: 'Converts unprotected letters to uppercase.',
    preview: 'HELLO WORLD',
  },
  {
    value: 'lowercase',
    label: 'Lowercase',
    description: 'Converts unprotected letters to lowercase.',
    preview: 'hello world',
  },
  {
    value: 'titleCase',
    label: 'Title Case',
    description: 'Capitalizes the first letter of each word.',
    preview: 'Hello World',
  },
];

export type ExclusionMatchMode = 'exact' | 'regex';

export interface ExclusionRule {
  id: string;
  pattern: string;
  mode: ExclusionMatchMode;
  enabled: boolean;
  negate?: boolean;
}

export interface FieldNameExclusion {
  id: string;
  pattern: string;
  mode: ExclusionMatchMode;
  enabled: boolean;
}

export type KeyPathFilterMode = 'exclude' | 'include';

export interface KeyPathRule {
  id: string;
  pattern: string;
  enabled: boolean;
}

export interface KeyPathFilterConfig {
  mode: KeyPathFilterMode;
  rules: KeyPathRule[];
}

export const DEFAULT_KEY_PATH_FILTER: KeyPathFilterConfig = {
  mode: 'exclude',
  rules: [],
};

export interface ConversionPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  mode: TransformMode;
  rules: ProtectionRules;
  exclusions: ExclusionRule[];
  keyPathFilter: KeyPathFilterConfig;
  fieldNameExclusions: FieldNameExclusion[];
}

export interface ConversionOptions {
  rules: ProtectionRules;
  mode: TransformMode;
  exclusions?: ExclusionRule[];
  keyPathFilter?: KeyPathFilterConfig;
}

export interface ConversionError {
  message: string;
  line?: number;
  column?: number;
}

export interface ConversionStats {
  stringsScanned: number;
  stringsConverted: number;
  protectedTokens: number;
  stringsSkippedByPath?: number;
}

export interface ConversionResult {
  ok: boolean;
  output: string;
  error: ConversionError | null;
  stats: ConversionStats;
}

export const EMPTY_STATS: ConversionStats = {
  stringsScanned: 0,
  stringsConverted: 0,
  protectedTokens: 0,
};

export const FORMAT_MONACO_LANGUAGE: Record<ConfigFormat, MonacoLanguage> = {
  json: 'json',
  yaml: 'yaml',
  properties: 'ini',
  txt: 'plaintext',
};

const EXTENSION_TO_FORMAT: Record<FileExtension, ConfigFormat> = {
  '.json': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.properties': 'properties',
  '.txt': 'txt',
};

/**
 * Normalizes a supported file extension to its canonical internal format identifier.
 */
export function normalizeFormat(extension: string): ConfigFormat | null {
  const normalized = extension.trim().toLowerCase() as FileExtension;
  return EXTENSION_TO_FORMAT[normalized] ?? null;
}

export const FILE_EXTENSION_OPTIONS: Array<{
  value: FileExtension;
  label: string;
  format: ConfigFormat;
  language: MonacoLanguage;
  defaultFilename: string;
}> = [
  {
    value: '.json',
    label: '.json',
    format: 'json',
    language: FORMAT_MONACO_LANGUAGE.json,
    defaultFilename: 'config.converted.json',
  },
  {
    value: '.yaml',
    label: '.yaml',
    format: 'yaml',
    language: FORMAT_MONACO_LANGUAGE.yaml,
    defaultFilename: 'config.converted.yaml',
  },
  {
    value: '.yml',
    label: '.yml',
    format: 'yaml',
    language: FORMAT_MONACO_LANGUAGE.yaml,
    defaultFilename: 'config.converted.yml',
  },
  {
    value: '.properties',
    label: '.properties',
    format: 'properties',
    language: FORMAT_MONACO_LANGUAGE.properties,
    defaultFilename: 'server.converted.properties',
  },
  {
    value: '.txt',
    label: '.txt',
    format: 'txt',
    language: FORMAT_MONACO_LANGUAGE.txt,
    defaultFilename: 'text.converted.txt',
  },
];

export const FILE_EXTENSION_SELECTOR_OPTIONS: Array<{
  value: FileExtension;
  label: string;
  format: ConfigFormat;
}> = [
  {
    value: '.json',
    label: 'JSON (.json)',
    format: 'json',
  },
  {
    value: '.yaml',
    label: 'YAML (.yaml, .yml)',
    format: 'yaml',
  },
  {
    value: '.properties',
    label: 'Properties (.properties)',
    format: 'properties',
  },
  {
    value: '.txt',
    label: 'Plain Text (.txt)',
    format: 'txt',
  },
];
