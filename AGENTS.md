# AGENTS.md

Primary technical reference and development guide for **MC Text**.

---

## 1. Project Overview

**MC Text** is a client-side Minecraft server configuration text conversion editor. It presents side-by-side Monaco editors so server administrators and plugin developers can convert plain-text player-facing messages (e.g., to Unicode Small Caps or casing variants) while keeping configuration keys, comments, YAML/JSON/Properties syntax, color codes, placeholders, hex codes, and custom exclusions intact.

### Technology Stack & Dependencies

- **Runtime & UI**: React 19, TypeScript, Vite 8 (`base: "/MCText/"`)
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`, `@import "tailwindcss";` in `src/index.css`) with custom CSS tokens and animations
- **Editors**: `monaco-editor` + `@monaco-editor/react` (with dedicated `editor.worker` and `json.worker`)
- **Format Parsers**:
  - `jsonc-parser` (non-destructive span edits via `parseTree` + `applyEdits`)
  - `yaml` (comment- and style-preserving AST document manipulation via `parseDocument`)
  - Custom line/escape/continuation-preserving Java `.properties` parser (`src/conversion/properties.ts`)
- **UI Primitives & Feedback**: Radix UI (`dialog`, `dropdown-menu`, `popover`, `switch`, `tooltip`, `slot`; `src/components/ui/select.tsx` is built on `@radix-ui/react-popover` + ARIA listbox), `lucide-react`, `sonner`, `class-variance-authority`, `clsx`, `tailwind-merge`
- **Tests**: Node.js built-in test runner (`node:test` + `node:assert/strict`) executed with `tsx`

### Supported File Formats

MC Text supports **only** these five extensions (normalized internally via `normalizeFormat` in `src/conversion/types.ts`):

- `.json` → format `json` → Monaco language `json`
- `.yaml` → format `yaml` → Monaco language `yaml`
- `.yml` → format `yaml` → Monaco language `yaml` (equivalent alias sharing the same YAML parser and engine)
- `.properties` → format `properties` → Monaco language `ini`
- `.txt` → format `txt` → Monaco language `plaintext`

In the File Extension dropdown (`FILE_EXTENSION_SELECTOR_OPTIONS`), `.yaml` and `.yml` are unified under a single **`YAML (.yaml, .yml)`** option while preserving the original imported extension on export (`.yaml` default for new files without an imported filename).

`.ini` is explicitly unsupported and rejected on upload/session restore.

---

## 2. Architecture

### Directory Structure

```text
/
├── index.html                        # Entry HTML, Google Fonts (Inter + JetBrains Mono), favicons, manifest, dark root class
├── public/                           # Master & small-size icon assets (SVG, PNG, ICO) + site.webmanifest
├── package.json                      # Scripts (dev, build, lint, deploy) and dependencies
├── tsconfig.json                     # TypeScript compiler configuration (noEmit, bundler resolution)
├── vite.config.ts                    # Vite config (base "/MCText/", Tailwind, asset copy, HMR control)
└── src/
    ├── main.tsx                      # React root mount
    ├── App.tsx                       # Top-level shell, dialogs, scroll sync, keyboard shortcut, file I/O
    ├── index.css                     # Theme variables, Monaco scoped overrides, widget & animation rules
    ├── hooks/
    │   └── useConversion.ts          # Stateful conversion orchestration, presets, key paths, session sync
    ├── conversion/
    │   ├── types.ts                  # Shared types, rule metadata, transform modes, extension mappings
    │   ├── engine.ts                 # Format dispatcher (`convertByFormat`, `convertConfig`) & public exports
    │   ├── json.ts                   # Non-destructive JSON conversion
    │   ├── yaml.ts                   # Comment-preserving YAML conversion
    │   ├── properties.ts             # Line/escape-preserving Java .properties conversion
    │   ├── plaintext.ts              # Full-document plaintext (.txt) conversion via shared pipeline
    │   ├── protection.ts             # Built-in syntax + exclusion span tokenization & restoration
    │   ├── exclusions.ts             # Exact & regex exclusion matching + ReDoS safety validation
    │   ├── fieldNameExclusions.ts    # Exact & non-global regex immediate key-name exclusion matchers
    │   ├── keyPaths.ts               # Key-path glob matching (`*`, `**`, `[0]`, `[*]`) & discovery
    │   ├── transforms.ts             # Small Caps, Uppercase, Lowercase, Title Case transforms
    │   ├── diff.ts                   # UTF-16 span & line-aligned diff computation for output highlights
    │   ├── minecraftPreview.ts       # Chat, Item Lore & Server MOTD preview extractors + line numbers
    │   ├── diff.test.ts              # Diff span accuracy & UTF-16 column unit tests
    │   ├── engine.test.ts            # Core conversion, protection, and format regression tests
    │   ├── exclusions.test.ts        # Exact/regex exclusion & ReDoS validation tests
    │   ├── fieldNameExclusions.test.ts # Field-name exclusion, no-g-flag, subtree & precedence tests
    │   ├── keyPaths.test.ts          # Key-path filtering & AST path discovery tests
    │   ├── plaintext.test.ts         # Plaintext (.txt) conversion, exclusions, and file I/O tests
    │   └── minecraftPreview.test.ts  # Chat, Item Lore, MOTD & line-mapping tests
    ├── lib/
    │   ├── fileHandling.ts           # Extension detection, clipboard copy, Blob download
    │   ├── monacoSetup.ts            # Global Monaco theme, workers, font & DPR relayout hooks
    │   ├── presets.ts                # Built-in presets, deep snapshot cloning, equality checks
    │   ├── samples.ts                # Sample `.yaml`, `.json`, `.properties`, and `.txt` inputs
    │   ├── sessionStorage.ts         # Versioned `sessionStorage` load/save and sanitization
    │   ├── sessionStorage.test.ts    # Session persistence & recovery tests
    │   └── utils.ts                  # `cn()` Tailwind class merge helper
    └── components/
        ├── Toolbar.tsx               # Single-row desktop toolbar housing actions, rules, presets, format
        ├── ConversionRules.tsx       # Transform mode switcher & 6 protection rule toggles
        ├── ExcludedStringsPopover.tsx# Exact & regex string exclusion manager
        ├── KeyPathsPopover.tsx       # Include/Exclude key-path rules, quick-pick chips & Field Names exclusions
        ├── MCTextLogo.tsx            # Inline SVG brand mark matching `public/icon.svg`
        ├── PresetsPopover.tsx        # Built-in & custom preset switcher and snapshot saver
        ├── FileExtensionSelector.tsx # `JSON (.json)` / `YAML (.yaml, .yml)` / `Properties (.properties)` / `Plain Text (.txt)` selector
        ├── EditorControls.tsx        # Segmented `[Convert | Auto Convert]` group, Wrap toggle, font size
        ├── EditorPanel.tsx           # Reusable Monaco pane (editable input / read-only output + preview)
        ├── EditorContextMenu.tsx     # Hand-rolled sharp-cornered custom Monaco right-click context menu
        ├── MinecraftPreviewDrawer.tsx# Collapsible in-game Minecraft chat preview drawer
        └── ui/                       # Radix-backed UI primitives (`button`, `dialog`, `dropdown-menu`, `popover`, `select`, `sonner`, `switch`, `tooltip`)
```

### Main Components & Data Flow

- **`useConversion` (`src/hooks/useConversion.ts`)**: Holds `input`, `output`, `extension`, `rules`, `mode`, `exclusions`, `fieldNameExclusions`, `keyPathFilter`, `customPresets`, `activePresetId`, `previewOpen`, `syncScroll`, `diffHighlights`, `autoConvert`, `wrapText`, `fontSize`, `error`, `stats`, and `isDirty`, plus `quickExcludeText` for single-click/shortcut selection exclusion.
  - Runs `convertByFormat` synchronously on initial state restore when `autoConvert` is enabled, and debounces re-conversion (`220ms`) on subsequent edits when `autoConvert` is `true`.
  - Derives `availableKeyPaths` from `(input, format)` via `extractConfigKeyPaths`.
  - Computes `allPresets` (`BUILT_IN_PRESETS` + persisted `customPresets`) and `isPresetModified` via `doesStateMatchPreset`.
- **`Toolbar` (`src/components/Toolbar.tsx`)**: Groups brand mark, `Copy`, `Download`, `Clear`, `ConversionRules`, `ExcludedStringsPopover`, `KeyPathsPopover`, `PresetsPopover`, `FileExtensionSelector`, and `EditorControls`. Manages a single centralized `activeMenu` (`ToolbarMenuId | null`) state passed as controlled `open` / `onOpenChange` props across all six toolbar dropdowns, popovers, and selects so only one menu can ever be open at a time.
- **`EditorPanel` (`src/components/EditorPanel.tsx`)**: Renders either the editable input Monaco editor (`variant="input"`, drag-and-drop import, header Quick-Exclude Selection button + `Ctrl/Cmd+Shift+E`, Load Sample, Import) or the read-only output Monaco editor (`variant="output"`, stats readout, inline Monaco diff highlights + `Diff` toggle, Preview toggle, Sync Scroll toggle, parse error overlay, and `MinecraftPreviewDrawer`). Owns custom `EditorContextMenu` open/position/selection state and reuses `quickExcludeText` (via `onQuickExclude`) for selection exclusion.

### File Parsing & Serialization

Each format parser strictly converts **string values only** and never alters keys, comments, numbers, booleans, or `null`:

- **JSON (`src/conversion/json.ts`)**: Validates syntax with `JSON.parse` and `jsonc-parser`'s `parseTree({ allowTrailingComma: false, disallowComments: true })`. Walks object values and array elements while tracking `pathSegments`, generates targeted `Edit` replacements (`JSON.stringify(converted.value)`), and applies them via `applyEdits` so original key order, indentation, and formatting outside modified string literals stay untouched.
- **YAML (`src/conversion/yaml.ts`)**: Parses with `yaml`'s `parseDocument(input, { keepSourceTokens: true, strict: false, uniqueKeys: false })`. Traverses maps/sequences explicitly (`walkYamlNode`) to track accurate dot/index paths and mutates only scalar string nodes (`node.value = ...`). If `stringsConverted === 0`, returns `input` verbatim; otherwise serializes with `doc.toString({ lineWidth: 0 })` and preserves original trailing newline and `\r\n` vs `\n` line endings.
- **Properties (`src/conversion/properties.ts`)**: Splits lines while preserving exact line endings (`\n` / `\r\n`), skips blank/comment lines (`#` or `!`), validates `\uXXXX` escapes, respects escaped separators (`\=`, `\:`), supports backslash multi-line continuations, skips pure booleans/numbers/`null` literals on single-line entries, and splits raw values around `\\uXXXX` and `\\.` escapes so Java escape sequences remain byte-for-byte unchanged.
- **Plain Text (`src/conversion/plaintext.ts`)**: Treats the entire `.txt` document as eligible plaintext (`convertProtectedText`), preserving line breaks, indentation, whitespace, built-in protected syntax, and literal/regex exclusion spans using the exact same masking and restoration pipeline without key-path filtering (`extractConfigKeyPaths` returns `[]` for `'txt'`). Rendered using Monaco's `plaintext` language mode.

### Key-Path Filtering, Presets & In-Game Preview

- **Key Paths (`src/conversion/keyPaths.ts`, `KeyPathsPopover.tsx`)**: Supports `exclude` (Exclude Matching) and `include` (Include Only) modes across dot paths (`messages.join`), single-level wildcards (`*`), recursive wildcards (`**`), and array indices (`motd-lines[0]`, `motd-lines[*]`). Exact parent patterns without wildcards (e.g., `messages`) match the key and all descendants. Not applicable to `.txt` plaintext documents.
- **Presets (`src/lib/presets.ts`, `PresetsPopover.tsx`)**: Ships 3 built-in presets (`Default Safe`, `MiniMessage Strict`, `Messages Branch Only`) and lets users save, update, switch, and delete custom named presets capturing `mode`, `rules`, `exclusions`, and `keyPathFilter`.
- **In-Game Preview (`src/conversion/minecraftPreview.ts`, `MinecraftPreviewDrawer.tsx`)**: Docked, collapsible chat preview drawer inside the output panel with a static `Preview` header. Extracts **all** string entries in document order with accurate 1-based `line` numbers across JSON, YAML, Properties, and non-empty `.txt` lines (no truncation cap), renders legacy `&`/`§` color & formatting codes, `&#RRGGBB` / `§x§R§R...` hex colors, MiniMessage tags (`<red>`, `<#RRGGBB>`, `<b>`, `<i>`, `<u>`, `<st>`, `<obf>`, `<gradient:...>`, `<rainbow>`, `<reset>`), and placeholder chip highlighting (`<player>`, `%var%`, `{var}`). Every preview entry is clickable to jump smoothly to its target line in the Monaco editor with a temporary `.mctext-jump-highlight` flash. Lists above 100 messages automatically switch to dynamic-height `ResizeObserver`-measured virtualization with quick top/bottom jump controls.
- **Inline Diff Highlights (`src/conversion/diff.ts`, `EditorPanel.tsx`)**: Computes UTF-16 character-level changed spans and changed lines between `input` and `output`, rendering subtle `lime-400` inline underlines and gutter bars inside the read-only output Monaco editor via `createDecorationsCollection` (toggleable via `Diff`).

---

## 3. Conversion Rules

All six built-in rules (`DEFAULT_PROTECTION_RULES`, all `true` by default) are defined in `src/conversion/types.ts` and evaluated in `src/conversion/protection.ts`:

1. **`colorCodes` (`& / §`)**: Protects full section/ampersand hex sequences (`§x§R§R§G§G§B§B`, `&x&R&R...`), compact hex codes (`&#RRGGBB`, `§#RRGGBB`), and legacy 2-character codes (`[&§][0-9a-fA-Fk-oK-OrR]`).
2. **`angleBrackets` (`<>`)**: Protects balanced `<...>` spans on a single line while disallowing leading/trailing whitespace immediately inside brackets (to protect MiniMessage tags and `<player>` placeholders without swallowing comparisons like `1 < x > 0`).
3. **`curlyBraces` (`{}`)**: Protects balanced `{...}` spans on a single line (e.g., `{player}`, `{username}`).
4. **`percentPlaceholders` (`%%`)**: Protects non-whitespace `%...%` tokens (e.g., `%vault_eco_balance%`).
5. **`squareBrackets` (`[]`)**: Protects balanced `[...]` spans on a single line (e.g., `[player]`, `[Server]`).
6. **`hexColors` (`# / 0x`)**: Protects `#RGB`, `#RRGGBB`, `#RRGGBBAA`, `0xRRGGBB`, `0xRRGGBBAA`, and word-bounded 6-digit naked hex values (`FFFFFF`, `123ABC`), while excluding known 6-letter lowercase English words (`accede`, `beaded`, `bedded`, `decade`, `deeded`, `efface`, `facade`, `feeded`) so ordinary prose still converts.

### How Protected Content Is Preserved

1. `tokenizeProtectedContent` collects built-in spans, then enabled exact-string exclusion spans, then enabled regex exclusion spans (`collectExclusionSpans`), sorts and merges strictly overlapping spans (`mergeOverlappingSpans`) while keeping adjacent spans distinct, and replaces each span with a collision-free Private Use Area sentinel (`\uE000MC{index}_\uE001` via `createSafeSentinelPrefix`).
2. `convertProtectedText` splits the masked string on sentinel boundaries and applies `applyTextTransform` (`smallCaps`, `uppercase`, `lowercase`, or `titleCase`) **only** to unmasked plain-text segments so title-casing or case folding cannot leak across protected tokens.
3. `restoreProtectedContent` substitutes every sentinel back to its exact original token verbatim.

---

## 4. Excluded Strings

Implemented in `src/conversion/exclusions.ts` and `src/components/ExcludedStringsPopover.tsx`:

- **Exact Matching (`mode: 'exact'`)**: Case-sensitive literal substring search (`indexOf`) protecting every non-overlapping match in each string value.
- **Per-Entry Regex Mode (`mode: 'regex'`)**: Individual `Select` dropdown per exclusion row switches between `Exact Match` and `Regular Expression`.
- **Per-Entry Negate Expression (`negate?: boolean`)**: Independent **Negate Expression** `Switch` per exclusion entry logically inverts that single rule's matching predicate (`invertSpans` computes the complement `[0, length) \ matchedSpans` for that rule). Built-in protections and other exclusion rules are never inverted; empty patterns, disabled rules, and invalid/unsafe regexes stay inactive before inversion is applied.
- **JavaScript RegExp Support**: Compiles patterns via the shared `compileRegexPattern(pattern, { global })` helper with `'g'` flag (`'gu'` when `\p{...}` / `\P{...}` / `\u{...}` Unicode escapes or UTF-16 surrogate pairs are present); if `'u'` compilation throws (e.g. identity escapes like `\-`, `\/`, `\:` outside a class), it retries once without `'u'` before declaring the pattern invalid.
- **Validation & Safety**:
  - `validateExclusionPattern` checks non-empty patterns, enforces a 500-character limit, runs `hasUnsafeRegexPattern` (structural AST/charset analyzer that rejects ambiguous nested unbounded quantifiers like `(a+)+`, `(?:x+y?)+` and overlapping loop alternations like `(a|aa)+`, `(\w|\d)+`, while permitting bounded quantifiers, disjoint delimited repeats, and lookarounds), and verifies `new RegExp(...)` compilation.
  - `collectExclusionSpans` processes each enabled rule independently against the original string (never against sentinel tokens), caps regex matches per string at `5000`, and safely advances past zero-width matches including UTF-16 surrogate pairs before applying per-rule negation.
- **Invalid Pattern Handling**: Invalid or unsafe regex entries display an inline `role="alert"` error message on the exclusion row, are skipped during conversion, and **never** fall back to literal exact-text matching or full-string inversion.
- **Persistence**: Exclusion rules (`id`, `pattern`, `mode`, `enabled`, `negate`) are persisted and sanitized in `sessionStorage` (`negate` defaults to `false` for older sessions).

### Field-Name Exclusions

Implemented in `src/conversion/fieldNameExclusions.ts` and as the separated **Field Names** section inside `src/components/KeyPathsPopover.tsx` (folded into Key Paths to keep the `1440px` toolbar strictly single-row):

- **Immediate Key Matching**: Matches the immediate enclosing key segment (not the full dot path) at any nesting depth in JSON, YAML, and `.properties` (including backslash continuation lines). `.txt` is a no-op.
- **Exact & Non-Global Regex Modes**: Supports case-sensitive `exact` and JavaScript `regex` per entry (no `negate` toggle). Regexes are intentionally compiled **without** the `g` flag (only `''` or `'u'` when Unicode escapes or astral characters are present) so repeated `regex.test(key)` calls never suffer stateful `lastIndex` flipping.
- **Absolute Precedence & Subtree Skip**: Matching a field-name exclusion skips the key's entire value subtree (scalars, objects/maps, arrays/sequences) without recursing, overriding Key-Path `include` mode. Non-string keys (numeric/boolean YAML scalars) never match.
- **Validation & Safety**: Reuses `compileRegexPattern(pattern, { global: false })` from `exclusions.ts` (empty-pattern, 500-character length, structural ReDoS checks, and `u`-flag retry fallback). Invalid or unsafe regexes render an inline `role="alert"` error, are skipped during conversion, and never fall back to exact matching.

---

## 5. UI and Editor Guidelines

- **Theme & Square Geometry**: Neutral dark gray (`zinc-950` / `zinc-900` / `zinc-800` / `zinc-100` / `zinc-400`, `#0e0e11` read-only output surface) with lime green (`lime-400` / `lime-300` / `lime-500`) primary accents and sharp `0px` (`rounded-none`) borders across all controls, inputs, switches, popovers, selects, tooltips, dialogs, and editor chrome. Avoid blue-gray, navy, or purple undertones.
- **Branding & Icons**: Keep the custom geometric charcoal (`#111114`) + lime (`#a3e635`) braces/conversion mark consistent across `public/icon.svg` (master `512×512`), `public/favicon.svg` (small-size `64×64` optical variant), PNG/ICO favicons (`16`, `32`, `48`), `apple-touch-icon.png` (`180`), app icons (`192`, `512`, maskable `512`), `public/site.webmanifest`, and `src/components/MCTextLogo.tsx`. Reference static `public/` assets in `index.html` using relative `./` paths so both Vite dev server and `base: "/MCText/"` production builds serve real MIME types without double-prefixing.
- **Typography**: `Inter` for UI copy and `JetBrains Mono` for editors, paths, and monospace tokens (`index.html` and `src/index.css`).
- **Toolbar Layout & Segmented Groups (`Toolbar.tsx`, `EditorControls.tsx`)**:
  - Desktop (`lg:`) uses `--toolbar-height` (`3rem` / `48px`) with every control aligned via `items-center` at `--toolbar-control-height` (`2rem` / `32px`), no vertical margin offsets, and a single row at `1440px`.
  - Related actions are grouped into connected segmented containers separated by `1px` `bg-divider` (`#27272a`) vertical rules: **File** (`[Copy | Download | Clear]`), **Rules** (`[Rules | Excluded Strings | Key Paths | Presets]`), **Format** (`FileExtensionSelector`), and **Mode** (`[Convert | Auto Convert | Wrap | Font Size]`).
- **Side-by-Side Monaco Editors (`EditorPanel.tsx`, `monacoSetup.ts`)**:
  - Left editor (`variant="input"`) is editable with a `lime-400` caret; right editor (`variant="output"`) is `readOnly: true` & `domReadOnly: true` with its caret hidden via scoped `.mctext-output-editor` CSS in `src/index.css`.
  - **Important Constraint**: Monaco's `StandaloneThemeService` is global across all instances on the page. Always keep a single shared theme (`mctext-dark`) and apply output-only background/cursor overrides via `.mctext-output-editor` CSS rather than calling `defineTheme` with transparent cursor colors.
- **Auto Convert & Manual Convert (`EditorControls.tsx`)**: Included inside the right-hand segmented control group alongside `Wrap` (`aria-label="Wrap Text"`) and Font Size (`12, 13, 14, 15, 16, 18, 20` px). When Auto Convert is ON, `Convert` is genuinely `disabled`, styled muted gray, and explains automatic conversion in a tooltip. When Auto Convert is OFF, `Convert` becomes active in `lime-400` and responds to `Ctrl/Cmd + Enter`.
- **Cursor Alignment & Layout Stability**:
  - Both editors force `fontFamily: EDITOR_FONT_FAMILY` (matching `--font-mono`), `fontLigatures: false`, `letterSpacing: 0`, and `disableMonospaceOptimizations: true`.
  - `monacoSetup.ts` awaits `document.fonts` load weights + `loadingdone` and tracks `window.devicePixelRatio` changes to call `monaco.editor.remeasureFonts()` and `editor.layout()`.
  - Each `EditorPanel` attaches a `ResizeObserver` to its editor container and triggers `editor.layout()` whenever `fontSize`, `wrapText`, `language`, `error`, or `previewOpen` changes.
  - Panel `<section>` containers use `min-w-0` (never `overflow-hidden`) so Monaco overflow widgets stay properly positioned.
- **Context Menus & Find Widget**:
  - Right-click opens the custom `EditorContextMenu` (`src/components/EditorContextMenu.tsx`, portaled to `document.body` at `position: fixed`, viewport-clamped): `[Cut | Copy | Paste] · [Select All] · [Exclude Highlighted String]` on input (reusing `quickExcludeText` via `onQuickExclude`) and `[Copy] · [Select All]` on output. It strictly enforces `--toolbar-control-height` row metrics, `border-divider` group separators with zero intra-group gap, `rounded-none` sharp geometry, instant open/close reusing `.mctext-popover[data-state="closed"]`, and neutral `zinc-*` + `lime-400` styling, while Monaco's native context menu stays disabled via `contextmenu: false`. Cut, Copy, and Select All use direct Monaco model edits (`pushUndoStop` + `executeEdits` / `setSelection`) and the browser Clipboard API (not focus-gated Monaco actions) so they work regardless of DOM focus. Paste uses a three-tier strategy: `navigator.clipboard.readText()` first (must be the first `await` in the user-gesture chain, invoked synchronously on `onPointerDown` before `e.preventDefault()`, using the selection snapshot captured at menu open), then the Monaco `editor.action.clipboardPasteAction` / `editor.trigger` fallback (skipped on `NotAllowedError` / permissions-policy blocks to avoid unhandled rejections inside Monaco's `BrowserClipboardService`), then a visible `sonner` toast instructing `Ctrl/Cmd+V`.
  - `src/index.css` keeps `.context-view:has(> .workbench-hover-container)` at `width: max-content !important` and sets `pointer-events: none !important` on non-interactive `.workbench-hover-container` tooltips so Find widget close-button tooltips never wrap or flicker over `(X)`.
- **Dialogs, Popovers & Instant Transitions**:
  - `DialogContent` (`src/components/ui/dialog.tsx`) centers modals with a `fixed inset-0 flex items-center justify-center` container rather than `translate(-50%, -50%)` so modals stay dead-center without transform offset glitches.
  - All dropdowns, popovers, selects, tooltips, and dialogs open/close instantaneously with zero entry/exit animations (hover/focus button color transitions remain).
  - All toolbar menus (`ConversionRules` with `modal={false}`, `ExcludedStringsPopover`, `KeyPathsPopover`, `PresetsPopover`, `FileExtensionSelector`, and `EditorControls` font size) share centralized `activeMenu` state in `Toolbar.tsx`, and `.mctext-popover[data-state="closed"]` disables pointer events with `forwards` fill so closed menus never overlap or steal clicks.
  - Popovers containing an inner Radix `Select` (`ExcludedStringsPopover` and `KeyPathsPopover`) guard `onPointerDownOutside` and `onFocusOutside` strictly against their own custom `data-mctext-*-select="true"` attribute (not generic Radix popper wrappers) and track `openRowSelectId` so inner selects never dismiss their parent popover while still allowing other toolbar menus to switch cleanly.
  - `src/index.css` honors `@media (prefers-reduced-motion: reduce)`.

---

## 6. Persistence

Implemented centrally in `src/lib/sessionStorage.ts` and orchestrated in `src/hooks/useConversion.ts`:

- **Storage Mechanism**: Strictly `window.sessionStorage` under key `mctext.session.v1` (`SESSION_STORAGE_VERSION = 6`), with automatic read migration from legacy key `mctext-session-v1`. Do **not** switch to `localStorage`.
- **Persisted State**: `input`, `output`, `extension`, `importedFilename`, `autoConvert`, `wrapText`, `fontSize`, `syncScroll`, `diffHighlights`, `previewOpen`, `previewMode`, `isDirty`, `stats`, `rules`, `mode`, `exclusions` (`id`, `pattern`, `mode`, `enabled`, `negate`), `fieldNameExclusions` (`id`, `pattern`, `mode`, `enabled`), `keyPathFilter`, `presets` (custom presets), and `activePresetId`. Transient UI state (open popovers/dialogs, tooltips, toasts) is never persisted.
- **SFTP / Credential Safety**: `buildPersistedPayload` uses an explicit field allowlist so sensitive credentials (`sshPassword`, `privateKey`, `token`, secrets) can never be written to browser storage even if SFTP navigation state is introduced later.
- **Write Timing & Deduplication**: Debounced (`250ms`) on state changes, flushed immediately on `clearAll()` (clearing only `input`, `output`, `importedFilename`, `isDirty`, and `stats` while preserving all preferences, rules, exclusions, and field-name exclusions), and flushed synchronously on `beforeunload` / `pagehide`. Consecutive identical payloads skip redundant `setItem` writes (`WeakMap`-backed cache).
- **Initialization Sequence & Loop Prevention**:
  1. `buildInitialState` calls `loadSessionState()` once before hooks mount.
  2. `loadSessionState` validates JSON, migrates versions `1..5` forward to `6` (defaulting missing `negate` fields on exclusions to `false` and missing `fieldNameExclusions` to `[]`), sanitizes every field (missing fields fall back to defaults; incompatible versions `< 1` or `> 6` and malformed JSON return `null`), and catches storage exceptions (`QuotaExceededError` / `SecurityError`).
  3. Restored `output` is preserved verbatim without running an unnecessary initial conversion (only computing missing `stats`/`error` if migrating from an older schema without `stats`).
  4. `lastAutoConvertDepsRef` snapshots restored dependencies so initial mounts and React StrictMode double-mounts never trigger spurious conversion loops.

---

## 7. Development Guidelines

1. **Preserve Conversion Guarantees**: Never modify configuration keys, comments, YAML/JSON/Properties structure, or non-string values (`number`, `boolean`, `null`).
2. **Non-Destructive Parsing**: Keep edits localized to string values (`jsonc-parser` span edits, `yaml` AST node mutation, `.properties` line-preserving rewrites). Avoid naive `JSON.parse`/`JSON.stringify` whole-file round-trips.
3. **Strict Layer Separation**: Keep all parsing, tokenization, exclusions, key-path matching, and preview parsing inside pure TypeScript modules in `src/conversion/` and `src/lib/` with zero React/DOM dependencies so they remain unit-testable in Node.
4. **TypeScript Discipline**: Maintain strict typing (`tsc --noEmit` must pass with zero errors) and top-level imports.
5. **UI & Styling Consistency**: Use Tailwind CSS utility classes and Radix primitives in `src/components/ui/` with neutral `zinc-*` surfaces and `lime-400` accents. Keep the desktop (`1440px`) toolbar on a single row without overflow.
6. **Minimal Dependencies**: Do not add packages unless necessary; the current parser and UI stack covers all requirements.
7. **Accessibility & Motion**: Preserve descriptive `aria-label` / `aria-pressed` / `aria-expanded` attributes, keyboard navigation, and `prefers-reduced-motion` support.
8. **Strict Format Scope**: Only `.json`, `.yaml`, `.yml`, `.properties`, and `.txt` are supported (`.yml` and `.yaml` share the single `yaml` format/parser). Do not reintroduce `.ini`.

---

## 8. Testing and Build

### Commands

```bash
# Install dependencies
bun install   # or npm install

# Start local dev server (http://localhost:3000/MCText/)
npm run dev

# Run all automated unit & regression tests
npx --yes tsx --test \
  src/conversion/diff.test.ts \
  src/conversion/engine.test.ts \
  src/conversion/exclusions.test.ts \
  src/conversion/fieldNameExclusions.test.ts \
  src/conversion/keyPaths.test.ts \
  src/conversion/plaintext.test.ts \
  src/conversion/minecraftPreview.test.ts \
  src/lib/sessionStorage.test.ts

# TypeScript type check
npm run lint

# Production build (outputs to dist/)
npm run build
```

### Critical Regression Suites

Before finalizing any change, all eight test files must pass completely:

- `src/conversion/diff.test.ts`: Verifies UTF-16 inline diff column ranges, protection-preserving gap coalescing, and unequal line alignment.
- `src/conversion/engine.test.ts`: Verifies JSON/YAML/Properties non-destructive conversion, `.yaml`/`.yml`/`.txt` support (including unified `YAML (.yaml, .yml)` selector option, MIME-type independence, shared YAML engine, exclusions/negation, original-extension export preservation, `.yaml` default export) and `.ini` rejection, field-name exclusion integration and precedence over key-path `include` mode, color codes, placeholders, hex codes, individual protection rule toggles, malformed input error reporting, collision-safe sentinel tokens, and all 4 transform modes.
- `src/conversion/exclusions.test.ts`: Verifies exact and regex exclusions, ReDoS protection, invalid regex isolation (never falls back to literal matching), and multi-format integration.
- `src/conversion/fieldNameExclusions.test.ts`: Verifies exact and non-global regex field-name exclusions, no-`g`-flag statefulness regression, Unicode `u` flag handling, ReDoS/invalid regex isolation, non-string YAML key skipping, subtree skips, Properties continuations, and `.txt` no-op.
- `src/conversion/keyPaths.test.ts`: Verifies `*`, `**`, `[0]`, `[*]` path matching, `exclude` vs `include` filtering across structured formats, and AST path extraction.
- `src/conversion/plaintext.test.ts`: Verifies multi-line plaintext conversion, whitespace/line-break preservation, built-in protection rules, literal/regex/overlapping/disabled/invalid exclusions, empty input handling, `.txt` import/export, and Monaco `plaintext` language mapping.
- `src/conversion/minecraftPreview.test.ts`: Verifies legacy `&`/`§`, `&#RRGGBB`/`§x...`, MiniMessage tags, gradient/rainbow interpolation, placeholder token parsing, accurate 1-based `line` numbers, and Item Lore / Server MOTD extraction across JSON/YAML/Properties/Plaintext.
- `src/lib/sessionStorage.test.ts`: Verifies `mctext.session.v1` `v6` save/restore (including `fieldNameExclusions`, `.yml`, and `.txt`), cleared-state preservation of preferences, `v1`–`v5` + legacy key migration, missing-field defaults, write deduplication, secret/credential allowlist stripping, malformed input recovery, and storage exception safety.
