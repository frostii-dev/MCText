import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker.js?worker';

export const MCTEXT_MONACO_THEME = 'mctext-dark';

let configured = false;

export function ensureMonacoConfigured(): void {
  if (configured) return;
  configured = true;

  self.MonacoEnvironment = {
    getWorker(_moduleId: string, label: string) {
      if (label === 'json') {
        return new jsonWorker();
      }
      return new editorWorker();
    },
  };

  // Single shared theme because Monaco's StandaloneThemeService is global across
  // all editor instances. Defining a separate transparent-cursor theme for the
  // read-only output editor previously hid the cursor in the editable input editor.
  monaco.editor.defineTheme(MCTEXT_MONACO_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6b7280', fontStyle: 'italic' },
      { token: 'string', foreground: 'bef264' },
      { token: 'string.value.json', foreground: 'bef264' },
      { token: 'string.key.json', foreground: '93c5fd' },
      { token: 'number', foreground: 'fcd34d' },
      { token: 'keyword', foreground: 'fca5a5' },
      { token: 'type', foreground: '93c5fd' },
      { token: 'tag', foreground: 'a3e635' },
      { token: 'attribute.name', foreground: '93c5fd' },
      { token: 'attribute.value', foreground: 'bef264' },
    ],
    colors: {
      'editor.background': '#030712',
      'editor.foreground': '#f3f4f6',
      'editorLineNumber.foreground': '#4b5563',
      'editorLineNumber.activeForeground': '#a3e635',
      'editor.lineHighlightBackground': '#11182780',
      'editor.selectionBackground': '#a3e63533',
      'editor.inactiveSelectionBackground': '#a3e6351a',
      'editorCursor.foreground': '#a3e635',
      'editorCursor.background': '#030712',
      'editorIndentGuide.background1': '#1f2937',
      'editorIndentGuide.activeBackground1': '#374151',
      'editorGutter.background': '#030712',
      'editorWidget.background': '#111827',
      'editorWidget.border': '#1f2937',
      'scrollbarSlider.background': '#1f2937aa',
      'scrollbarSlider.hoverBackground': '#374151cc',
      'scrollbarSlider.activeBackground': '#a3e63566',
    },
  });

  monaco.editor.setTheme(MCTEXT_MONACO_THEME);
  loader.config({ monaco });
}
