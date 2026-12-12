import { useMemo, useState } from 'react';
import { Check, Copy, ArrowLeftRight } from 'lucide-react';

interface DiffViewProps {
  originalCode: string;
  fixedCode: string;
  fixSummary: string[];
  onApplyFixed: (fixed: string) => void;
}

interface DiffLine {
  type: 'context' | 'added' | 'removed';
  text: string;
}

function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const m = a.length;
  const n = b.length;

  // Fallback for very large files to keep UI instant
  if (m * n > 250_000) {
    return b.map((line) => ({ type: 'added', text: line }));
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'context', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      result.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: 'removed', text: a[i++] });
  }
  while (j < n) {
    result.push({ type: 'added', text: b[j++] });
  }

  return result;
}

export function DiffView({ originalCode, fixedCode, fixSummary, onApplyFixed }: DiffViewProps) {
  const [viewMode, setViewMode] = useState<'diff' | 'clean'>('diff');
  const [copied, setCopied] = useState(false);

  const diffLines = useMemo(() => computeLineDiff(originalCode, fixedCode), [originalCode, fixedCode]);
  const hasChanges = originalCode.trim() !== fixedCode.trim();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fixedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="panel-inner">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
        <div className="filter-bar">
          <button
            type="button"
            className={`chip-btn${viewMode === 'diff' ? ' active' : ''}`}
            onClick={() => setViewMode('diff')}
          >
            Unified Diff
          </button>
          <button
            type="button"
            className={`chip-btn${viewMode === 'clean' ? ' active' : ''}`}
            onClick={() => setViewMode('clean')}
          >
            Clean Fixed Code
          </button>
        </div>

        <div className="pane-actions">
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy Fixed'}
          </button>
          {hasChanges && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onApplyFixed(fixedCode)}>
              <ArrowLeftRight size={14} />
              Load Fix into Editor
            </button>
          )}
        </div>
      </div>

      {fixSummary.length > 0 && (
        <div className="section-card">
          <h3>Fixes Applied</h3>
          <ul className="clean-list">
            {fixSummary.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {!hasChanges ? (
        <div className="section-card">
          <p>No code modifications generated yet (either no issues were found or AI fix is disabled in static-only mode).</p>
        </div>
      ) : viewMode === 'diff' ? (
        <div className="diff-box" aria-label="Unified diff of original and fixed code">
          {diffLines.map((line, idx) => {
            const sign = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';
            return (
              <div key={idx} className={`diff-line ${line.type}`}>
                <span className="diff-sign">{sign}</span>
                <span>{line.text || ' '}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <pre className="snippet-pre" style={{ padding: 14, fontSize: 12.5 }}>
          {fixedCode}
        </pre>
      )}
    </div>
  );
}
