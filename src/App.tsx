import * as monaco from 'monaco-editor';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EditorPanel } from './components/EditorPanel';
import { Toolbar } from './components/Toolbar';
import { Button } from './components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Toaster } from './components/ui/sonner';
import { TooltipProvider } from './components/ui/tooltip';
import { useConversion } from './hooks/useConversion';
import {
  copyTextToClipboard,
  detectExtensionFromContent,
  detectExtensionFromFilename,
  downloadTextFile,
  getDefaultFilename,
  getMonacoLanguage,
  isSupportedUploadFile,
} from './lib/fileHandling';

export default function App() {
  const {
    input,
    setInput,
    output,
    extension,
    setExtension,
    format,
    importedFilename,
    rules,
    toggleRule,
    enableAllRules,
    disableAllRules,
    mode,
    setMode,
    exclusions,
    addExclusion,
    updateExclusion,
    removeExclusion,
    clearExclusions,
    quickExcludeText,
    fieldNameExclusions,
    addFieldNameExclusion,
    updateFieldNameExclusion,
    removeFieldNameExclusion,
    clearFieldNameExclusions,
    keyPathFilter,
    setKeyPathFilterMode,
    addKeyPathRule,
    updateKeyPathRule,
    removeKeyPathRule,
    clearKeyPathRules,
    availableKeyPaths,
    allPresets,
    activePresetId,
    isPresetModified,
    applyPreset,
    saveCustomPreset,
    updateCustomPreset,
    deleteCustomPreset,
    previewOpen,
    setPreviewOpen,
    syncScroll,
    setSyncScroll,
    diffHighlights,
    setDiffHighlights,
    autoConvert,
    setAutoConvert,
    wrapText,
    setWrapText,
    fontSize,
    setFontSize,
    error,
    stats,
    isDirty,
    runConversion,
    clearAll,
    loadSampleForExtension,
    importContent,
  } = useConversion();

  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputEditorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const outputEditorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const jumpOutputDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const jumpInputDecorationsRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  const jumpTimerRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);
  const syncScrollRef = useRef(syncScroll);

  useEffect(() => {
    syncScrollRef.current = syncScroll;
  }, [syncScroll]);

  const attachScrollSync = useCallback(
    (
      source: monaco.editor.IStandaloneCodeEditor,
      targetRef: React.MutableRefObject<monaco.editor.IStandaloneCodeEditor | null>
    ) => {
      source.onDidScrollChange((e) => {
        if (!syncScrollRef.current || isSyncingRef.current) return;
        const target = targetRef.current;
        if (!target) return;
        if (!e.scrollTopChanged && !e.scrollLeftChanged) return;

        isSyncingRef.current = true;
        target.setScrollPosition({
          scrollTop: e.scrollTop,
          scrollLeft: e.scrollLeft,
        });
        window.requestAnimationFrame(() => {
          isSyncingRef.current = false;
        });
      });
    },
    []
  );

  const handleInputMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor) => {
      inputEditorRef.current = editor;
      attachScrollSync(editor, outputEditorRef);
    },
    [attachScrollSync]
  );

  const handleOutputMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor) => {
      outputEditorRef.current = editor;
      attachScrollSync(editor, inputEditorRef);
    },
    [attachScrollSync]
  );

  const handleManualConvert = useCallback(() => {
    if (autoConvert) {
      return;
    }
    const result = runConversion();
    if (!result.ok) {
      toast.error(result.error?.message ?? 'Unable to convert configuration.');
    } else if (input.trim().length > 0) {
      toast.success(
        `Converted ${result.stats.stringsConverted} ${
          result.stats.stringsConverted === 1 ? 'value' : 'values'
        } (${result.stats.protectedTokens} protected).`
      );
    }
  }, [autoConvert, runConversion, input]);

  // Keyboard shortcut: Ctrl/Cmd + Enter triggers manual conversion
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleManualConvert();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualConvert]);

  const handleCopyOutput = useCallback(async () => {
    if (!output) {
      toast.error('There is no converted output to copy.');
      return;
    }
    try {
      await copyTextToClipboard(output);
      toast.success('Converted output copied to clipboard.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to copy output to clipboard.'
      );
    }
  }, [output]);

  const handleDownload = useCallback(() => {
    if (!output) {
      toast.error('There is no converted output to download.');
      return;
    }
    try {
      const filename = getDefaultFilename(extension, importedFilename);
      downloadTextFile(output, filename);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download converted file.');
    }
  }, [output, extension, importedFilename]);

  const handleImportFile = useCallback(
    async (file: File) => {
      if (!isSupportedUploadFile(file)) {
        toast.error(
          'Unsupported file type. Choose a .json, .yaml, .yml, .properties, or .txt file.'
        );
        return;
      }
      try {
        const text = await file.text();
        const ext = detectExtensionFromFilename(file.name) ?? detectExtensionFromContent(text);
        importContent(text, file.name, ext);
        toast.success(`Imported ${file.name}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to read the selected file.');
      }
    },
    [importContent]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleImportFile(file);
    }
    e.target.value = '';
  };

  const handleQuickExclude = useCallback(
    (selectedText: string) => {
      const res = quickExcludeText(selectedText);
      if (res.status === 'added') {
        toast.success(`Added "${res.pattern}" to Excluded Strings.`);
      } else if (res.status === 'reactivated') {
        toast.success(`Re-enabled "${res.pattern}" in Excluded Strings.`);
      } else if (res.status === 'exists') {
        toast.info(`"${res.pattern}" is already excluded.`);
      }
    },
    [quickExcludeText]
  );

  const handleJumpToLine = useCallback((line: number) => {
    if (jumpTimerRef.current) {
      window.clearTimeout(jumpTimerRef.current);
    }

    const applyFlash = (
      editor: monaco.editor.IStandaloneCodeEditor | null,
      collectionRef: React.MutableRefObject<monaco.editor.IEditorDecorationsCollection | null>,
      reveal: boolean
    ) => {
      if (!editor) return;
      const model = editor.getModel();
      if (!model) return;
      const targetLine = Math.max(1, Math.min(line, model.getLineCount()));
      if (reveal) {
        editor.revealLineInCenter(targetLine, monaco.editor.ScrollType.Smooth);
        editor.setPosition({ lineNumber: targetLine, column: 1 });
      }
      if (!collectionRef.current) {
        collectionRef.current = editor.createDecorationsCollection([]);
      }
      collectionRef.current.set([
        {
          range: new monaco.Range(targetLine, 1, targetLine, 1),
          options: {
            isWholeLine: true,
            className: 'mctext-jump-highlight',
          },
        },
      ]);
    };

    applyFlash(outputEditorRef.current, jumpOutputDecorationsRef, true);
    if (syncScrollRef.current) {
      const inputModel = inputEditorRef.current?.getModel();
      if (inputModel && line <= inputModel.getLineCount()) {
        applyFlash(inputEditorRef.current, jumpInputDecorationsRef, false);
      }
    }

    jumpTimerRef.current = window.setTimeout(() => {
      jumpOutputDecorationsRef.current?.clear();
      jumpInputDecorationsRef.current?.clear();
      jumpTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (jumpTimerRef.current) {
        window.clearTimeout(jumpTimerRef.current);
      }
      jumpOutputDecorationsRef.current?.clear();
      jumpInputDecorationsRef.current?.clear();
    };
  }, []);

  const handleConfirmClear = () => {
    clearAll();
    setClearDialogOpen(false);
    toast.success('Cleared both editors.');
  };

  const language = getMonacoLanguage(format);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100">
        <Toolbar
          extension={extension}
          onExtensionChange={setExtension}
          rules={rules}
          mode={mode}
          onToggleRule={toggleRule}
          onEnableAllRules={enableAllRules}
          onDisableAllRules={disableAllRules}
          onModeChange={setMode}
          exclusions={exclusions}
          onAddExclusion={addExclusion}
          onUpdateExclusion={updateExclusion}
          onRemoveExclusion={removeExclusion}
          onClearExclusions={clearExclusions}
          fieldNameExclusions={fieldNameExclusions}
          onAddFieldNameExclusion={addFieldNameExclusion}
          onUpdateFieldNameExclusion={updateFieldNameExclusion}
          onRemoveFieldNameExclusion={removeFieldNameExclusion}
          onClearFieldNameExclusions={clearFieldNameExclusions}
          keyPathFilter={keyPathFilter}
          availableKeyPaths={availableKeyPaths}
          onKeyPathModeChange={setKeyPathFilterMode}
          onAddKeyPathRule={addKeyPathRule}
          onUpdateKeyPathRule={updateKeyPathRule}
          onRemoveKeyPathRule={removeKeyPathRule}
          onClearKeyPathRules={clearKeyPathRules}
          presets={allPresets}
          activePresetId={activePresetId}
          isPresetModified={isPresetModified}
          onApplyPreset={(id) => {
            const applied = applyPreset(id);
            if (applied) {
              toast.success(`Applied preset "${applied.name}".`);
            }
          }}
          onSavePreset={(name) => {
            const created = saveCustomPreset(name);
            if (created) {
              toast.success(`Saved preset "${created.name}".`);
            }
          }}
          onUpdateCustomPreset={(id) => {
            const updated = updateCustomPreset(id);
            if (updated) {
              toast.success(`Updated preset "${updated.name}".`);
            }
          }}
          onDeleteCustomPreset={(id) => {
            deleteCustomPreset(id);
            toast.success('Deleted custom preset.');
          }}
          autoConvert={autoConvert}
          onAutoConvertChange={setAutoConvert}
          wrapText={wrapText}
          onWrapTextChange={setWrapText}
          fontSize={fontSize}
          onFontSizeChange={setFontSize}
          hasInput={input.length > 0}
          hasOutput={output.length > 0}
          isDirty={isDirty}
          onConvert={handleManualConvert}
          onCopyOutput={handleCopyOutput}
          onDownload={handleDownload}
          onRequestClear={() => setClearDialogOpen(true)}
        />

        <main className="flex min-h-0 flex-1 flex-col divide-y divide-zinc-800 lg:flex-row lg:divide-x lg:divide-y-0">
          <EditorPanel
            variant="input"
            value={input}
            language={language}
            extension={extension}
            fontSize={fontSize}
            wrapText={wrapText}
            onChange={setInput}
            onEditorMount={handleInputMount}
            onImportClick={() => fileInputRef.current?.click()}
            onLoadSample={() => {
              const sampleExt = extension === '.yml' ? '.yaml' : extension;
              loadSampleForExtension(extension);
              toast.success(`Loaded sample ${sampleExt} config.`);
            }}
            onFileDrop={(file) => void handleImportFile(file)}
            onQuickExclude={handleQuickExclude}
            importedFilename={importedFilename}
          />

          <EditorPanel
            variant="output"
            value={output}
            inputValue={input}
            language={language}
            format={format}
            extension={extension}
            fontSize={fontSize}
            wrapText={wrapText}
            onEditorMount={handleOutputMount}
            error={error}
            stats={stats}
            mode={mode}
            syncScroll={syncScroll}
            onToggleSyncScroll={() => setSyncScroll((prev) => !prev)}
            diffHighlights={diffHighlights}
            onToggleDiffHighlights={() => setDiffHighlights((prev) => !prev)}
            previewOpen={previewOpen}
            onTogglePreview={() => setPreviewOpen((prev) => !prev)}
            onJumpToLine={handleJumpToLine}
            isDirty={isDirty}
          />
        </main>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.yaml,.yml,.properties,.txt"
          className="hidden"
          onChange={handleFileInputChange}
          aria-label="Import configuration file"
        />

        <Dialog open={clearDialogOpen} onOpenChange={setClearDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Clear both editors?</DialogTitle>
              <DialogDescription>
                This will remove all content from the original input and converted output editors.
                This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setClearDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={handleConfirmClear}>
                Clear Editors
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Toaster />
      </div>
    </TooltipProvider>
  );
}
