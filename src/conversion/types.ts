export type FileExtension = '.json' | '.yml' | '.yaml' | '.properties';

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

export interface ConversionOptions {
  rules: ProtectionRules;
  mode: TransformMode;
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

export const FILE_EXTENSION_OPTIONS: Array<{
  value: FileExtension;
  label: string;
  language: 'json' | 'yaml' | 'ini';
  defaultFilename: string;
}> = [
  { value: '.json', label: '.json', language: 'json', defaultFilename: 'config.converted.json' },
  { value: '.yml', label: '.yml', language: 'yaml', defaultFilename: 'config.converted.yml' },
  { value: '.yaml', label: '.yaml', language: 'yaml', defaultFilename: 'config.converted.yaml' },
  {
    value: '.properties',
    label: '.properties',
    language: 'ini',
    defaultFilename: 'server.converted.properties',
  },
];
