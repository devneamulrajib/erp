import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import {
  getProjectMilestones,
  markProjectSellingFinished,
  markProjectWorkFinished,
  reopenProjectSelling,
  reopenProjectWork,
} from '../api/project';
import { btnOutline, btnPrimary, cardClass, inputClass } from './inventory/AdjustmentKit';

const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export default function ProjectMilestoneModal({ projectId, kind, open, onClose, onChanged }) {
  const [date, setDate] = useState(todayISO());
  const [unsold, setUnsold] = useState([]);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selling = kind === 'selling' || kind === 'reopen-selling';
  const reopen = kind === 'reopen-work' || kind === 'reopen-selling';
  const title = kind === 'work'
    ? 'Mark work finished'
    : kind === 'selling'
      ? 'Mark selling finished'
      : kind === 'reopen-work'
        ? 'Reopen work'
        : 'Reopen selling';

  useEffect(() => {
    if (!open) return undefined;
    setDate(todayISO());
    setError('');
    setNeedsConfirm(false);
    setUnsold([]);
    if (kind !== 'selling' || !projectId) return undefined;
    let cancelled = false;
    getProjectMilestones(projectId)
      .then((res) => { if (!cancelled) setUnsold(res.data?.unsoldUnits || []); })
      .catch(() => { if (!cancelled) setUnsold([]); });
    return () => { cancelled = true; };
  }, [open, kind, projectId]);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      if (kind === 'work') await markProjectWorkFinished(projectId, { date });
      else if (kind === 'reopen-work') await reopenProjectWork(projectId);
      else if (kind === 'reopen-selling') await reopenProjectSelling(projectId);
      else {
        try {
          await markProjectSellingFinished(projectId, { date, confirmUnsold: needsConfirm || unsold.length === 0 });
        } catch (err) {
          if (err.response?.status === 409 && err.response?.data?.needsConfirm) {
            setUnsold(err.response.data.unsoldUnits || []);
            setNeedsConfirm(true);
            setBusy(false);
            return;
          }
          throw err;
        }
      }
      onChanged?.();
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update this project.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto p-4">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label="Close" onClick={busy ? undefined : onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="milestone-title" className={`${cardClass} relative z-10 my-auto w-full max-w-lg p-6`}>
        <h3 id="milestone-title" className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="mt-1 text-sm text-slate-500">
          {kind === 'work' && 'Use this when construction or site work is done. You can reopen work later if needed.'}
          {kind === 'selling' && 'Use this when sales are done. Remaining units will no longer be offered for new bookings. Installment collections on existing sales stay open.'}
          {kind === 'reopen-work' && 'Work will show as open again on this project.'}
          {kind === 'reopen-selling' && 'Remaining units will be offered again in booking and on Sell.'}
        </p>

        {!reopen && (
          <label className="mt-4 block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{selling ? 'Selling finished date' : 'Finish date'}</span>
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}

        {kind === 'selling' && unsold.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <p className="font-medium">{unsold.length} unit{unsold.length === 1 ? '' : 's'} still Available or on Hold</p>
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
              {unsold.map((unit) => (
                <li key={unit.id}>{unit.label} · {unit.status}</li>
              ))}
            </ul>
            <p className="mt-2">You can still mark selling finished. Those units will not be offered for new bookings.</p>
          </div>
        )}

        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={btnPrimary} onClick={submit} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {kind === 'selling' && unsold.length > 0 ? 'Finish selling anyway' : (reopen ? 'Reopen' : 'Confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
