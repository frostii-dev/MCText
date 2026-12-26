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
      { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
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
      'editor.background': '#09090b',
      'editor.foreground': '#f4f4f5',
      'editorLineNumber.foreground': '#52525b',
      'editorLineNumber.activeForeground': '#a3e635',
      'editor.lineHighlightBackground': '#18181b80',
      'editor.selectionBackground': '#a3e63533',
      'editor.inactiveSelectionBackground': '#a3e6351a',
      'editorCursor.foreground': '#a3e635',
      'editorCursor.background': '#09090b',
      'editorIndentGuide.background1': '#27272a',
      'editorIndentGuide.activeBackground1': '#3f3f46',
      'editorGutter.background': '#09090b',
      'editorWidget.background': '#18181b',
      'editorWidget.border': '#27272a',
      'scrollbarSlider.background': '#27272aaa',
      'scrollbarSlider.hoverBackground': '#3f3f46cc',
      'scrollbarSlider.activeBackground': '#a3e63566',
    },
  });

  monaco.editor.setTheme(MCTEXT_MONACO_THEME);
  loader.config({ monaco });
}
