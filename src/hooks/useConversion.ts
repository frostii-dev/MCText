import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PROTECTION_RULES,
  EMPTY_STATS,
  convertByFormat,
  normalizeFormat,
  type ConfigFormat,
  type ConversionError,
  type ConversionStats,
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
  autoConvert: boolean;
  wrapText: boolean;
  fontSize: number;
  error: ConversionError | null;
  stats: ConversionStats;
}

function buildInitialState(): InitialEditorState {
  const saved = loadSessionState();
  if (saved) {
    const savedFormat = normalizeFormat(saved.extension) ?? 'yaml';
    if (saved.autoConvert) {
      const result = convertByFormat(saved.input, savedFormat, {
        rules: saved.rules,
        mode: saved.mode,
      });
      return {
        extension: saved.extension,
        input: saved.input,
        output: result.ok ? result.output : '',
        importedFilename: saved.importedFilename,
        rules: saved.rules,
        mode: saved.mode,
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
  const defaultInput = getSampleConfig(defaultFormat);
  const initialResult = convertByFormat(defaultInput, defaultFormat, {
    rules: defaultRules,
    mode: defaultMode,
  });

  return {
    extension: defaultExt,
    input: defaultInput,
    output: initialResult.ok ? initialResult.output : '',
    importedFilename: null,
    rules: defaultRules,
    mode: defaultMode,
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
      importedFilename,
    };
  }, [input, output, extension, autoConvert, wrapText, fontSize, rules, mode, importedFilename]);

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
        importedFilename,
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [input, output, extension, autoConvert, wrapText, fontSize, rules, mode, importedFilename]);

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
    (source: string, targetFormat: ConfigFormat, activeRules: ProtectionRules, activeMode: TransformMode) => {
      const result = convertByFormat(source, targetFormat, {
        rules: activeRules,
        mode: activeMode,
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
    return executeConversion(input, format, rules, mode);
  }, [executeConversion, input, format, rules, mode]);

  // Debounced auto-convert whenever input, canonical format, rules, or mode change.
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
      executeConversion(input, format, rules, mode);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [input, format, rules, mode, autoConvert, executeConversion]);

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
        executeConversion(sample, targetFormat, rules, mode);
      } else {
        setIsDirty(true);
      }
    },
    [autoConvert, executeConversion, rules, mode]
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
        executeConversion(content, targetFormat, rules, mode);
      } else {
        setIsDirty(true);
      }
    },
    [autoConvert, executeConversion, extension, format, rules, mode]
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
