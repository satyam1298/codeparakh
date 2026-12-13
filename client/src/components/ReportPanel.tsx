import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Cpu,
  FileCode2,
  GitCompare,
  Layers,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { IssueCategory, IssueSeverity, ReviewReport } from '../../../shared/types.ts';
import { DiffView } from './DiffView.tsx';

interface ReportPanelProps {
  report: ReviewReport | null;
  originalCode: string;
  loading: boolean;
  elapsedSec: number;
  onCancelReview: () => void;
  error: string | null;
  onJumpToLine: (line: number) => void;
  onApplyFixed: (fixed: string) => void;
  onOpenSettings: () => void;
}

type ReportTab = 'issues' | 'main' | 'fix';

const TAB_LIST: { id: ReportTab; label: string }[] = [
  { id: 'issues', label: 'Issues & Bugs' },
  { id: 'main', label: 'Main Function & Purpose' },
  { id: 'fix', label: 'Fixed Code & Diff' },
];

export function ReportPanel({
  report,
  originalCode,
  loading,
  elapsedSec,
  onCancelReview,
  error,
  onJumpToLine,
  onApplyFixed,
  onOpenSettings,
}: ReportPanelProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('issues');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');

  const filteredIssues = useMemo(() => {
    if (!report) return [];
    return report.issues.filter((issue) => {
      if (categoryFilter !== 'all' && issue.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && issue.severity !== severityFilter) return false;
      return true;
    });
  }, [report, categoryFilter, severityFilter]);

  const counts = useMemo(() => {
    const c = { critical: 0, high: 0, medium: 0, low: 0 };
    if (!report) return c;
    for (const issue of report.issues) {
      if (issue.severity === 'critical') c.critical++;
      else if (issue.severity === 'high') c.high++;
      else if (issue.severity === 'medium') c.medium++;
      else c.low++;
    }
    return c;
  }, [report]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_LIST.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_LIST.length) % TAB_LIST.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_LIST.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = TAB_LIST[nextIdx];
      setActiveTab(targetTab.id);
      document.getElementById(`tab-${targetTab.id}`)?.focus();
    }
  };

  if (loading) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <Sparkles size={26} className="spin" />
        </div>
        <div>
          <h3 style={{ margin: '0 0 6px' }}>Analyzing your code… ({elapsedSec}s)</h3>
          <p style={{ margin: 0, color: 'var(--text-muted)', maxWidth: 380 }}>
            Running local syntax/AST validation and Gemini deep review for bugs, security flaws, and main function logic.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={onCancelReview}>
          Cancel Review
        </button>
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="empty-state">
        <div className="error-banner" style={{ borderRadius: 10, maxWidth: 460 }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <ShieldAlert size={26} />
        </div>
        <div>
          <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Ready to Inspect Code</h3>
          <p style={{ margin: 0, color: 'var(--text-muted)', maxWidth: 430 }}>
            Paste code, drag &amp; drop a file, or pick one of the buggy samples on the left, then click{' '}
            <strong>Run Code Review</strong> (or press <code>Ctrl+Enter</code>).
          </p>
        </div>
        <div className="feature-grid">
          <div className="feature-card">
            <h4>Missing Syntax &amp; Parse Errors</h4>
            <p>Catches unclosed braces, missing semicolons/colons, and malformed expressions via AST + compiler checks.</p>
          </div>
          <div className="feature-card">
            <h4>Bugs &amp; Security Flaws</h4>
            <p>Spots off-by-one loops, unhandled async promises, memory leaks, SQL injection, and XSS risks.</p>
          </div>
          <div className="feature-card">
            <h4>Main Function Breakdown</h4>
            <p>Explains what the code and its entry function do, inputs, outputs, and execution flow.</p>
          </div>
          <div className="feature-card">
            <h4>Fixed Code &amp; Diff</h4>
            <p>Generates a clean corrected version with a line-by-line diff you can load back in one click.</p>
          </div>
        </div>
      </div>
    );
  }

  const scoreClass = report.healthScore >= 80 ? 'good' : report.healthScore >= 50 ? 'warn' : 'bad';

  return (
    <div className="report-body">
      {error && (
        <div className="error-banner" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {report.aiNotice && (
        <div className="notice-banner">
          <span>{report.aiNotice}</span>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            Configure Key
          </button>
        </div>
      )}

      <div className="scorecard">
        <div className="score-main">
          <div className={`score-badge ${scoreClass}`} aria-label={`Health score ${report.healthScore} out of 100`}>
            <span className="score-number">{report.healthScore}</span>
            <span className="score-caption">Score</span>
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="verdict-text">{report.verdict}</p>
            <div className="meta-row">
              <span>Language: <strong>{report.detectedLanguage}</strong></span>
              <span>•</span>
              <span>Mode: <strong>{report.mode === 'hybrid' ? `AI (${report.modelUsed})` : 'Static Only'}</strong></span>
              <span>•</span>
              <span>{report.metrics.codeLines} LOC / {report.metrics.detectedFunctions} fn</span>
            </div>
          </div>
        </div>

        <div className="filter-bar">
          {counts.critical > 0 && <span className="badge critical">{counts.critical} Critical</span>}
          {counts.high > 0 && <span className="badge high">{counts.high} High</span>}
          {counts.medium > 0 && <span className="badge medium">{counts.medium} Medium</span>}
          {counts.low > 0 && <span className="badge low">{counts.low} Low</span>}
          {report.issues.length === 0 && <span className="badge source">0 Issues</span>}
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label="Review report sections">
        {TAB_LIST.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          const label = tab.id === 'issues' ? `${tab.label} (${report.issues.length})` : tab.label;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
            >
              {tab.id === 'issues' && <Bug size={14} />}
              {tab.id === 'main' && <Cpu size={14} />}
              {tab.id === 'fix' && <GitCompare size={14} />}
              {label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        aria-labelledby="tab-issues"
        className="tabpanel"
        hidden={activeTab !== 'issues'}
      >
        <div className="panel-inner">
          <div className="filter-bar" aria-label="Filter issues">
            {(['all', 'syntax', 'bug', 'security', 'flaw', 'performance', 'style'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`chip-btn${categoryFilter === cat ? ' active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat === 'all' ? 'All Categories' : cat}
              </button>
            ))}

            <select
              aria-label="Filter by severity"
              className="select-input"
              style={{ marginLeft: 'auto', padding: '4px 8px', fontSize: 12 }}
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | IssueSeverity)}
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical only</option>
              <option value="high">High only</option>
              <option value="medium">Medium only</option>
              <option value="low">Low only</option>
            </select>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="section-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={18} style={{ color: 'var(--success)' }} />
              <p>
                {report.issues.length === 0
                  ? 'No bugs, flaws, or syntax issues detected!'
                  : 'No issues match the selected filters.'}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <article key={issue.id} className={`issue-card ${issue.severity}`}>
                <div className="issue-top">
                  <div className="issue-title-row">
                    <span className={`badge ${issue.severity}`}>{issue.severity}</span>
                    <span className="badge neutral">{issue.category}</span>
                    <span className="badge source">{issue.source}</span>
                    <h4 className="issue-title">{issue.title}</h4>
                  </div>
                  <button
                    type="button"
                    className="line-jump-btn"
                    onClick={() => onJumpToLine(issue.line)}
                    title={`Jump to line ${issue.line}`}
                  >
                    Line {issue.line}
                    {issue.column ? `:${issue.column}` : ''}
                  </button>
                </div>

                <p className="issue-desc">{issue.description}</p>
                {issue.codeSnippet && <pre className="snippet-pre">{issue.codeSnippet}</pre>}
                <p className="issue-detail">
                  <strong>Why it matters:</strong> {issue.whyItMatters}
                </p>
                <p className="issue-detail">
                  <Wrench size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  <strong>Suggested fix:</strong> {issue.suggestedFix}
                </p>
              </article>
            ))
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby="tab-main"
        className="tabpanel"
        hidden={activeTab !== 'main'}
      >
        <div className="panel-inner">
          <div className="section-card">
            <h3>
              <FileCode2 size={15} />
              Overall Code Purpose
            </h3>
            <p>{report.mainFunction.purposeSummary}</p>
          </div>

          <div className="section-card">
            <h3>
              <Cpu size={15} />
              Main / Entry Function: <code style={{ color: 'var(--accent)' }}>{report.mainFunction.entryPointName}</code>
            </h3>
            <p>{report.mainFunction.entryPointExplanation}</p>
          </div>

          <div className="io-grid">
            <div className="section-card">
              <h3>Inputs</h3>
              <ul className="clean-list">
                {report.mainFunction.inputs.map((inp, i) => (
                  <li key={i}>{inp}</li>
                ))}
              </ul>
            </div>
            <div className="section-card">
              <h3>Outputs</h3>
              <ul className="clean-list">
                {report.mainFunction.outputs.map((out, i) => (
                  <li key={i}>{out}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="section-card">
            <h3>
              <Layers size={15} />
              Execution Flow
            </h3>
            <ol className="clean-list">
              {report.mainFunction.executionFlow.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="io-grid">
            <div className="section-card">
              <h3>Side Effects</h3>
              <ul className="clean-list">
                {report.mainFunction.sideEffects.map((effect, i) => (
                  <li key={i}>{effect}</li>
                ))}
              </ul>
            </div>
            <div className="section-card">
              <h3>Complexity &amp; Metrics</h3>
              <p>{report.mainFunction.complexityNote}</p>
            </div>
          </div>

          {report.mainFunction.keyFunctions.length > 0 && (
            <div className="section-card">
              <h3>Functions Detected</h3>
              <table className="fn-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Line</th>
                  </tr>
                </thead>
                <tbody>
                  {report.mainFunction.keyFunctions.map((fn, idx) => (
                    <tr key={`${fn.name}-${idx}`}>
                      <td><code>{fn.name}</code></td>
                      <td>{fn.role}</td>
                      <td>
                        {fn.line ? (
                          <button type="button" className="line-jump-btn" onClick={() => onJumpToLine(fn.line!)}>
                            L{fn.line}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby="tab-fix"
        className="tabpanel"
        hidden={activeTab !== 'fix'}
      >
        <DiffView
          originalCode={originalCode}
          fixedCode={report.fixedCode}
          fixSummary={report.fixSummary}
          onApplyFixed={onApplyFixed}
        />
      </div>
    </div>
  );
}
