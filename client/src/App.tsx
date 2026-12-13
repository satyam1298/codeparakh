import { useEffect, useRef, useState } from 'react';
import { Code2, Play, Settings, ShieldCheck, Trash2, Upload } from 'lucide-react';
import type {
  GeminiModelId,
  HealthResponse,
  ReviewReport,
  SampleSnippet,
  SupportedLanguage,
} from '../../shared/types.ts';
import { CodeEditor } from './components/CodeEditor.tsx';
import { ReportPanel } from './components/ReportPanel.tsx';
import { SettingsDialog } from './components/SettingsDialog.tsx';

const SESSION_KEY_STORAGE = 'codeparakh_gemini_api_key';

const LANGUAGES: { value: SupportedLanguage; label: string }[] = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'python', label: 'Python' },
  { value: 'cpp', label: 'C++' },
  { value: 'c', label: 'C' },
  { value: 'java', label: 'Java' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'sql', label: 'SQL' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
];

export function App() {
  const [code, setCode] = useState<string>('');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [filename, setFilename] = useState<string>('snippet.ts');
  const [model, setModel] = useState<GeminiModelId>('gemini-3.5-flash-lite');
  const [staticOnly, setStaticOnly] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [samples, setSamples] = useState<SampleSnippet[]>([]);
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [reviewedSnapshot, setReviewedSnapshot] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [activeLine, setActiveLine] = useState<number | null>(null);

  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>(() => sessionStorage.getItem(SESSION_KEY_STORAGE) ?? '');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: HealthResponse) => setHealth(data))
      .catch(() => setHealth(null));

    fetch('/api/samples')
      .then((res) => res.json())
      .then((data: { samples?: SampleSnippet[] }) => {
        const list = data.samples ?? [];
        setSamples(list);
        if (list.length > 0 && !code) {
          setCode(list[0].code);
          setLanguage(list[0].language);
          setFilename(list[0].filename);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveApiKey = (nextKey: string) => {
    setApiKey(nextKey);
    if (nextKey) {
      sessionStorage.setItem(SESSION_KEY_STORAGE, nextKey);
    } else {
      sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  };

  const handleLoadSample = (sample: SampleSnippet) => {
    setCode(sample.code);
    setLanguage(sample.language);
    setFilename(sample.filename);
    setReport(null);
    setError(null);
    setActiveLine(null);
  };

  const handleFileLoad = async (file: File) => {
    const text = await file.text();
    setCode(text);
    setFilename(file.name);
    setLanguage('auto');
    setReport(null);
    setError(null);
    setActiveLine(null);
  };

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  const handleCancelReview = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setError('Code review canceled. You can switch to Gemini 3.5 Flash-Lite or enable Static Only.');
  };

  const handleRunReview = async () => {
    if (!code.trim()) {
      setError('Enter or upload some source code before running a review.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 35_000);

    setLoading(true);
    setError(null);
    setActiveLine(null);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey.trim()) {
        headers['x-gemini-api-key'] = apiKey.trim();
      }

      const res = await fetch('/api/review', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          code,
          language,
          filename,
          model,
          staticOnly,
        }),
      });

      const payload = (await res.json()) as ReviewReport & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || `Review request failed (${res.status})`);
      }

      setReviewedSnapshot(code);
      setReport(payload);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Request timed out or was canceled. Try Gemini 3.5 Flash-Lite or Static Only.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to run code review.');
      }
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };

  const aiReady = Boolean(apiKey.trim() || health?.geminiConfigured);
  const lineCount = code ? code.split(/\r?\n/).length : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="brand-title">CodeParakh</h1>
            <p className="brand-subtitle">AI + Static Syntax, Bug &amp; Main-Function Reviewer</p>
          </div>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className="status-chip"
            onClick={() => setSettingsOpen(true)}
            title="Configure Gemini API key and check analyzer status"
          >
            <span className={`status-dot ${aiReady ? 'online' : 'offline'}`} />
            <span>{aiReady ? 'Gemini AI Ready' : 'Static Mode (Add Key)'}</span>
            <Settings size={13} />
          </button>

          <label className="control-group">
            <span className="control-label">Model</span>
            <select
              className="select-input"
              value={model}
              onChange={(e) => setModel(e.target.value as GeminiModelId)}
              disabled={staticOnly}
            >
              {(health?.supportedModels ?? [
                { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fast)', description: '' },
                { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', description: '' },
                { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro', description: '' },
              ]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="toggle-pill" title="Run fast local syntax & AST checks without calling Gemini API">
            <input
              type="checkbox"
              checked={staticOnly}
              onChange={(e) => setStaticOnly(e.target.checked)}
            />
            <span>Static Only</span>
          </label>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRunReview}
            disabled={loading || !code.trim()}
          >
            <Play size={15} />
            {loading ? 'Reviewing…' : 'Run Code Review'}
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="pane" aria-label="Source code input">
          <div className="pane-header">
            <div className="pane-title">
              <Code2 size={16} />
              <span>Source Code</span>
              {filename && <span className="filename-badge">{filename}</span>}
            </div>

            <div className="pane-actions">
              <select
                aria-label="Programming language"
                className="select-input"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>

              <input
                ref={fileInputRef}
                type="file"
                hidden
                accept=".ts,.tsx,.js,.jsx,.mjs,.py,.java,.cpp,.cc,.c,.h,.hpp,.go,.rs,.html,.css,.sql,.json,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileLoad(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Upload
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setCode('');
                  setReport(null);
                  setError(null);
                  setActiveLine(null);
                }}
                disabled={!code}
                title="Clear editor"
              >
                <Trash2 size={14} />
                Clear
              </button>
            </div>
          </div>

          {samples.length > 0 && (
            <div className="sample-strip" aria-label="Sample buggy snippets">
              <span className="sample-strip-label">Try sample:</span>
              {samples.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  className="sample-btn"
                  onClick={() => handleLoadSample(sample)}
                  title={sample.description}
                >
                  {sample.title}
                </button>
              ))}
            </div>
          )}

          <CodeEditor
            code={code}
            onChange={setCode}
            issues={report?.issues ?? []}
            activeLine={activeLine}
            onFileDrop={(file) => void handleFileLoad(file)}
            onSubmitShortcut={() => void handleRunReview()}
          />

          <div className="editor-footer">
            <span>{lineCount} lines • {code.length.toLocaleString()} chars</span>
            <span>Tip: Drop any code file here or press Ctrl+Enter to review</span>
          </div>
        </section>

        <section className="pane" aria-label="Code review report">
          <div className="pane-header">
            <div className="pane-title">
              <ShieldCheck size={16} />
              <span>Review Report</span>
            </div>
            {report && (
              <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                Reviewed {new Date(report.reviewedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <ReportPanel
            report={report}
            originalCode={reviewedSnapshot || code}
            loading={loading}
            elapsedSec={elapsedSec}
            onCancelReview={handleCancelReview}
            error={error}
            onJumpToLine={(line) => setActiveLine(line)}
            onApplyFixed={(fixed) => {
              setCode(fixed);
              setActiveLine(null);
            }}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </section>
      </main>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        onSaveApiKey={handleSaveApiKey}
        health={health}
      />
    </div>
  );
}
