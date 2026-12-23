import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { deleteProject, getProjectDeletePreview } from '../api/project';
import { btnDanger, btnOutline, cardClass } from './inventory/AdjustmentKit';

const LINK_LABELS = {
  flats: 'Flats / units',
  flatSales: 'Flat sales',
  investments: 'Investments',
  purchaseOrders: 'Purchase orders',
  materialRequisitions: 'Material requisitions',
  serviceRequisitions: 'Service requisitions',
  expenses: 'Expenses',
  vouchers: 'Vouchers',
  childBuildings: 'Buildings linked to this land',
  sites: 'Sites',
  landSales: 'Land sales',
  purchaseInstallments: 'Land purchase installments',
  assignShares: 'Assigned shares',
  purchases: 'Purchases',
  sales: 'Sales',
  bills: 'Bills',
  contractorBills: 'Contractor bills',
  labourBills: 'Labour bills',
  fundRequisitions: 'Fund requisitions',
  materialUsages: 'Material usage',
  quotes: 'Quotes',
  workorders: 'Workorders',
  contractorWorkorders: 'Contractor workorders',
  periodBills: 'Period bills',
  adjustmentBills: 'Adjustment bills',
  assets: 'Assets',
  agreements: 'Agreements',
  paymentVouchers: 'Payment vouchers',
  receiptVouchers: 'Receipt vouchers',
  tasks: 'Tasks',
  leads: 'Leads',
  stockTransfersFrom: 'Stock transfers out',
  stockTransfersTo: 'Stock transfers in',
};

export default function DeleteProjectModal({ project, onClose, onDeleted }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!project?.id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setPreview(null);
    getProjectDeletePreview(project.id)
      .then((res) => { if (!cancelled) setPreview(res.data); })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.message || 'Unable to load what this delete will affect.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [project?.id]);

  if (!project) return null;

  const linkedRows = Object.entries(preview?.linked || {})
    .filter(([, count]) => Number(count) > 0)
    .map(([key, count]) => ({ key, label: LINK_LABELS[key] || key, count: Number(count) }));

  async function confirmDelete() {
    setBusy(true);
    setError('');
    try {
      const res = await deleteProject(project.id, { force: true });
      onDeleted?.(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete this project.');
      setBusy(false);
    }
  }

  const name = preview?.project?.name || project.name || 'this project';
  const code = preview?.project?.code || project.code;

  return createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto p-4">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/40"
        aria-label="Close"
        onClick={busy ? undefined : onClose}
      />
      <div role="dialog" aria-modal="true" aria-labelledby="delete-project-title" className={`${cardClass} relative z-10 my-auto w-full max-w-lg max-h-[90vh] overflow-y-auto p-6`}>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-700">
            <Trash2 className="size-4" />
          </span>
          <div className="min-w-0">
            <h3 id="delete-project-title" className="text-base font-semibold text-slate-900">Delete project</h3>
            <p className="mt-1 text-sm text-slate-500">
              {name}{code ? ` · ${code}` : ''} will be removed. This cannot be undone.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Checking linked records…
          </p>
        ) : (
          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50/80 p-3">
            {preview?.totalLinked > 0 ? (
              <>
                <p className="flex items-start gap-2 text-sm text-slate-700">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  {preview.totalLinked} linked record{preview.totalLinked === 1 ? '' : 's'} will be removed or unlinked.
                </p>
                <ul className="mt-3 max-h-48 space-y-1.5 overflow-y-auto text-sm">
                  {linkedRows.map((row) => (
                    <li key={row.key} className="flex items-center justify-between gap-3 text-slate-700">
                      <span>{row.label}</span>
                      <span className="tabular-nums font-medium">{row.count}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-slate-600">No linked flats, sales, investments, expenses or vouchers were found.</p>
            )}
          </div>
        )}

        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={btnDanger} onClick={confirmDelete} disabled={busy || loading}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            Delete project
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
