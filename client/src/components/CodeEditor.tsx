import { useEffect, useMemo, useRef, useState } from 'react';
import type { CodeIssue, IssueSeverity } from '../../../shared/types.ts';

interface CodeEditorProps {
  code: string;
  onChange: (nextCode: string) => void;
  issues: CodeIssue[];
  activeLine: number | null;
  onFileDrop: (file: File) => void;
  onSubmitShortcut: () => void;
}

const SEVERITY_PRIORITY: Record<IssueSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function CodeEditor({
  code,
  onChange,
  issues,
  activeLine,
  onFileDrop,
  onSubmitShortcut,
}: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const lines = useMemo(() => code.split(/\r?\n/), [code]);

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, IssueSeverity>();
    for (const issue of issues) {
      const current = map.get(issue.line);
      if (!current || SEVERITY_PRIORITY[issue.severity] < SEVERITY_PRIORITY[current]) {
        map.set(issue.line, issue.severity);
      }
    }
    return map;
  }, [issues]);

  useEffect(() => {
    if (!activeLine || !textareaRef.current) return;
    const lineHeight = 22;
    const targetTop = Math.max(0, (activeLine - 4) * lineHeight);
    textareaRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    if (gutterRef.current) {
      gutterRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, [activeLine]);

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onSubmitShortcut();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = code.slice(0, start) + '  ' + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div
      className={`editor-wrapper${dragActive ? ' drag-active' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onFileDrop(file);
      }}
    >
      <div className="editor-gutter" ref={gutterRef} aria-hidden="true">
        {lines.map((_, idx) => {
          const lineNumber = idx + 1;
          const sev = lineSeverityMap.get(lineNumber);
          const isActive = activeLine === lineNumber;
          const classes = ['gutter-row'];
          if (isActive) classes.push('active-line');
          else if (sev === 'critical') classes.push('has-critical');
          else if (sev === 'high') classes.push('has-high');
          else if (sev === 'medium') classes.push('has-medium');

          return (
            <div key={lineNumber} className={classes.join(' ')}>
              {sev && <span className={`issue-dot ${sev}`} />}
              <span>{lineNumber}</span>
            </div>
          );
        })}
      </div>

      <textarea
        ref={textareaRef}
        className="editor-textarea"
        aria-label="Source code editor"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        value={code}
        onChange={(e) => onChange(e.target.value)}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        placeholder="Paste source code here, upload a file, or pick a sample above..."
      />
    </div>
  );
}
