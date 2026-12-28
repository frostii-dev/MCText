# MCText

A client-side text conversion editor for Minecraft server configuration and plaintext files.

MCText displays **Original Input** and read-only **Converted Output** editors side by side using Monaco Editor. You can transform player-facing text (for example, into Minecraft-friendly Unicode Small Caps or casing variants) while preserving configuration keys, comments, file structure, non-string values, color codes, placeholders, hex colors, and custom exclusions.

## Table of Contents

- [Features](#features)
- [Supported File Formats](#supported-file-formats)
- [Conversion Rules](#conversion-rules)
  - [Eligible Content by Format](#eligible-content-by-format)
  - [Transform Modes](#transform-modes)
  - [Built-in Protection Rules](#built-in-protection-rules)
  - [How Protection Works](#how-protection-works)
  - [Custom Excluded Strings](#custom-excluded-strings)
  - [Negate Expression](#negate-expression)
  - [Invalid and Unsafe Regex Handling](#invalid-and-unsafe-regex-handling)
- [Installation and Usage](#installation-and-usage)
- [Technology Stack](#technology-stack)
- [Branding and Icon Assets](#branding-and-icon-assets)
- [Project Structure](#project-structure)
- [Privacy and Data Handling](#privacy-and-data-handling)
- [License](#license)

## Features

- **JSON support (`.json`)**: Converts string values only using non-destructive span edits, preserving key order, indentation, numbers, booleans, and `null`.
- **YAML support (`.yaml` and `.yml`)**: Converts scalar string values using AST manipulation while preserving comments, formatting, line endings, and non-string values. Both extensions share one YAML implementation and appear as a single **`YAML (.yaml, .yml)`** option in the selector.
- **Java Properties support (`.properties`)**: Converts property values while preserving comments (`#` and `!`), escaped separators, `\uXXXX` escapes, multi-line backslash continuations, and single-line non-string literals.
- **Plaintext support (`.txt`)**: Converts the entire document while preserving line breaks, whitespace, indentation, built-in protected syntax, and custom exclusions.
- **Side-by-side Monaco editors**: Editable input pane on the left and read-only output pane on the right with syntax highlighting, optional synchronized scrolling, word wrap toggle, and configurable font size (`12`–`20` px).
- **Automatic and manual conversion**: Connected `Convert` / `Auto Convert` segmented control with debounced automatic conversion (`220ms`) and manual conversion via button or `Ctrl/Cmd + Enter`.
- **Configurable protected syntax rules**: Six independent toggles for Minecraft color codes, angle brackets, curly braces, percentage placeholders, square brackets, and hex colors.
- **Custom string exclusions**: Add literal (`Exact Match`) or JavaScript regular expression (`Regular Expression`) exclusion rules, toggle each rule independently, clear all entries, or quickly exclude selected editor text via the header button or `Ctrl/Cmd + Shift + E`.
- **Negate Expression**: Independent per-rule toggle on each exclusion entry to logically invert that single rule's match predicate.
- **Key-path filtering**: Exclude or include specific dot paths, wildcards (`*`, `**`), and array indices (`[0]`, `[*]`) for structured formats (`JSON`, `YAML`, `Properties`), with quick-pick path discovery.
- **Presets**: Built-in presets (`Default Safe`, `MiniMessage Strict`, `Messages Branch Only`) plus custom named presets capturing transform mode, protection rules, exclusions, and key-path filters.
- **Inline diff highlights & preview drawer**: Toggleable character/line diff highlights in the output editor and a collapsible in-game preview drawer (`Chat`, `Item Lore`, and `Server MOTD` views) with clickable jump-to-line navigation.
- **Session persistence**: Automatically saves and restores working state in browser `sessionStorage`.
- **Import, export, and clipboard**: File picker and drag-and-drop import (filename extension is authoritative even for `text/plain` or empty MIME types), one-click output copy to clipboard, and converted file download preserving the imported `.yaml` / `.yml` extension (defaulting new YAML files without an imported filename to `.yaml`).

## Supported File Formats

| Format | Extensions | Monaco Language |
| --- | --- | --- |
| JSON | `.json` | JSON |
| YAML | `.yaml`, `.yml` | YAML |
| Java Properties | `.properties` | INI |
| Plaintext | `.txt` | Plaintext |

The File Extension selector displays four unified options:

- `JSON (.json)`
- `YAML (.yaml, .yml)`
- `Properties (.properties)`
- `Plain Text (.txt)`

`.yaml` and `.yml` share the exact same YAML parser, conversion engine, validation, protection rules, exclusions, error reporting, session persistence, and Monaco `yaml` language mode. Importing a `.yml` or `.yaml` file keeps its original extension for export (for example, `messages.yml` downloads as `messages.converted.yml`). Newly created YAML content without an imported filename defaults to `.yaml`.

Unsupported extensions such as `.ini` are rejected on import.

## Conversion Rules

### Eligible Content by Format

- **JSON (`.json`)**: String values inside objects and arrays only. Keys, numbers, booleans, and `null` are never modified. Parsed with `jsonc-parser` so formatting outside modified string literals stays intact.
- **YAML (`.yaml`, `.yml`)**: Scalar string values only. Keys, comments, numbers, booleans, `null`, and trailing newline/line-ending styles are preserved via `yaml`'s AST document API (`parseDocument`).
- **Java Properties (`.properties`)**: Property values only (excluding pure single-line booleans, numbers, and `null` literals). Comments (`#`, `!`), escaped separators (`\=`, `\:`), `\uXXXX` sequences, and backslash continuations are preserved.
- **Plaintext (`.txt`)**: Entire document text is eligible for conversion while preserving line breaks, indentation, and whitespace. Key-path filtering does not apply to `.txt`.

### Transform Modes

- **Small Caps** (`smallCaps`): Converts unprotected letters to Minecraft-friendly Unicode small caps.
- **Uppercase** (`uppercase`): Converts unprotected letters to uppercase.
- **Lowercase** (`lowercase`): Converts unprotected letters to lowercase.
- **Title Case** (`titleCase`): Capitalizes the first letter of each unprotected word.

### Built-in Protection Rules

All six built-in rules are enabled by default and can be toggled individually in **Conversion Rules**:

| Rule | Syntax | Examples |
| --- | --- | --- |
| Minecraft Color Codes | `& / §` | `&a`, `&l`, `&r`, `§c`, `&#FF5500`, `§x§F§F§5§5§0§0` |
| Angle Brackets | `<>` | `<player>`, `<red>`, `<server_name>` |
| Curly Braces | `{}` | `{player}`, `{username}` |
| Percentage Placeholders | `%%` | `%player%`, `%vault_eco_balance%` |
| Square Brackets | `[]` | `[player]`, `[Server]` |
| Hexadecimal Color Codes | `# / 0x` | `#FFFFFF`, `0x00FF00`, `123ABC` |

Common 6-letter lowercase English words formed solely from hex letters (for example, `decade` and `facade`) remain eligible for conversion when the hex rule is enabled.

### How Protection Works

1. MCText scans each eligible string for enabled built-in protection spans and enabled custom exclusion spans.
2. Overlapping spans are merged while adjacent spans remain distinct.
3. Protected spans are replaced with collision-free Private Use Area sentinel tokens.
4. The selected text transform is applied **only** to unprotected plain-text segments.
5. Every sentinel token is restored to its exact original matched text.

### Custom Excluded Strings

- **Exact Match (`exact`)**: Case-sensitive literal substring matching protecting every non-overlapping occurrence.
- **Regular Expression (`regex`)**: Standard JavaScript regular expressions applied with internal global matching (`g`). The `u` flag is automatically added when Unicode property/code-point escapes (`\p{...}`, `\P{...}`, `\u{...}`) or astral characters are present.
- Matching is case-sensitive by default.
- Each rule can be independently enabled or disabled; disabled rules are inactive during conversion.

### Negate Expression

Each exclusion entry includes an independent **Negate Expression** toggle:

- **Off (default)**: Substrings matching the rule are excluded from conversion.
- **On**: That single rule's match predicate is logically inverted (the complement of its matched spans within the string is excluded from conversion).

Built-in protection rules and other exclusion rules are never inverted by another rule's toggle. Empty patterns, disabled rules, and invalid/unsafe regex entries remain inactive regardless of negation state.

### Invalid and Unsafe Regex Handling

- Regex patterns are validated before execution (`500`-character maximum length, syntax compilation check, and nested unbounded quantifier detection to guard against catastrophic backtracking / ReDoS such as `(a+)+`).
- Regex matching is capped at `5000` matches per string and safely advances past zero-width matches (including UTF-16 surrogate pairs).
- Invalid or unsafe regex entries display an inline error message (`role="alert"`), are skipped during conversion, and never fall back to literal text matching or full-string negation.

## Installation and Usage

This repository includes a `bun.lock` lockfile and standard npm-compatible scripts in `package.json`.

### 1. Clone the repository

```bash
git clone https://github.com/frostii-dev/MCText.git
cd MCText
```

### 2. Install dependencies

Using Bun (matching `bun.lock`):

```bash
bun install
```

Or using npm:

```bash
npm install
```

### 3. Run the development server

```bash
npm run dev
```

Or with Bun:

```bash
bun run dev
```

Starts Vite on port `3000` (`vite --port=3000 --host=0.0.0.0`). Because `vite.config.ts` sets `base: "/MCText/"`, open:

```text
http://localhost:3000/MCText/
```

### 4. Type-check and build for production

```bash
npm run lint
npm run build
```

Available scripts in `package.json`:

| Script | Command | Purpose |
| --- | --- | --- |
| `dev` | `vite --port=3000 --host=0.0.0.0` | Start local development server |
| `build` | `vite build` | Build production bundle into `dist/` |
| `preview` | `vite preview` | Preview the production build locally |
| `lint` | `tsc --noEmit` | Run TypeScript type checking |
| `clean` | `rm -rf dist server.js` | Remove build artifacts |
| `predeploy` | `bun run build` | Run production build before deployment |
| `deploy` | `gh-pages -d dist` | Publish `dist/` to GitHub Pages |

### 5. Run tests

`package.json` does not define a `test` script; tests use Node.js's built-in test runner (`node:test`) via `tsx` (listed in `devDependencies`):

```bash
npx tsx --test src/conversion/*.test.ts src/lib/*.test.ts
```

## Technology Stack

Verified dependencies used by MCText in `package.json`:

- **Framework & Language**: React (`react`, `react-dom` `^19.0.1`), TypeScript (`^7.0.2`)
- **Build Tool**: Vite (`^8.3.0`), `@vitejs/plugin-react` (`^6.1.1`)
- **Styling**: Tailwind CSS (`^4.3.3`, `@tailwindcss/vite` `^4.3.3`)
- **UI Primitives & Utilities**: Radix UI (`dialog`, `dropdown-menu`, `popover`, `switch`, `tooltip`, `slot`; custom `select` wrapper built on `@radix-ui/react-popover`), local UI wrapper components in `src/components/ui/`, `lucide-react` (`^0.546.0`), `sonner` (`^2.0.8`), `class-variance-authority`, `clsx`, `tailwind-merge`
- **Editors**: `monaco-editor` (`^0.58.0`), `@monaco-editor/react` (`^4.7.0`)
- **Parsing**: `jsonc-parser` (`^3.3.1`), `yaml` (`^2.9.1`), and a custom line/escape-preserving Java `.properties` parser
- **Testing & Deployment**: `tsx` (`^4.21.0`) with `node:test`, `gh-pages` (`^6.3.0`)

## Branding and Icon Assets

MCText uses an original geometric mark pairing dark charcoal (`#111114`) with vivid lime-green (`#a3e635`) configuration braces framing a text-conversion motif.

- `public/icon.svg`: High-resolution master SVG (`512×512` viewBox) with input bar, conversion arrow, and segmented output bars.
- `public/favicon.svg`: Small-size-optimized SVG (`64×64` viewBox, pixel-grid-aligned for `16×16`, `32×32`, and `48×48` legibility).
- `public/favicon-16x16.png`, `public/favicon-32x32.png`, `public/favicon-48x48.png`: Optical small-size PNG favicons.
- `public/favicon.ico`: Multi-resolution ICO bundling `16×16`, `32×32`, and `48×48` lossless PNG frames.
- `public/apple-touch-icon.png`: `180×180` opaque-background icon for iOS home screens.
- `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`: Application and maskable PWA icons.
- `public/site.webmanifest`: Web App Manifest referencing the icon suite and matching `#09090b` theme/background colors.
- `src/components/MCTextLogo.tsx`: Inline SVG brand mark rendered in the top toolbar to match the browser/app icon.

## Project Structure

```text
/
├── index.html                        # Entry HTML, metadata, favicons, manifest, Google Fonts links
├── public/                           # Static icon suite (SVG, PNG, ICO) and site.webmanifest
├── package.json                      # Scripts and dependencies
├── bun.lock                          # Lockfile
├── tsconfig.json                     # TypeScript configuration
├── vite.config.ts                    # Vite config (base "/MCText/", Tailwind, asset copy)
├── AGENTS.md                         # Internal technical reference
├── LICENSE                           # MIT License
└── src/
    ├── main.tsx                      # React entry point
    ├── App.tsx                       # App shell, dialogs, scroll sync, file import/export
    ├── index.css                     # Theme variables, Monaco scoped overrides, animations
    ├── hooks/
    │   └── useConversion.ts          # Conversion state, presets, key paths, session sync
    ├── conversion/
    │   ├── types.ts                  # Shared types, rules, transform modes, extension mappings
    │   ├── engine.ts                 # Format dispatcher & public exports
    │   ├── json.ts                   # Non-destructive JSON conversion
    │   ├── yaml.ts                   # AST-based YAML conversion (.yaml & .yml)
    │   ├── properties.ts             # Line/escape-preserving .properties conversion
    │   ├── plaintext.ts              # Full-document .txt conversion
    │   ├── protection.ts             # Built-in syntax & exclusion tokenization/restoration
    │   ├── exclusions.ts             # Exact, regex, negation, and ReDoS validation logic
    │   ├── keyPaths.ts               # Key-path glob matching and path extraction
    │   ├── transforms.ts             # Small Caps, Uppercase, Lowercase, Title Case
    │   ├── diff.ts                   # Character-level and line-level diff calculation
    │   ├── minecraftPreview.ts       # Chat, Item Lore, and Server MOTD preview extractors
    │   └── *.test.ts                 # Unit and regression tests
    ├── lib/
    │   ├── fileHandling.ts           # Extension detection, filename preservation, clipboard, download
    │   ├── monacoSetup.ts            # Local Monaco worker setup, theme, font & DPR relayout
    │   ├── presets.ts                # Built-in presets and snapshot helpers
    │   ├── samples.ts                # Built-in sample inputs for each format
    │   ├── sessionStorage.ts         # Versioned sessionStorage save/load/sanitization
    │   ├── sessionStorage.test.ts    # Session persistence and migration tests
    │   └── utils.ts                  # Tailwind class merge helper
    └── components/
        ├── Toolbar.tsx               # Top toolbar and shared active menu coordination
        ├── ConversionRules.tsx       # Transform mode switcher and protection rule toggles
        ├── ExcludedStringsPopover.tsx# Exact/regex exclusion & Negate Expression manager
        ├── KeyPathsPopover.tsx       # Include/Exclude key-path rules and discovered paths
        ├── MCTextLogo.tsx            # Inline geometric brand mark matching public/icon.svg
        ├── PresetsPopover.tsx        # Preset switcher and custom preset manager
        ├── FileExtensionSelector.tsx # Unified format dropdown
        ├── EditorControls.tsx        # Convert/Auto Convert toggle, Word Wrap, font size
        ├── EditorPanel.tsx           # Reusable input/output Monaco editor pane
        ├── MinecraftPreviewDrawer.tsx# Collapsible in-game preview drawer
        └── ui/                       # Radix-backed UI primitive wrappers
```

## Privacy and Data Handling

- **Local processing**: All file imports, parsing, text conversion, diff computation, and preview extraction run locally in your browser. MCText does not make backend API requests or upload configuration contents.
- **Monaco assets**: Monaco Editor and its workers (`editor.worker` and `json.worker`) are bundled locally via `vite` and `loader.config({ monaco })`.
- **Session persistence**: MCText stores working state strictly in browser `window.sessionStorage` under the key `mctext.session.v1` (with read migration from legacy key `mctext-session-v1`). It does not use `localStorage`.
  - **Stored fields (explicit allowlist)**: `input`, `output`, `extension`, `importedFilename`, `autoConvert`, `wrapText`, `fontSize`, `syncScroll`, `diffHighlights`, `previewOpen`, `previewMode`, `isDirty`, `stats`, `rules`, `mode`, `exclusions`, `keyPathFilter`, `presets`, and `activePresetId`.
  - **Lifetime**: `sessionStorage` normally persists across reloads within the same browser tab and is cleared when the tab or browser session closes. Clearing editors clears editor contents and stats while preserving preferences, rules, and exclusions.
  - Transient UI state (open dropdowns, popovers, dialogs, tooltips, and notifications) is not persisted.
- **External network requests**: `index.html` loads the `Inter` and `JetBrains Mono` web fonts from Google Fonts (`fonts.googleapis.com` and `fonts.gstatic.com`).

## License

This project is licensed under the **MIT License** (SPDX identifier: `MIT`). See the [LICENSE](./LICENSE) file for the full license text.

Copyright (c) 2026 MCText contributors.
