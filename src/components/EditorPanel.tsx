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
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { MinecraftPreviewDrawer } from './MinecraftPreviewDrawer';
import { Button } from './ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

ensureMonacoConfigured();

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
  const dragCounterRef = useRef(0);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const diffDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const onQuickExcludeRef = useRef(onQuickExclude);

  useEffect(() => {
    onQuickExcludeRef.current = onQuickExclude;
  }, [onQuickExclude]);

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
    };
  }, []);

  const handleMount: OnMount = (editorInstance) => {
    editorRef.current = editorInstance;
    setEditorReady(true);

    editorInstance.onDidFocusEditorWidget(() => setIsFocused(true));
    editorInstance.onDidBlurEditorWidget(() => setIsFocused(false));
    editorInstance.onDidChangeCursorPosition((e) => {
      setCursorPos({ line: e.position.lineNumber, column: e.position.column });
    });

    if (isInput) {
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
      });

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
      });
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
                      className="inline-flex h-6 max-w-[150px] items-center gap-1 rounded border border-lime-400/35 bg-lime-400/15 px-2 text-[11px] font-medium text-lime-300 transition-colors hover:bg-lime-400/20 cursor-pointer"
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
                      className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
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
                      className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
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
                      className={`inline-flex h-6 w-6 items-center justify-center rounded transition-all duration-150 active:scale-95 cursor-pointer ${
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
        onContextMenu={(e) => {
          e.preventDefault();
        }}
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
            className="mctext-fade-enter absolute inset-0 z-10 flex items-center justify-center bg-[#0e0e11] p-6"
          >
            <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-900 p-6 text-center shadow-2xl shadow-black/50">
              <div className="mx-auto mb-3.5 flex h-10 w-10 items-center justify-center rounded-full border border-red-500/25 bg-red-500/10">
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
          <div className="mctext-fade-enter pointer-events-none absolute inset-x-0 top-12 left-14 pr-6 text-xs leading-relaxed text-zinc-400/75">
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
          <div className="mctext-fade-enter pointer-events-none absolute inset-x-0 top-12 left-14 pr-6 text-xs leading-relaxed text-zinc-500">
            {format === 'txt'
              ? 'Converted plaintext output will appear here. Color codes, placeholders, hex values, and exclusions stay untouched.'
              : 'Converted configuration output will appear here. Keys, comments, color codes, placeholders, and non-string values stay untouched.'}
          </div>
        )}

        {/* Drag-and-drop overlay on Input */}
        {isInput && isDragging && (
          <div className="mctext-fade-enter pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-lime-400 bg-zinc-950/90 text-center backdrop-blur-[1px]">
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
    </section>
  );
}
