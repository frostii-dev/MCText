import Editor, { type OnMount } from '@monaco-editor/react';
import {
  AlertCircle,
  Ban,
  FileText,
  GitCompareArrows,
  Link2,
  Link2Off,
  Lock,
  MessageSquare,
  Upload,
} from 'lucide-react';
import * as monaco from 'monaco-editor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeConfigDiff } from '../conversion/diff';
import type {
  ConfigFormat,
  ConversionError,
  ConversionStats,
  MonacoLanguage,
  TransformMode,
} from '../conversion/types';
import { TRANSFORM_MODES } from '../conversion/types';
import {
  EDITOR_FONT_FAMILY,
  MCTEXT_MONACO_THEME,
  ensureMonacoConfigured,
  remeasureAndLayoutMonacoEditors,
} from '../lib/monacoSetup';
import {
  EditorContextMenu,
  type EditorContextMenuGroup,
} from './EditorContextMenu';
import { MinecraftPreviewDrawer } from './MinecraftPreviewDrawer';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

ensureMonacoConfigured();

const IS_MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /mac/i.test(`${navigator.platform || ''} ${navigator.userAgent || ''}`);
const MOD_LABEL = IS_MAC_PLATFORM ? 'Cmd' : 'Ctrl';

interface EditorPanelProps {
  variant: 'input' | 'output';
  value: string;
  inputValue?: string;
  language: MonacoLanguage;
  format?: ConfigFormat;
  extension: string;
  fontSize: number;
  wrapText: boolean;
  onChange?: (value: string) => void;
  onEditorMount?: (editor: monaco.editor.IStandaloneCodeEditor) => void;
  onImportClick?: () => void;
  onLoadSample?: () => void;
  onFileDrop?: (file: File) => void;
  onQuickExclude?: (selectedText: string) => void;
  importedFilename?: string | null;
  error?: ConversionError | null;
  stats?: ConversionStats;
  mode?: TransformMode;
  syncScroll?: boolean;
  onToggleSyncScroll?: () => void;
  diffHighlights?: boolean;
  onToggleDiffHighlights?: () => void;
  previewOpen?: boolean;
  onTogglePreview?: () => void;
  onJumpToLine?: (line: number) => void;
  isDirty?: boolean;
}

export function EditorPanel({
  variant,
  value,
  inputValue = '',
  language,
  format = 'yaml',
  extension,
  fontSize,
  wrapText,
  onChange,
  onEditorMount,
  onImportClick,
  onLoadSample,
  onFileDrop,
  onQuickExclude,
  importedFilename,
  error,
  stats,
  mode,
  syncScroll,
  onToggleSyncScroll,
  diffHighlights = true,
  onToggleDiffHighlights,
  previewOpen = false,
  onTogglePreview,
  onJumpToLine,
  isDirty,
}: EditorPanelProps) {
  const isInput = variant === 'input';
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [cursorPos, setCursorPos] = useState<{ line: number; column: number }>({
    line: 1,
    column: 1,
  });
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    hasSelection: boolean;
    selection: monaco.Selection | null;
    selectionText: string;
    hadTextFocus: boolean;
  }>({
    open: false,
    x: 0,
    y: 0,
    hasSelection: false,
    selection: null,
    selectionText: '',
    hadTextFocus: false,
  });
  const dragCounterRef = useRef(0);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const diffDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const disposablesRef = useRef<monaco.IDisposable[]>([]);
  const wasEditorFocusedRef = useRef(false);
  const capturedSelectionRef = useRef<monaco.Selection | null>(null);
  const onQuickExcludeRef = useRef(onQuickExclude);

  useEffect(() => {
    onQuickExcludeRef.current = onQuickExclude;
  }, [onQuickExclude]);

  const closeContextMenu = useCallback((restoreFocus = false) => {
    setContextMenu((prev) => (prev.open ? { ...prev, open: false } : prev));
    if (restoreFocus && wasEditorFocusedRef.current) {
      editorRef.current?.focus();
    }
  }, []);

  const handleCopySelection = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    const sel = editor.getSelection();
    if (!model || !sel || sel.isEmpty()) return;
    const text = model.getValueInRange(sel);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard write denied or unavailable
    }
    editor.focus();
  }, []);

  const handleCutSelection = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    const sel = editor.getSelection();
    if (!model || !sel || sel.isEmpty()) return;
    const text = model.getValueInRange(sel);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      editor.focus();
      return;
    }
    editor.pushUndoStop();
    editor.executeEdits('mctext-cut', [{ range: sel, text: '' }]);
    editor.pushUndoStop();
    editor.focus();
  }, []);

  const handlePasteSelection = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    const capturedSelection = capturedSelectionRef.current;

    // Tier 1 — Clipboard API (must be the first await in the user-gesture chain)
    let readSucceeded = false;
    let text = '';
    let readError: unknown = null;
    try {
      text = await navigator.clipboard.readText();
      readSucceeded = true;
    } catch (err) {
      readError = err;
      console.warn('[MCText Paste] readText failed:', err);
    }

    if (readSucceeded) {
      if (typeof text !== 'string' || text.length === 0) {
        // Empty clipboard — clean no-op with no error toast.
        editor.focus();
        return;
      }

      const activeModel = editor.getModel();
      if (!activeModel) return;
      const lineCount = activeModel.getLineCount();
      const isCapturedValid =
        capturedSelection !== null &&
        capturedSelection.startLineNumber >= 1 &&
        capturedSelection.startLineNumber <= lineCount &&
        capturedSelection.endLineNumber >= 1 &&
        capturedSelection.endLineNumber <= lineCount &&
        capturedSelection.startColumn <=
          activeModel.getLineMaxColumn(capturedSelection.startLineNumber) &&
        capturedSelection.endColumn <=
          activeModel.getLineMaxColumn(capturedSelection.endLineNumber);
      const range = isCapturedValid ? capturedSelection : editor.getSelection();
      if (!range) return;

      editor.pushUndoStop();
      editor.executeEdits('mctext-paste', [{ range, text }]);
      editor.pushUndoStop();

      const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const lines = normalized.split('\n');
      const endLine = range.startLineNumber + lines.length - 1;
      const endCol =
        lines.length === 1
          ? range.startColumn + lines[0].length
          : lines[lines.length - 1].length + 1;
      const endSelection = new monaco.Selection(endLine, endCol, endLine, endCol);
      editor.setSelection(endSelection);
      editor.revealPositionInCenterIfOutsideViewport(new monaco.Position(endLine, endCol));
      editor.focus();
      return;
    }

    const readErrName = readError instanceof Error ? readError.name : '';
    const readErrMessage = readError instanceof Error ? readError.message : String(readError ?? '');
    const isPolicyBlocked = /permissions policy/i.test(readErrMessage);
    const isPermissionDenied = readErrName === 'NotAllowedError' || isPolicyBlocked;

    // Tier 2 — Monaco native paste action (only when readText was not blocked by
    // permission/permissions-policy, because Monaco's BrowserClipboardService.readText()
    // rejects asynchronously inside MultiCommand/executeCommand and would surface an
    // unhandled NotAllowedError rejection).
    if (!isPermissionDenied) {
      editor.focus();
      const action = editor.getAction('editor.action.clipboardPasteAction');
      if (action) {
        try {
          const result = await action.run();
          if (result !== undefined) {
            return;
          }
        } catch (err) {
          console.warn('[MCText Paste] native paste action failed:', err);
        }
      }

      // Tier 2b — Command registry fallback (different code path from getAction)
      const valueBeforeTrigger = editor.getModel()?.getValue() ?? '';
      try {
        editor.trigger('keyboard', 'editor.action.clipboardPasteAction', null);
      } catch (err) {
        console.warn('[MCText Paste] trigger paste failed:', err);
      }
      if ((editor.getModel()?.getValue() ?? '') !== valueBeforeTrigger) {
        return;
      }
    }

    // Tier 3 — Visible feedback instructing manual paste
    editor.focus();
    if (isPolicyBlocked) {
      toast.warning(
        `Clipboard paste is blocked by browser permissions policy. Press ${MOD_LABEL}+V to paste.`
      );
      return;
    }

    let permissionState: PermissionState | 'unsupported' = 'unsupported';
    try {
      const status = await navigator.permissions.query({
        name: 'clipboard-read' as PermissionName,
      });
      permissionState = status.state;
    } catch {
      permissionState = 'unsupported';
    }

    if (permissionState === 'denied') {
      toast.warning(
        `Clipboard access is blocked for this site. Enable it in your browser's site settings, or use ${MOD_LABEL}+V.`
      );
    } else {
      toast.warning(
        `Paste blocked by browser clipboard permission. Allow clipboard access when prompted, or press ${MOD_LABEL}+V to paste.`
      );
    }
  }, []);

  const handleSelectAll = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    if (model) {
      editor.setSelection(model.getFullModelRange());
      editor.focus();
    }
  }, []);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (!isInput && error) return;
      const editor = editorRef.current;
      if (!editor) return;
      const hadTextFocus = editor.hasTextFocus();
      const active = document.activeElement;
      wasEditorFocusedRef.current = Boolean(
        hadTextFocus || (active && editorContainerRef.current?.contains(active))
      );
      const model = editor.getModel();
      const sel = editor.getSelection();
      const capturedSelection = sel
        ? new monaco.Selection(
            sel.startLineNumber,
            sel.startColumn,
            sel.endLineNumber,
            sel.endColumn
          )
        : null;
      capturedSelectionRef.current = capturedSelection;
      const hasSelection = Boolean(sel && model && !sel.isEmpty());
      const selectionText = hasSelection && sel && model ? model.getValueInRange(sel) : '';
      setContextMenu({
        open: true,
        x: e.clientX,
        y: e.clientY,
        hasSelection,
        selection: capturedSelection,
        selectionText,
        hadTextFocus,
      });
    },
    [isInput, error]
  );

  const contextMenuGroups = useMemo<EditorContextMenuGroup[]>(() => {
    const canExclude = contextMenu.hasSelection && contextMenu.selectionText.trim().length > 0;
    if (isInput) {
      return [
        [
          {
            label: 'Cut',
            shortcut: `${MOD_LABEL}+X`,
            disabled: !contextMenu.hasSelection,
            onSelect: handleCutSelection,
          },
          {
            label: 'Copy',
            shortcut: `${MOD_LABEL}+C`,
            disabled: !contextMenu.hasSelection,
            onSelect: handleCopySelection,
          },
          {
            label: 'Paste',
            shortcut: `${MOD_LABEL}+V`,
            onSelect: handlePasteSelection,
          },
        ],
        [
          {
            label: 'Select All',
            shortcut: `${MOD_LABEL}+A`,
            onSelect: handleSelectAll,
          },
        ],
        [
          {
            label: 'Exclude Highlighted String',
            shortcut: `${MOD_LABEL}+Shift+E`,
            disabled: !canExclude || !onQuickExclude,
            onSelect: () => {
              if (contextMenu.selectionText.trim().length > 0) {
                onQuickExcludeRef.current?.(contextMenu.selectionText);
              }
              editorRef.current?.focus();
            },
          },
        ],
      ];
    }

    return [
      [
        {
          label: 'Copy',
          shortcut: `${MOD_LABEL}+C`,
          disabled: !contextMenu.hasSelection,
          onSelect: handleCopySelection,
        },
      ],
      [
        {
          label: 'Select All',
          shortcut: `${MOD_LABEL}+A`,
          onSelect: handleSelectAll,
        },
      ],
    ];
  }, [
    isInput,
    contextMenu.hasSelection,
    contextMenu.selectionText,
    onQuickExclude,
    handleCopySelection,
    handleCutSelection,
    handlePasteSelection,
    handleSelectAll,
  ]);

  useEffect(() => {
    const container = editorContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        editorRef.current?.layout();
      });
    });
    observer.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const rafId = window.requestAnimationFrame(() => {
      monaco.editor.remeasureFonts();
      editor.layout();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [fontSize, wrapText, language, isInput, error, previewOpen]);

  const diffResult = useMemo(() => {
    if (isInput || !diffHighlights || error || !inputValue || !value) {
      return null;
    }
    return computeConfigDiff(inputValue, value);
  }, [isInput, diffHighlights, error, inputValue, value]);

  useEffect(() => {
    if (isInput || !editorReady) return;
    const editor = editorRef.current;
    if (!editor) return;

    if (!diffDecorationsRef.current) {
      diffDecorationsRef.current = editor.createDecorationsCollection([]);
    }

    if (!diffResult || (diffResult.changedLines.length === 0 && diffResult.inlineSpans.length === 0)) {
      diffDecorationsRef.current.clear();
      return;
    }

    const model = editor.getModel();
    if (!model) return;
    const maxLine = model.getLineCount();
    const decorations: monaco.editor.IModelDeltaDecoration[] = [];

    for (const line of diffResult.changedLines) {
      if (line < 1 || line > maxLine) continue;
      decorations.push({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'mctext-diff-line',
          linesDecorationsClassName: 'mctext-diff-line-bar',
        },
      });
    }

    for (const span of diffResult.inlineSpans) {
      if (span.line < 1 || span.line > maxLine) continue;
      const lineMaxCol = model.getLineMaxColumn(span.line);
      const startCol = Math.max(1, Math.min(span.startColumn, lineMaxCol));
      const endCol = Math.max(startCol, Math.min(span.endColumn, lineMaxCol));
      if (endCol <= startCol) continue;
      decorations.push({
        range: new monaco.Range(span.line, startCol, span.line, endCol),
        options: {
          inlineClassName: 'mctext-diff-inline',
        },
      });
    }

    diffDecorationsRef.current.set(decorations);
  }, [isInput, editorReady, diffResult, value]);

  useEffect(() => {
    return () => {
      diffDecorationsRef.current?.clear();
      diffDecorationsRef.current = null;
      for (const disposable of disposablesRef.current) {
        disposable.dispose();
      }
      disposablesRef.current = [];
    };
  }, []);

  const handleMount: OnMount = (editorInstance) => {
    editorRef.current = editorInstance;
    setEditorReady(true);

    for (const disposable of disposablesRef.current) {
      disposable.dispose();
    }
    disposablesRef.current = [
      editorInstance.onDidFocusEditorWidget(() => setIsFocused(true)),
      editorInstance.onDidBlurEditorWidget(() => setIsFocused(false)),
      editorInstance.onDidChangeCursorPosition((e) => {
        setCursorPos({ line: e.position.lineNumber, column: e.position.column });
      }),
      editorInstance.onDidScrollChange(() => closeContextMenu(false)),
      editorInstance.onDidChangeModelContent(() => closeContextMenu(false)),
      editorInstance.onDidLayoutChange(() => closeContextMenu(false)),
    ];

    if (isInput) {
      disposablesRef.current.push(
        editorInstance.onDidChangeCursorSelection(() => {
          const sel = editorInstance.getSelection();
          const model = editorInstance.getModel();
          if (sel && model && !sel.isEmpty() && sel.startLineNumber === sel.endLineNumber) {
            const trimmed = model.getValueInRange(sel).trim();
            if (trimmed.length > 0 && trimmed.length <= 120) {
              setSelectedText(trimmed);
              return;
            }
          }
          setSelectedText('');
        }),
        editorInstance.addAction({
          id: 'mctext.quickExcludeSelection',
          label: 'Exclude Selected Text',
          keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyE],
          run: (ed) => {
            const sel = ed.getSelection();
            const model = ed.getModel();
            if (!sel || !model || sel.isEmpty() || sel.startLineNumber !== sel.endLineNumber) {
              return;
            }
            const trimmed = model.getValueInRange(sel).trim();
            if (trimmed.length > 0 && trimmed.length <= 120) {
              onQuickExcludeRef.current?.(trimmed);
            }
          },
        })
      );
    }

    if ('fonts' in document && document.fonts) {
      void document.fonts.ready.then(() => {
        remeasureAndLayoutMonacoEditors();
      });
    } else {
      window.requestAnimationFrame(() => {
        editorInstance.layout();
      });
    }

    onEditorMount?.(editorInstance);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isInput) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isInput) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isInput) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isInput) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && onFileDrop) {
      onFileDrop(file);
    }
  };

  const activeModeLabel = TRANSFORM_MODES.find((m) => m.value === mode)?.label ?? 'Small Caps';
  const lineCount = value.length === 0 ? 0 : value.split('\n').length;

  return (
    <section
      aria-label={isInput ? 'Original Input Editor' : 'Converted Output Editor'}
      className={`relative flex min-h-[280px] min-w-0 flex-1 flex-col transition-colors duration-150 ${
        isInput ? 'mctext-input-editor bg-zinc-950' : 'mctext-output-editor bg-[#0e0e11]'
      }`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Subtle top focus indicator bar (no layout shift) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] transition-opacity duration-150 ${
          isInput
            ? isFocused
              ? 'bg-lime-400 opacity-100'
              : 'bg-lime-400 opacity-0'
            : isFocused
              ? 'bg-zinc-600 opacity-100'
              : 'bg-zinc-600 opacity-0'
        }`}
      />

      {/* Panel Header */}
      <div
        className={`flex h-9 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-3 transition-colors duration-150 ${
          isInput ? 'bg-zinc-900' : 'bg-zinc-900/75'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs">
          {isInput ? (
            <FileText
              className={`h-3.5 w-3.5 shrink-0 transition-colors duration-150 ${
                isFocused ? 'text-lime-400' : 'text-zinc-400'
              }`}
            />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          )}
          <span className="font-medium text-zinc-100 whitespace-nowrap">
            {isInput ? 'Original Input' : 'Converted Output'}
          </span>
          <span className="text-zinc-700" aria-hidden="true">
            ·
          </span>
          <span className="truncate font-mono text-[11px] text-zinc-400">
            {isInput ? (importedFilename ? importedFilename : extension) : 'Read-only'}
          </span>
          {!isInput && (
            <>
              <span className="hidden text-zinc-700 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden text-[11px] text-zinc-400 sm:inline whitespace-nowrap">
                {activeModeLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInput ? (
            <>
              {selectedText && onQuickExclude && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      data-testid="quick-exclude-button"
                      onMouseDown={(e) => {
                        // Keep Monaco selection intact when clicking the button
                        e.preventDefault();
                      }}
                      onClick={() => onQuickExclude(selectedText)}
                      className="inline-flex h-6 max-w-[150px] items-center gap-1 rounded-none border border-lime-400/35 bg-lime-400/15 px-2 text-[11px] font-medium text-lime-300 transition-colors hover:bg-lime-400/20 cursor-pointer"
                    >
                      <Ban className="h-3 w-3 shrink-0" />
                      <span className="truncate">Exclude &ldquo;{selectedText}&rdquo;</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    Add exact exclusion for selection (Ctrl/Cmd+Shift+E)
                  </TooltipContent>
                </Tooltip>
              )}
              {onLoadSample && (
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="text-[11px] text-zinc-400 hover:text-lime-300 transition-colors duration-150 whitespace-nowrap cursor-pointer"
                >
                  Load Sample
                </button>
              )}
              {onImportClick && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onImportClick}
                  className="h-6 px-2 text-[11px] text-zinc-200 hover:bg-zinc-800 hover:text-lime-300"
                >
                  <Upload className="h-3 w-3" />
                  <span>Import</span>
                </Button>
              )}
            </>
          ) : (
            <>
              {stats && stats.stringsScanned > 0 && !error && (
                <span className="hidden text-[11px] text-zinc-400 tabular-nums md:inline whitespace-nowrap">
                  {stats.stringsConverted} converted · {stats.protectedTokens} protected
                  {stats.stringsSkippedByPath && stats.stringsSkippedByPath > 0
                    ? ` · ${stats.stringsSkippedByPath} skipped`
                    : ''}
                </span>
              )}
              {isDirty && !error && (
                <span className="text-[11px] text-amber-400 whitespace-nowrap">
                  Outdated
                </span>
              )}
              {onToggleDiffHighlights && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      data-testid="diff-toggle-button"
                      onClick={onToggleDiffHighlights}
                      aria-label={
                        diffHighlights
                          ? 'Hide inline diff highlights'
                          : 'Show inline diff highlights'
                      }
                      aria-pressed={diffHighlights}
                      className={`inline-flex h-6 items-center gap-1 rounded-none px-2 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                        diffHighlights
                          ? 'border border-lime-400/35 bg-lime-400/15 text-lime-300 hover:bg-lime-400/20'
                          : 'border border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                      }`}
                    >
                      <GitCompareArrows className="h-3 w-3" />
                      <span>Diff</span>
                      {diffHighlights && diffResult && diffResult.changedLines.length > 0 && (
                        <span className="tabular-nums text-[10px] text-lime-300/80">
                          {diffResult.changedLines.length}
                        </span>
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {diffHighlights
                      ? diffResult && diffResult.changedLines.length > 0
                        ? `${diffResult.changedLines.length} changed ${
                            diffResult.changedLines.length === 1 ? 'line' : 'lines'
                          } highlighted`
                        : 'Inline diff highlights enabled'
                      : 'Show inline diff highlights'}
                  </TooltipContent>
                </Tooltip>
              )}
              {onTogglePreview && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onTogglePreview}
                      aria-label={previewOpen ? 'Hide In-Game Preview' : 'Show In-Game Preview'}
                      aria-expanded={previewOpen}
                      className={`inline-flex h-6 items-center gap-1 rounded-none px-2 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                        previewOpen
                          ? 'border border-lime-400/35 bg-lime-400/15 text-lime-300 hover:bg-lime-400/20'
                          : 'border border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                      }`}
                    >
                      <MessageSquare className="h-3 w-3" />
                      <span>Preview</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {previewOpen ? 'Collapse in-game preview' : 'Expand in-game preview'}
                  </TooltipContent>
                </Tooltip>
              )}
              {onToggleSyncScroll && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onToggleSyncScroll}
                      aria-label={
                        syncScroll
                          ? 'Disable synchronized scrolling'
                          : 'Enable synchronized scrolling'
                      }
                      aria-pressed={syncScroll}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-none transition-colors duration-150 cursor-pointer ${
                        syncScroll
                          ? 'bg-lime-400/15 text-lime-400 hover:bg-lime-400/25'
                          : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
                      }`}
                    >
                      {syncScroll ? (
                        <Link2 className="h-3.5 w-3.5" />
                      ) : (
                        <Link2Off className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {syncScroll
                      ? 'Synchronized scrolling enabled'
                      : 'Independent scrolling enabled'}
                  </TooltipContent>
                </Tooltip>
              )}
            </>
          )}
        </div>
      </div>

      {/* Monaco Editor Container */}
      <div
        ref={editorContainerRef}
        className="relative flex-1 min-h-0"
        data-testid={isInput ? 'input-editor' : 'output-editor'}
        data-cursor-line={cursorPos.line}
        data-cursor-column={cursorPos.column}
        onMouseDown={(e) => {
          if (isInput && e.target === e.currentTarget) {
            editorRef.current?.focus();
          }
        }}
        onContextMenu={handleContextMenu}
      >
        <div
          className={`h-full w-full ${
            !isInput && error ? 'invisible pointer-events-none' : ''
          }`}
          aria-hidden={!isInput && Boolean(error)}
        >
          <Editor
            height="100%"
            width="100%"
            language={language}
            value={!isInput && error ? '' : value}
            theme={MCTEXT_MONACO_THEME}
            onChange={isInput ? (next) => onChange?.(next ?? '') : undefined}
            onMount={handleMount}
            options={{
              readOnly: !isInput,
              domReadOnly: !isInput,
              fontFamily: EDITOR_FONT_FAMILY,
              fontWeight: '400',
              fontSize,
              lineHeight: Math.round(fontSize * 1.6),
              letterSpacing: 0,
              fontLigatures: false,
              disableMonospaceOptimizations: true,
              lineNumbers: 'on',
              lineNumbersMinChars: 3,
              minimap: { enabled: false },
              wordWrap: wrapText ? 'on' : 'off',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              renderLineHighlight: isInput ? 'line' : 'none',
              cursorBlinking: isInput ? 'blink' : 'solid',
              cursorStyle: 'line',
              cursorWidth: 2,
              cursorSmoothCaretAnimation: 'off',
              padding: { top: 12, bottom: 12 },
              tabSize: 2,
              folding: true,
              glyphMargin: false,
              fixedOverflowWidgets: true,
              contextmenu: false,
              smoothScrolling: true,
              bracketPairColorization: { enabled: true },
              unicodeHighlight: {
                ambiguousCharacters: false,
                invisibleCharacters: false,
                nonBasicASCII: false,
              },
              scrollbar: {
                verticalScrollbarSize: 10,
                horizontalScrollbarSize: 10,
              },
            }}
          />
        </div>

        {/* Dedicated centered parsing error box (output panel only, non-destructive) */}
        {!isInput && error && (
          <div
            role="alert"
            data-testid="parse-error-box"
            className="absolute inset-0 z-10 flex items-center justify-center bg-[#0e0e11] p-6"
          >
            <div className="w-full max-w-md rounded-none border border-zinc-800 bg-zinc-900 p-6 text-center shadow-2xl shadow-black/50">
              <div className="mx-auto mb-3.5 flex h-10 w-10 items-center justify-center rounded-none border border-red-500/25 bg-red-500/10">
                <AlertCircle className="h-5 w-5 text-red-400" />
              </div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                Unable to Parse File
              </h2>
              <p className="mt-2 break-words font-mono text-xs leading-relaxed text-red-300">
                {error.message}
              </p>
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
                Your original input is preserved. Fix the syntax error to restore output.
              </p>
            </div>
          </div>
        )}

        {/* Subtle empty state placeholder overlay on Input */}
        {isInput && value.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-12 left-14 pr-6 text-xs leading-relaxed text-zinc-400/75">
            Paste or type your Minecraft configuration or text file here, or drag and drop a{' '}
            <span className="font-mono text-zinc-300">.json</span>,{' '}
            <span className="font-mono text-zinc-300">.yaml</span>,{' '}
            <span className="font-mono text-zinc-300">.yml</span>,{' '}
            <span className="font-mono text-zinc-300">.properties</span>, or{' '}
            <span className="font-mono text-zinc-300">.txt</span> file.
          </div>
        )}

        {/* Subtle empty state hint on Output */}
        {!isInput && value.length === 0 && !error && (
          <div className="pointer-events-none absolute inset-x-0 top-12 left-14 pr-6 text-xs leading-relaxed text-zinc-500">
            {format === 'txt'
              ? 'Converted plaintext output will appear here. Color codes, placeholders, hex values, and exclusions stay untouched.'
              : 'Converted configuration output will appear here. Keys, comments, color codes, placeholders, and non-string values stay untouched.'}
          </div>
        )}

        {/* Drag-and-drop overlay on Input */}
        {isInput && isDragging && (
          <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-none border-2 border-dashed border-lime-400 bg-zinc-950/90 text-center backdrop-blur-[1px]">
            <Upload className="h-6 w-6 text-lime-400" />
            <p className="text-sm font-medium text-zinc-100">Drop file to import</p>
            <p className="text-xs text-zinc-400">
              Supports .json, .yaml, .yml, .properties, and .txt
            </p>
          </div>
        )}
      </div>

      {!isInput && (
        <MinecraftPreviewDrawer
          output={value}
          format={format}
          isOpen={previewOpen}
          hasError={Boolean(error)}
          onJumpToLine={onJumpToLine}
          onCollapse={() => onTogglePreview?.()}
        />
      )}

      {/* Minimal quiet footer line count (real data only) */}
      <div
        className={`flex h-6 shrink-0 items-center justify-between border-t border-zinc-800 px-3 text-[11px] text-zinc-400 tabular-nums ${
          isInput ? 'bg-zinc-900' : 'bg-zinc-900/75'
        }`}
      >
        <span className="font-mono">{language.toUpperCase()}</span>
        <span>
          {lineCount} {lineCount === 1 ? 'line' : 'lines'} · {value.length.toLocaleString()} chars
        </span>
      </div>
      <EditorContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        groups={contextMenuGroups}
        onClose={closeContextMenu}
      />
    </section>
  );
}
