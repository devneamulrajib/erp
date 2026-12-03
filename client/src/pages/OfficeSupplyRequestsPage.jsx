import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Loader2, PackageCheck, PackageOpen, Search, Truck } from 'lucide-react';
import {
  EmptyState, ErrorBanner, KpiCard, PageHeader, PageShell, TableSkeleton, Toast, ViewDrawer, useToast,
  btnDanger, btnOutline, btnPrimary, cardClass, inputClass,
} from '../components/inventory/AdjustmentKit';
import { getOfficeSupplyRequests, updateOfficeSupplyStatus } from '../api/employeeServices';

const STATUSES = ['Pending', 'Approved', 'Delivered', 'Rejected', 'Cancelled'];
const STATUS_CLS = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200',
  Delivered: 'bg-lime-100 text-forest border-lime-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelled: 'bg-stone-50 text-slate-500 border-stone-200',
};
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' }) : '—');
const monthPrefix = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }).slice(0, 7);
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const itemsText = (r) => (r.items || []).map((i) => `${i.name} ×${i.qty}`).join(', ');

function StatusBadge({ status }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_CLS[status] || STATUS_CLS.Cancelled}`}>{status}</span>;
}

export default function OfficeSupplyRequestsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useToast();

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getOfficeSupplyRequests({ from: from || undefined, to: to || undefined })
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch((err) => setError(errMsg(err, 'Could not load supply requests.')))
      .finally(() => setLoading(false));
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (!status || r.status === status) &&
      (!q || r.employee?.name?.toLowerCase().includes(q) || r.employee?.code?.toLowerCase().includes(q) || itemsText(r).toLowerCase().includes(q)));
  }, [rows, status, search]);

  const counts = useMemo(() => {
    const m = monthPrefix();
    return {
      pending: rows.filter((r) => r.status === 'Pending').length,
      approved: rows.filter((r) => r.status === 'Approved').length,
      deliveredMonth: rows.filter((r) => r.status === 'Delivered' && String(r.deliveredAt || '').slice(0, 7) === m).length,
      month: rows.filter((r) => String(r.createdAt || '').slice(0, 7) === m).length,
    };
  }, [rows]);

  const open = (r) => { setView(r); setAdminNote(r.adminNote || ''); setNoteError(''); };

  async function act(next) {
    if (!view) return;
    if (next === 'Rejected' && !adminNote.trim()) {
      setNoteError('Write a short reason so the employee knows why.');
      return;
    }
    setBusy(next);
    setNoteError('');
    try {
      const updated = await updateOfficeSupplyStatus(view.id, next, adminNote.trim());
      setRows((rs) => rs.map((r) => (r.id === updated.id ? updated : r)));
      setView(updated);
      setToast({ type: 'ok', message: `Request #${updated.id} marked ${next.toLowerCase()}` });
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not update the request.') });
    } finally {
      setBusy('');
    }
  }

  const reset = () => { setStatus(''); setSearch(''); setFrom(''); setTo(''); };
  const chip = (key, label, n) => (
    <button
      key={key || 'all'}
      type="button"
      onClick={() => setStatus(key)}
      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${status === key ? 'border-forest bg-forest text-white' : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'}`}
    >
      {label}{n !== undefined ? ` · ${n}` : ''}
    </button>
  );

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'HRM', to: '/hrm-module/employee' }, { label: 'Office Supplies' }]}
        title="Office Supplies"
        subtitle="Tissue, pens, notebooks and other items employees asked for from their portal."
      />

      <ErrorBanner message={error} onRetry={load} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Waiting for approval" value={counts.pending} icon={Clock} tone="amber" loading={loading} />
        <KpiCard label="Approved, to hand over" value={counts.approved} icon={PackageOpen} tone="forest" loading={loading} />
        <KpiCard label="Delivered this month" value={counts.deliveredMonth} icon={PackageCheck} tone="lime" loading={loading} />
        <KpiCard label="Requests this month" value={counts.month} icon={Truck} tone="slate" loading={loading} />
      </div>

      <section className={`${cardClass} p-4`}>
        <div className="grid gap-3 md:grid-cols-[1fr_160px_160px_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee or item" className={`${inputClass} pl-9`} />
          </div>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} aria-label="To date" />
          <button type="button" onClick={reset} className={btnOutline}>Reset</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {chip('', 'All', rows.length)}
          {STATUSES.map((s) => chip(s, s, rows.filter((r) => r.status === s).length))}
        </div>
      </section>

      <section className={`${cardClass} overflow-hidden`}>
        {loading ? (
          <TableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={PackageOpen}
            title={rows.length ? 'No requests match these filters' : 'No supply requests yet'}
            text={rows.length ? 'Try another status or clear the search.' : 'When employees ask for tissue, pens or notebooks from their portal, the requests show up here.'}
            onReset={rows.length ? reset : undefined}
          />
        ) : (
          <>
            <table className="hidden w-full text-sm md:table">
              <thead className="bg-stone-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Requested</th>
                  <th className="px-4 py-3">Needed by</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-stone-50/60">
                    <td className="px-4 py-3 text-slate-400">{r.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{r.employee?.name || '—'}</p>
                      <p className="text-[11px] text-slate-400">{[r.employee?.code, r.employee?.department].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="max-w-[320px] px-4 py-3 text-slate-700"><p className="truncate">{itemsText(r)}</p></td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-3 text-slate-500">{r.neededBy ? fmtDate(r.neededBy) : '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => open(r)} className="text-xs font-semibold text-forest hover:underline">View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="divide-y divide-stone-100 md:hidden">
              {filtered.map((r) => (
                <button key={r.id} type="button" onClick={() => open(r)} className="block w-full px-4 py-3 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800">{r.employee?.name || '—'}</p>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{itemsText(r)}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">#{r.id} · {fmtDate(r.createdAt)}</p>
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      <ViewDrawer
        open={!!view}
        title={view ? `Supply request #${view.id}` : ''}
        onClose={() => setView(null)}
        footer={view && ['Pending', 'Approved'].includes(view.status) ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => act('Rejected')} disabled={!!busy} className={btnDanger}>
              {busy === 'Rejected' && <Loader2 className="size-4 animate-spin" />} Reject
            </button>
            {view.status === 'Pending' && (
              <button type="button" onClick={() => act('Approved')} disabled={!!busy} className={btnOutline}>
                {busy === 'Approved' && <Loader2 className="size-4 animate-spin" />} Approve
              </button>
            )}
            <button type="button" onClick={() => act('Delivered')} disabled={!!busy} className={btnPrimary}>
              {busy === 'Delivered' ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Mark delivered
            </button>
          </div>
        ) : null}
      >
        {view && (
          <div className="space-y-4">
            <div className={`${cardClass} p-4`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{view.employee?.name || '—'}</p>
                  <p className="text-xs text-slate-500">{[view.employee?.code, view.employee?.designation, view.employee?.department].filter(Boolean).join(' · ')}</p>
                </div>
                <StatusBadge status={view.status} />
              </div>
              <p className="mt-3 text-xs text-slate-500">Requested {fmtDate(view.createdAt)}{view.neededBy ? ` · needed by ${fmtDate(view.neededBy)}` : ''}</p>
            </div>
            <div className={`${cardClass} divide-y divide-stone-100`}>
              {(view.items || []).map((i) => (
                <div key={i.name} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-slate-800">{i.name}</span>
                  <span className="font-semibold tabular-nums text-slate-900">{i.qty} {i.unit}</span>
                </div>
              ))}
            </div>
            {view.note && (
              <div className={`${cardClass} p-4`}>
                <p className="text-xs font-medium text-slate-500">Employee note</p>
                <p className="mt-1 text-sm text-slate-800">{view.note}</p>
              </div>
            )}
            {['Pending', 'Approved'].includes(view.status) ? (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Note to employee <span className="text-xs font-normal text-slate-400">(needed when rejecting)</span></label>
                <textarea rows={2} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} maxLength={500} className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-forest/50" />
                {noteError && <p className="mt-1 text-xs font-medium text-rose-600">{noteError}</p>}
              </div>
            ) : (
              view.adminNote && <p className="text-sm text-slate-600">Admin note: {view.adminNote}</p>
            )}
            {view.reviewedBy && <p className="text-xs text-slate-400">Last updated by {view.reviewedBy} on {fmtDate(view.reviewedAt)}</p>}
          </div>
        )}
      </ViewDrawer>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
