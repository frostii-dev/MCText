import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PROTECTION_RULES,
  EMPTY_STATS,
  convertByFormat,
  normalizeFormat,
  type ConfigFormat,
  type ConversionError,
  type ConversionStats,
  type ExclusionRule,
  type FileExtension,
  type ProtectionRuleKey,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/engine';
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
  autoConvert: boolean;
  wrapText: boolean;
  fontSize: number;
  error: ConversionError | null;
  stats: ConversionStats;
}

function createExclusionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `excl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialState(): InitialEditorState {
  const saved = loadSessionState();
  if (saved) {
    const savedFormat = normalizeFormat(saved.extension) ?? 'yaml';
    if (saved.autoConvert) {
      const result = convertByFormat(saved.input, savedFormat, {
        rules: saved.rules,
        mode: saved.mode,
        exclusions: saved.exclusions,
      });
      return {
        extension: saved.extension,
        input: saved.input,
        output: result.ok ? result.output : '',
        importedFilename: saved.importedFilename,
        rules: saved.rules,
        mode: saved.mode,
        exclusions: saved.exclusions,
        autoConvert: saved.autoConvert,
        wrapText: saved.wrapText,
        fontSize: saved.fontSize,
        error: result.ok ? null : result.error,
        stats: result.ok ? result.stats : { ...EMPTY_STATS },
      };
    }

    return {
      extension: saved.extension,
      input: saved.input,
      output: saved.output,
      importedFilename: saved.importedFilename,
      rules: saved.rules,
      mode: saved.mode,
      exclusions: saved.exclusions,
      autoConvert: saved.autoConvert,
      wrapText: saved.wrapText,
      fontSize: saved.fontSize,
      error: null,
      stats: { ...EMPTY_STATS },
    };
  }

  const defaultExt: FileExtension = '.yaml';
  const defaultFormat: ConfigFormat = 'yaml';
  const defaultRules: ProtectionRules = { ...DEFAULT_PROTECTION_RULES };
  const defaultMode: TransformMode = 'smallCaps';
  const defaultExclusions: ExclusionRule[] = [];
  const defaultInput = getSampleConfig(defaultFormat);
  const initialResult = convertByFormat(defaultInput, defaultFormat, {
    rules: defaultRules,
    mode: defaultMode,
    exclusions: defaultExclusions,
  });

  return {
    extension: defaultExt,
    input: defaultInput,
    output: initialResult.ok ? initialResult.output : '',
    importedFilename: null,
    rules: defaultRules,
    mode: defaultMode,
    exclusions: defaultExclusions,
    autoConvert: true,
    wrapText: false,
    fontSize: 13,
    error: initialResult.ok ? null : initialResult.error,
    stats: initialResult.stats,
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
  const [autoConvert, setAutoConvert] = useState<boolean>(initial.autoConvert);
  const [wrapText, setWrapText] = useState<boolean>(initial.wrapText);
  const [fontSize, setFontSize] = useState<number>(initial.fontSize);
  const [error, setError] = useState<ConversionError | null>(initial.error);
  const [stats, setStats] = useState<ConversionStats>(initial.stats);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  const isFirstAutoRunRef = useRef(true);
  const latestSnapshotRef = useRef<Omit<PersistedSessionState, 'version'>>({
    input: initial.input,
    output: initial.output,
    extension: initial.extension,
    autoConvert: initial.autoConvert,
    wrapText: initial.wrapText,
    fontSize: initial.fontSize,
    rules: initial.rules,
    mode: initial.mode,
    exclusions: initial.exclusions,
    importedFilename: initial.importedFilename,
  });

  useEffect(() => {
    latestSnapshotRef.current = {
      input,
      output,
      extension,
      autoConvert,
      wrapText,
      fontSize,
      rules,
      mode,
      exclusions,
      importedFilename,
    };
  }, [
    input,
    output,
    extension,
    autoConvert,
    wrapText,
    fontSize,
    rules,
    mode,
    exclusions,
    importedFilename,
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
        rules,
        mode,
        exclusions,
        importedFilename,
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
    rules,
    mode,
    exclusions,
    importedFilename,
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
      activeExclusions: ExclusionRule[]
    ) => {
      const result = convertByFormat(source, targetFormat, {
        rules: activeRules,
        mode: activeMode,
        exclusions: activeExclusions,
      });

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
    return executeConversion(input, format, rules, mode, exclusions);
  }, [executeConversion, input, format, rules, mode, exclusions]);

  // Debounced auto-convert whenever input, canonical format, rules, mode, or exclusions change.
  useEffect(() => {
    if (isFirstAutoRunRef.current) {
      isFirstAutoRunRef.current = false;
      return;
    }

    if (!autoConvert) {
      setIsDirty(true);
      return;
    }

    const timer = window.setTimeout(() => {
      executeConversion(input, format, rules, mode, exclusions);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [input, format, rules, mode, exclusions, autoConvert, executeConversion]);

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
    const id = createExclusionId();
    setExclusions((prev) => [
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

  const updateExclusion = useCallback(
    (id: string, patch: Partial<Pick<ExclusionRule, 'pattern' | 'mode' | 'enabled'>>) => {
      setExclusions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const removeExclusion = useCallback((id: string) => {
    setExclusions((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setInput('');
    setOutput('');
    setError(null);
    setStats({ ...EMPTY_STATS });
    setImportedFilename(null);
    setIsDirty(false);

    saveSessionState({
      ...latestSnapshotRef.current,
      input: '',
      output: '',
      importedFilename: null,
    });
  }, []);

  const loadSampleForExtension = useCallback(
    (ext: FileExtension) => {
      const targetFormat = normalizeFormat(ext) ?? 'yaml';
      const sample = getSampleConfig(targetFormat);
      setExtension(ext);
      setInput(sample);
      setImportedFilename(null);
      if (autoConvert) {
        executeConversion(sample, targetFormat, rules, mode, exclusions);
      } else {
        setIsDirty(true);
      }
    },
    [autoConvert, executeConversion, rules, mode, exclusions]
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
      if (autoConvert) {
        executeConversion(content, targetFormat, rules, mode, exclusions);
      } else {
        setIsDirty(true);
      }
    },
    [autoConvert, executeConversion, extension, format, rules, mode, exclusions]
  );

  return {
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
