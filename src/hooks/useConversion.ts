import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_KEY_PATH_FILTER,
  DEFAULT_PROTECTION_RULES,
  EMPTY_STATS,
  convertByFormat,
  extractConfigKeyPaths,
  normalizeFormat,
  type ConfigFormat,
  type ConversionError,
  type ConversionPreset,
  type ConversionStats,
  type ExclusionRule,
  type FieldNameExclusion,
  type FileExtension,
  type KeyPathFilterConfig,
  type KeyPathFilterMode,
  type KeyPathRule,
  type ProtectionRuleKey,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/engine';
import {
  BUILT_IN_PRESETS,
  cloneKeyPathFilter,
  clonePresetSnapshot,
  doesStateMatchPreset,
} from '../lib/presets';
import { detectExtensionFromFilename } from '../lib/fileHandling';
import { getSampleConfig } from '../lib/samples';
import {
  loadSessionState,
  saveSessionState,
  type PersistedSessionState,
} from '../lib/sessionStorage';

interface InitialEditorState {
  extension: FileExtension;
  input: string;
  output: string;
  importedFilename: string | null;
  rules: ProtectionRules;
  mode: TransformMode;
  exclusions: ExclusionRule[];
  fieldNameExclusions: FieldNameExclusion[];
  keyPathFilter: KeyPathFilterConfig;
  customPresets: ConversionPreset[];
  activePresetId: string | null;
  previewOpen: boolean;
  syncScroll: boolean;
  diffHighlights: boolean;
  autoConvert: boolean;
  wrapText: boolean;
  fontSize: number;
  error: ConversionError | null;
  stats: ConversionStats;
  isDirty: boolean;
}

function createEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialState(): InitialEditorState {
  const saved = loadSessionState();
  if (saved) {
    const savedFormat = normalizeFormat(saved.extension) ?? 'yaml';
    let restoredOutput = saved.output;
    let restoredError: ConversionError | null = null;
    let restoredStats: ConversionStats = saved.stats ?? { ...EMPTY_STATS };

    // Only compute conversion during restore if stats were missing (e.g. legacy v1-v3 migration)
    // or if output is missing for non-empty input under Auto Convert. Never overwrite restored output.
    if (saved.input.length > 0 && saved.autoConvert && (saved.stats === null || saved.output.length === 0)) {
      const result = convertByFormat(
        saved.input,
        savedFormat,
        {
          rules: saved.rules,
          mode: saved.mode,
          exclusions: saved.exclusions,
          keyPathFilter: saved.keyPathFilter,
        },
        saved.fieldNameExclusions
      );
      restoredError = result.ok ? null : result.error;
      restoredStats = result.ok ? result.stats : { ...EMPTY_STATS };
      if (saved.output.length === 0 && result.ok) {
        restoredOutput = result.output;
      }
    }

    return {
      extension: saved.extension,
      input: saved.input,
      output: restoredOutput,
      importedFilename: saved.importedFilename,
      rules: saved.rules,
      mode: saved.mode,
      exclusions: saved.exclusions,
      fieldNameExclusions: saved.fieldNameExclusions,
      keyPathFilter: saved.keyPathFilter,
      customPresets: saved.presets,
      activePresetId: saved.activePresetId,
      previewOpen: saved.previewOpen,
      syncScroll: saved.syncScroll,
      diffHighlights: saved.diffHighlights,
      autoConvert: saved.autoConvert,
      wrapText: saved.wrapText,
      fontSize: saved.fontSize,
      error: restoredError,
      stats: restoredStats,
      isDirty: saved.isDirty,
    };
  }

  const defaultExt: FileExtension = '.yaml';
  const defaultFormat: ConfigFormat = 'yaml';
  const defaultRules: ProtectionRules = { ...DEFAULT_PROTECTION_RULES };
  const defaultMode: TransformMode = 'smallCaps';
  const defaultExclusions: ExclusionRule[] = [];
  const defaultFieldNameExclusions: FieldNameExclusion[] = [];
  const defaultKeyPathFilter: KeyPathFilterConfig = cloneKeyPathFilter(DEFAULT_KEY_PATH_FILTER);
  const defaultInput = getSampleConfig(defaultFormat);
  const initialResult = convertByFormat(
    defaultInput,
    defaultFormat,
    {
      rules: defaultRules,
      mode: defaultMode,
      exclusions: defaultExclusions,
      keyPathFilter: defaultKeyPathFilter,
    },
    defaultFieldNameExclusions
  );

  return {
    extension: defaultExt,
    input: defaultInput,
    output: initialResult.ok ? initialResult.output : '',
    importedFilename: null,
    rules: defaultRules,
    mode: defaultMode,
    exclusions: defaultExclusions,
    fieldNameExclusions: defaultFieldNameExclusions,
    keyPathFilter: defaultKeyPathFilter,
    customPresets: [],
    activePresetId: 'builtin-default-safe',
    previewOpen: true,
    syncScroll: true,
    diffHighlights: true,
    autoConvert: true,
    wrapText: false,
    fontSize: 13,
    error: initialResult.ok ? null : initialResult.error,
    stats: initialResult.stats,
    isDirty: false,
  };
}

export function useConversion() {
  const initialRef = useRef<InitialEditorState | null>(null);
  if (initialRef.current === null) {
    initialRef.current = buildInitialState();
  }
  const initial = initialRef.current;

  const [extension, setExtension] = useState<FileExtension>(initial.extension);
  const format: ConfigFormat = useMemo(() => normalizeFormat(extension) ?? 'yaml', [extension]);

  const [input, setInput] = useState<string>(initial.input);
  const [output, setOutput] = useState<string>(initial.output);
  const [importedFilename, setImportedFilename] = useState<string | null>(
    initial.importedFilename
  );
  const [rules, setRules] = useState<ProtectionRules>(initial.rules);
  const [mode, setMode] = useState<TransformMode>(initial.mode);
  const [exclusions, setExclusions] = useState<ExclusionRule[]>(initial.exclusions);
  const [fieldNameExclusions, setFieldNameExclusions] = useState<FieldNameExclusion[]>(
    initial.fieldNameExclusions
  );
  const [keyPathFilter, setKeyPathFilter] = useState<KeyPathFilterConfig>(initial.keyPathFilter);
  const [customPresets, setCustomPresets] = useState<ConversionPreset[]>(initial.customPresets);
  const [activePresetId, setActivePresetId] = useState<string | null>(initial.activePresetId);
  const [previewOpen, setPreviewOpen] = useState<boolean>(initial.previewOpen);
  const [syncScroll, setSyncScroll] = useState<boolean>(initial.syncScroll);
  const [diffHighlights, setDiffHighlights] = useState<boolean>(initial.diffHighlights);
  const [autoConvert, setAutoConvert] = useState<boolean>(initial.autoConvert);
  const [wrapText, setWrapText] = useState<boolean>(initial.wrapText);
  const [fontSize, setFontSize] = useState<number>(initial.fontSize);
  const [error, setError] = useState<ConversionError | null>(initial.error);
  const [stats, setStats] = useState<ConversionStats>(initial.stats);
  const [isDirty, setIsDirty] = useState<boolean>(initial.isDirty);

  const lastAutoConvertDepsRef = useRef({
    input: initial.input,
    format: normalizeFormat(initial.extension) ?? 'yaml',
    rules: initial.rules,
    mode: initial.mode,
    exclusions: initial.exclusions,
    fieldNameExclusions: initial.fieldNameExclusions,
    keyPathFilter: initial.keyPathFilter,
    autoConvert: initial.autoConvert,
  });

  const latestSnapshotRef = useRef<Omit<PersistedSessionState, 'version'>>({
    input: initial.input,
    output: initial.output,
    extension: initial.extension,
    autoConvert: initial.autoConvert,
    wrapText: initial.wrapText,
    fontSize: initial.fontSize,
    syncScroll: initial.syncScroll,
    diffHighlights: initial.diffHighlights,
    rules: initial.rules,
    mode: initial.mode,
    exclusions: initial.exclusions,
    fieldNameExclusions: initial.fieldNameExclusions,
    keyPathFilter: initial.keyPathFilter,
    presets: initial.customPresets,
    activePresetId: initial.activePresetId,
    previewOpen: initial.previewOpen,
    previewMode: 'chat',
    importedFilename: initial.importedFilename,
    isDirty: initial.isDirty,
    stats: initial.stats,
  });

  useEffect(() => {
    latestSnapshotRef.current = {
      input,
      output,
      extension,
      autoConvert,
      wrapText,
      fontSize,
      syncScroll,
      diffHighlights,
      rules,
      mode,
      exclusions,
      fieldNameExclusions,
      keyPathFilter,
      presets: customPresets,
      activePresetId,
      previewOpen,
      previewMode: 'chat',
      importedFilename,
      isDirty,
      stats,
    };
  }, [
    input,
    output,
    extension,
    autoConvert,
    wrapText,
    fontSize,
    syncScroll,
    diffHighlights,
    rules,
    mode,
    exclusions,
    fieldNameExclusions,
    keyPathFilter,
    customPresets,
    activePresetId,
    previewOpen,
    importedFilename,
    isDirty,
    stats,
  ]);

  // Debounced persistence to sessionStorage to avoid excessive writes while typing.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveSessionState({
        input,
        output,
        extension,
        autoConvert,
        wrapText,
        fontSize,
        syncScroll,
        diffHighlights,
        rules,
        mode,
        exclusions,
        fieldNameExclusions,
        keyPathFilter,
        presets: customPresets,
        activePresetId,
        previewOpen,
        previewMode: 'chat',
        importedFilename,
        isDirty,
        stats,
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    input,
    output,
    extension,
    autoConvert,
    wrapText,
    fontSize,
    syncScroll,
    diffHighlights,
    rules,
    mode,
    exclusions,
    fieldNameExclusions,
    keyPathFilter,
    customPresets,
    activePresetId,
    previewOpen,
    importedFilename,
    isDirty,
    stats,
  ]);

  // Flush latest state immediately if the user refreshes/closes before debounce fires.
  useEffect(() => {
    const flush = () => {
      saveSessionState(latestSnapshotRef.current);
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  const executeConversion = useCallback(
    (
      source: string,
      targetFormat: ConfigFormat,
      activeRules: ProtectionRules,
      activeMode: TransformMode,
      activeExclusions: ExclusionRule[],
      activeKeyPathFilter: KeyPathFilterConfig,
      activeFieldNameExclusions: FieldNameExclusion[]
    ) => {
      const result = convertByFormat(
        source,
        targetFormat,
        {
          rules: activeRules,
          mode: activeMode,
          exclusions: activeExclusions,
          keyPathFilter: activeKeyPathFilter,
        },
        activeFieldNameExclusions
      );

      if (result.ok) {
        setOutput(result.output);
        setError(null);
        setStats(result.stats);
      } else {
        setOutput('');
        setError(result.error);
        setStats({ ...EMPTY_STATS });
      }
      setIsDirty(false);
      return result;
    },
    []
  );

  const runConversion = useCallback(() => {
    return executeConversion(
      input,
      format,
      rules,
      mode,
      exclusions,
      keyPathFilter,
      fieldNameExclusions
    );
  }, [executeConversion, input, format, rules, mode, exclusions, keyPathFilter, fieldNameExclusions]);

  // Debounced auto-convert whenever input, canonical format, rules, mode, exclusions,
  // field-name exclusions, or key paths change.
  // Dependency snapshot comparison prevents initial mount / StrictMode double-mount conversion loops.
  useEffect(() => {
    const prev = lastAutoConvertDepsRef.current;
    if (
      prev.input === input &&
      prev.format === format &&
      prev.rules === rules &&
      prev.mode === mode &&
      prev.exclusions === exclusions &&
      prev.fieldNameExclusions === fieldNameExclusions &&
      prev.keyPathFilter === keyPathFilter &&
      prev.autoConvert === autoConvert
    ) {
      return;
    }

    lastAutoConvertDepsRef.current = {
      input,
      format,
      rules,
      mode,
      exclusions,
      fieldNameExclusions,
      keyPathFilter,
      autoConvert,
    };

    if (!autoConvert) {
      setIsDirty(true);
      return;
    }

    const timer = window.setTimeout(() => {
      executeConversion(
        input,
        format,
        rules,
        mode,
        exclusions,
        keyPathFilter,
        fieldNameExclusions
      );
    }, 220);

    return () => window.clearTimeout(timer);
  }, [
    input,
    format,
    rules,
    mode,
    exclusions,
    fieldNameExclusions,
    keyPathFilter,
    autoConvert,
    executeConversion,
  ]);

  const availableKeyPaths = useMemo(
    () => extractConfigKeyPaths(input, format),
    [input, format]
  );

  const allPresets = useMemo(
    () => [...BUILT_IN_PRESETS, ...customPresets],
    [customPresets]
  );

  const activePreset = useMemo(
    () => (activePresetId ? allPresets.find((p) => p.id === activePresetId) ?? null : null),
    [allPresets, activePresetId]
  );

  const isPresetModified = useMemo(() => {
    if (!activePreset) return false;
    return !doesStateMatchPreset(
      { mode, rules, exclusions, keyPathFilter, fieldNameExclusions },
      activePreset
    );
  }, [activePreset, mode, rules, exclusions, keyPathFilter, fieldNameExclusions]);

  const toggleRule = useCallback((key: ProtectionRuleKey) => {
    setRules((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const enableAllRules = useCallback(() => {
    setRules({ ...DEFAULT_PROTECTION_RULES });
  }, []);

  const disableAllRules = useCallback(() => {
    setRules({
      colorCodes: false,
      angleBrackets: false,
      curlyBraces: false,
      percentPlaceholders: false,
      squareBrackets: false,
      hexColors: false,
    });
  }, []);

  const addExclusion = useCallback((): string => {
    const id = createEntityId('excl');
    setExclusions((prev) => [
      ...prev,
      {
        id,
        pattern: '',
        mode: 'exact',
        enabled: true,
        negate: false,
      },
    ]);
    return id;
  }, []);

  const updateExclusion = useCallback(
    (
      id: string,
      patch: Partial<Pick<ExclusionRule, 'pattern' | 'mode' | 'enabled' | 'negate'>>
    ) => {
      setExclusions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const removeExclusion = useCallback((id: string) => {
    setExclusions((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearExclusions = useCallback(() => {
    setExclusions([]);
  }, []);

  const addFieldNameExclusion = useCallback((): string => {
    const id = createEntityId('fne');
    setFieldNameExclusions((prev) => [
      ...prev,
      {
        id,
        pattern: '',
        mode: 'exact',
        enabled: true,
      },
    ]);
    return id;
  }, []);

  const updateFieldNameExclusion = useCallback(
    (
      id: string,
      patch: Partial<Pick<FieldNameExclusion, 'pattern' | 'mode' | 'enabled'>>
    ) => {
      setFieldNameExclusions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const removeFieldNameExclusion = useCallback((id: string) => {
    setFieldNameExclusions((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearFieldNameExclusions = useCallback(() => {
    setFieldNameExclusions([]);
  }, []);

  const quickExcludeText = useCallback(
    (rawPattern: string): { status: 'added' | 'reactivated' | 'exists' | 'empty'; pattern: string } => {
      const pattern = rawPattern.trim();
      if (!pattern) {
        return { status: 'empty', pattern: '' };
      }

      const existing = exclusions.find(
        (item) => item.mode === 'exact' && !item.negate && item.pattern === pattern
      );
      if (existing) {
        if (existing.enabled) {
          return { status: 'exists', pattern };
        }
        setExclusions((prev) =>
          prev.map((item) => (item.id === existing.id ? { ...item, enabled: true } : item))
        );
        return { status: 'reactivated', pattern };
      }

      const id = createEntityId('excl');
      setExclusions((prev) => [
        ...prev,
        {
          id,
          pattern,
          mode: 'exact',
          enabled: true,
          negate: false,
        },
      ]);
      return { status: 'added', pattern };
    },
    [exclusions]
  );

  const setKeyPathFilterMode = useCallback((nextMode: KeyPathFilterMode) => {
    setKeyPathFilter((prev) => ({ ...prev, mode: nextMode }));
  }, []);

  const addKeyPathRule = useCallback((pattern = ''): string => {
    const id = createEntityId('kp');
    setKeyPathFilter((prev) => ({
      ...prev,
      rules: [
        ...prev.rules,
        {
          id,
          pattern,
          enabled: true,
        },
      ],
    }));
    return id;
  }, []);

  const updateKeyPathRule = useCallback(
    (id: string, patch: Partial<Pick<KeyPathRule, 'pattern' | 'enabled'>>) => {
      setKeyPathFilter((prev) => ({
        ...prev,
        rules: prev.rules.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    },
    []
  );

  const removeKeyPathRule = useCallback((id: string) => {
    setKeyPathFilter((prev) => ({
      ...prev,
      rules: prev.rules.filter((item) => item.id !== id),
    }));
  }, []);

  const clearKeyPathRules = useCallback(() => {
    setKeyPathFilter((prev) => ({
      ...prev,
      rules: [],
    }));
  }, []);

  const applyPreset = useCallback(
    (presetId: string): ConversionPreset | null => {
      const target = [...BUILT_IN_PRESETS, ...customPresets].find((p) => p.id === presetId);
      if (!target) return null;
      const snapshot = clonePresetSnapshot(target);
      setMode(snapshot.mode);
      setRules(snapshot.rules);
      setExclusions(snapshot.exclusions);
      setFieldNameExclusions(snapshot.fieldNameExclusions);
      setKeyPathFilter(snapshot.keyPathFilter);
      setActivePresetId(target.id);
      return target;
    },
    [customPresets]
  );

  const saveCustomPreset = useCallback(
    (rawName: string): ConversionPreset | null => {
      const trimmed = rawName.trim();
      if (!trimmed) return null;
      const id = createEntityId('preset');
      const snapshot = clonePresetSnapshot({
        id,
        name: trimmed,
        mode,
        rules,
        exclusions,
        keyPathFilter,
        fieldNameExclusions,
      });
      const created: ConversionPreset = {
        id,
        name: trimmed,
        builtIn: false,
        ...snapshot,
      };
      setCustomPresets((prev) => [...prev, created]);
      setActivePresetId(id);
      return created;
    },
    [mode, rules, exclusions, keyPathFilter, fieldNameExclusions]
  );

  const updateCustomPreset = useCallback(
    (presetId: string): ConversionPreset | null => {
      let updatedPreset: ConversionPreset | null = null;
      const snapshot = clonePresetSnapshot({
        id: presetId,
        name: '',
        mode,
        rules,
        exclusions,
        keyPathFilter,
        fieldNameExclusions,
      });
      setCustomPresets((prev) =>
        prev.map((item) => {
          if (item.id !== presetId || item.builtIn) return item;
          updatedPreset = {
            ...item,
            ...snapshot,
          };
          return updatedPreset;
        })
      );
      if (updatedPreset) {
        setActivePresetId(presetId);
      }
      return updatedPreset;
    },
    [mode, rules, exclusions, keyPathFilter, fieldNameExclusions]
  );

  const deleteCustomPreset = useCallback((presetId: string) => {
    setCustomPresets((prev) => prev.filter((item) => item.id !== presetId));
    setActivePresetId((prev) => (prev === presetId ? null : prev));
  }, []);

  const clearAll = useCallback(() => {
    const emptyStats = { ...EMPTY_STATS };
    setInput('');
    setOutput('');
    setError(null);
    setStats(emptyStats);
    setImportedFilename(null);
    setIsDirty(false);

    lastAutoConvertDepsRef.current = {
      ...lastAutoConvertDepsRef.current,
      input: '',
    };

    saveSessionState({
      ...latestSnapshotRef.current,
      input: '',
      output: '',
      importedFilename: null,
      isDirty: false,
      stats: emptyStats,
    });
  }, []);

  const selectExtension = useCallback(
    (next: FileExtension) => {
      if (next === '.yaml' && importedFilename) {
        const importedExt = detectExtensionFromFilename(importedFilename);
        if (importedExt === '.yml') {
          setExtension('.yml');
          return;
        }
      }
      setExtension(next);
    },
    [importedFilename]
  );

  const loadSampleForExtension = useCallback(
    (ext: FileExtension) => {
      const targetFormat = normalizeFormat(ext) ?? 'yaml';
      const targetExt: FileExtension = ext === '.yml' ? '.yaml' : ext;
      const sample = getSampleConfig(targetFormat);
      setExtension(targetExt);
      setInput(sample);
      setImportedFilename(null);
      lastAutoConvertDepsRef.current = {
        input: sample,
        format: targetFormat,
        rules,
        mode,
        exclusions,
        fieldNameExclusions,
        keyPathFilter,
        autoConvert,
      };
      if (autoConvert) {
        executeConversion(
          sample,
          targetFormat,
          rules,
          mode,
          exclusions,
          keyPathFilter,
          fieldNameExclusions
        );
      } else {
        setIsDirty(true);
      }
    },
    [autoConvert, executeConversion, rules, mode, exclusions, keyPathFilter, fieldNameExclusions]
  );

  const importContent = useCallback(
    (content: string, filename: string, detectedExt: FileExtension | null) => {
      const targetExt = detectedExt ?? extension;
      const targetFormat = normalizeFormat(targetExt) ?? format;
      setInput(content);
      setImportedFilename(filename);
      if (detectedExt && detectedExt !== extension) {
        setExtension(detectedExt);
      }
      lastAutoConvertDepsRef.current = {
        input: content,
        format: targetFormat,
        rules,
        mode,
        exclusions,
        fieldNameExclusions,
        keyPathFilter,
        autoConvert,
      };
      if (autoConvert) {
        executeConversion(
          content,
          targetFormat,
          rules,
          mode,
          exclusions,
          keyPathFilter,
          fieldNameExclusions
        );
      } else {
        setIsDirty(true);
      }
    },
    [
      autoConvert,
      executeConversion,
      extension,
      format,
      rules,
      mode,
      exclusions,
      keyPathFilter,
      fieldNameExclusions,
    ]
  );

  return {
    input,
    setInput,
    output,
    extension,
    setExtension: selectExtension,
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
    activePreset,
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
  };
}
