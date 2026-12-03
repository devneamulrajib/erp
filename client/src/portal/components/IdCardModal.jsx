import { useEffect, useState } from 'react';
import { Download, FileText, ImageDown, Loader2, X } from 'lucide-react';
import EmployeeIdCard from './EmployeeIdCard';
import { downloadIdCardImage, downloadIdCardPdf } from '../utils/idCardExport';

const TAP = '[-webkit-tap-highlight-color:transparent] touch-manipulation';

// Dashboard ID card popup: shows the flip card and offers Image / PDF downloads.
// Stays on the dashboard (no navigation).
export default function IdCardModal({ open, profile, onClose }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  async function run(kind) {
    if (!profile || busy) return;
    setBusy(kind);
    setError('');
    try {
      if (kind === 'png') await downloadIdCardImage(profile);
      else await downloadIdCardPdf(profile);
    } catch {
      setError('Could not create the file. Please try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="My ID card">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-slate-900/50" />
      <div className="relative w-full sm:max-w-sm bg-cream rounded-t-3xl sm:rounded-3xl px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-base font-semibold text-slate-900">My ID card</p>
            <p className="text-xs text-slate-500">Tap the card to see the back</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={`w-9 h-9 rounded-full bg-white border border-stone-200 flex items-center justify-center text-slate-500 ${TAP}`}>
            <X size={16} />
          </button>
        </div>

        <EmployeeIdCard profile={profile} />

        {error && <p className="text-xs text-rose-600 text-center mb-2">{error}</p>}

        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2">
          <Download size={12} /> Download
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => run('png')}
            disabled={!!busy || !profile}
            className={`h-12 flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white text-sm font-semibold text-slate-800 active:bg-stone-50 disabled:opacity-60 ${TAP}`}
          >
            {busy === 'png' ? <Loader2 size={16} className="animate-spin" /> : <ImageDown size={16} />}
            Image
          </button>
          <button
            type="button"
            onClick={() => run('pdf')}
            disabled={!!busy || !profile}
            className={`h-12 flex items-center justify-center gap-2 rounded-xl bg-forest text-sm font-semibold text-white active:bg-forest-900 disabled:opacity-60 ${TAP}`}
          >
            {busy === 'pdf' ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
            PDF
          </button>
        </div>
      </div>
    </div>
  );
}
