import { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import type { HealthResponse } from '../../../shared/types.ts';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  apiKey: string;
  onSaveApiKey: (nextKey: string) => void;
  health: HealthResponse | null;
}

export function SettingsDialog({ open, onClose, apiKey, onSaveApiKey, health }: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draftKey, setDraftKey] = useState(apiKey);

  useEffect(() => {
    setDraftKey(apiKey);
  }, [apiKey, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveApiKey(draftKey.trim());
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-dialog-title"
      closedby="any"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
    >
      <h1 id="settings-dialog-title" className="dialog-title">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <KeyRound size={18} />
          Gemini API &amp; Analyzer Settings
        </span>
      </h1>

      <form onSubmit={handleSubmit}>
        <div className="dialog-body">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Server environment key:{' '}
            <strong style={{ color: health?.geminiConfigured ? 'var(--success)' : 'var(--medium)' }}>
              {health?.geminiConfigured ? 'Configured in .env' : 'Not set in .env'}
            </strong>
            <br />
            Local Python AST parser:{' '}
            <strong style={{ color: health?.pythonAvailable ? 'var(--success)' : 'var(--text-muted)' }}>
              {health?.pythonAvailable ? 'Available' : 'Fallback structural parser'}
            </strong>
          </p>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>
              Session Gemini API Key (optional override)
            </span>
            <input
              type="password"
              className="text-input"
              autoFocus
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="AIza... (stored only in this browser tab's sessionStorage)"
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
              Leave blank to use <code>GEMINI_API_KEY</code> from your server <code>.env</code> file.
            </span>
          </label>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save Settings
          </button>
        </div>
      </form>
    </dialog>
  );
}
