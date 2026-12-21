import {useState} from 'react';

type DocumentKind = 'receipt' | 'reports' | 'attendance';

export function DocumentActions({kind, label, disabled = false}: {kind: DocumentKind; label: string; disabled?: boolean}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const desktop = window.gymos;

  async function savePdf() {
    if (!desktop?.savePdf) return;
    setSaving(true);
    setMessage('');
    setFailed(false);
    try {
      const result = await desktop.savePdf(kind, label);
      if (result === 'saved') setMessage('PDF saved.');
      if (result === 'invalid-extension') {
        setFailed(true);
        setMessage('Use a file name ending in .pdf and try again.');
      }
    } catch {
      setFailed(true);
      setMessage('The PDF could not be saved. Try again or choose another folder.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="document-actions no-print">
    <div className="document-action-buttons">
      {desktop?.savePdf && <button type="button" className="button primary" disabled={disabled || saving} onClick={savePdf}>{saving ? 'Saving…' : 'Save PDF'}</button>}
      <button type="button" className="button" disabled={disabled || saving} onClick={() => window.print()}>Print {kind}</button>
    </div>
    {message && <p role={failed ? 'alert' : 'status'} className={failed ? 'form-error' : undefined}>{message}</p>}
  </div>;
}
