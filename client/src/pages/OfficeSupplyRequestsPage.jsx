import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Loader2, PackageCheck, PackageOpen, Printer, Search, Truck } from 'lucide-react';
import {
  EmptyState, ErrorBanner, KpiCard, PageHeader, PageShell, TableSkeleton, Toast, ViewDrawer, useToast,
  btnDanger, btnOutline, btnPrimary, cardClass, inputClass,
} from '../components/inventory/AdjustmentKit';
import {
  downloadOfficeSupplyPdf, getOfficeSupplyPdfBlob, getOfficeSupplyRequests, officeSupplyPdfName, updateOfficeSupplyStatus,
} from '../api/employeeServices';

const STATUSES = ['Pending', 'Approved', 'Delivered', 'Rejected', 'Cancelled'];
const STATUS_CLS = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200',
  Delivered: 'bg-lime-100 text-forest border-lime-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelled: 'bg-stone-50 text-slate-500 border-stone-200',
};
const DATE_OPTS = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' };
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', DATE_OPTS) : '—');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { ...DATE_OPTS, hour: 'numeric', minute: '2-digit', hour12: true }) : '—');
const monthPrefix = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }).slice(0, 7);
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const slipNo = (id) => `OS-${String(id).padStart(4, '0')}`;
const itemsText = (r) => (r.items || []).map((i) => `${i.name} ×${i.qty}${i.unit ? ` ${i.unit}` : ''}`).join(', ');

function StatusBadge({ status }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_CLS[status] || STATUS_CLS.Cancelled}`}>{status}</span>;
}

function Field({ label, children }) {
  const empty = children == null || children === '';
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-0.5 text-sm ${empty ? 'font-medium text-slate-500' : 'font-semibold text-slate-900'}`}>{empty ? '—' : children}</p>
    </div>
  );
}

function handoverRows(r) {
  const rows = [{ label: 'Requested', value: fmtDateTime(r.createdAt) }];
  if (r.reviewedBy || r.reviewedAt) {
    const label = r.status === 'Approved' ? 'Approved by'
      : r.status === 'Rejected' ? 'Rejected by'
        : r.status === 'Delivered' ? 'Delivered by'
          : 'Updated by';
    rows.push({
      label,
      value: [r.reviewedBy, r.reviewedAt ? fmtDateTime(r.reviewedAt) : null].filter(Boolean).join(' · '),
    });
  } else if (r.status === 'Cancelled') {
    rows.push({ label: 'Cancelled', value: 'Cancelled by the employee' });
  } else {
    rows.push({ label: 'Approval', value: 'Waiting for approval' });
  }
  if (r.deliveredAt && r.status === 'Delivered') {
    const reviewed = r.reviewedAt ? new Date(r.reviewedAt).getTime() : 0;
    const delivered = new Date(r.deliveredAt).getTime();
    if (!reviewed || Math.abs(delivered - reviewed) > 60000) {
      rows.push({ label: 'Handed over', value: fmtDateTime(r.deliveredAt) });
    }
  }
  return rows;
}

async function readBlobError(err, fallback) {
  const data = err?.response?.data;
  if (data && typeof data.text === 'function') {
    try {
      const json = JSON.parse(await data.text());
      if (json?.message) return json.message;
    } catch { /* the body was not JSON */ }
  }
  return errMsg(err, fallback);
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
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfRowId, setPdfRowId] = useState(null);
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
      (!q || [r.employee?.name, r.employee?.code, r.employee?.department, r.employee?.designation, r.note, itemsText(r)]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q))));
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

  async function runPdf(row, mode) {
    if (!row) return;
    if (mode === 'download') setPdfRowId(row.id);
    else setPdfBusy(true);
    try {
      if (mode === 'download') {
        await downloadOfficeSupplyPdf(row.id);
        return;
      }
      const blob = await getOfficeSupplyPdfBlob(row.id);
      const url = window.URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        const link = document.createElement('a');
        link.href = url;
        link.download = officeSupplyPdfName(row.id);
        link.click();
        setToast({ type: 'ok', message: 'Popup blocked. The PDF was downloaded instead.' });
      }
      setTimeout(() => window.URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setToast({ type: 'err', message: await readBlobError(err, 'Could not make the PDF.') });
    } finally {
      if (mode === 'download') setPdfRowId(null);
      else setPdfBusy(false);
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
  const canAct = view && ['Pending', 'Approved'].includes(view.status);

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
                    <td className="px-4 py-3 font-medium text-slate-500">{r.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.employee?.name || '—'}</p>
                      <p className="mt-0.5 text-xs font-medium text-slate-700">ID {r.employee?.code || '—'}</p>
                      <p className="text-xs text-slate-600">{[r.employee?.department, r.employee?.designation].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-800">
                      <p className="whitespace-normal">{itemsText(r) || '—'}</p>
                      {r.note ? <p className="mt-1 line-clamp-2 text-xs text-slate-600">{r.note}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-3 text-slate-700">{r.neededBy ? fmtDate(r.neededBy) : '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => runPdf(r, 'download')} disabled={pdfRowId === r.id} className="text-xs font-semibold text-slate-700 hover:text-forest hover:underline disabled:opacity-60">
                        {pdfRowId === r.id ? 'PDF…' : 'PDF'}
                      </button>
                      <button type="button" onClick={() => open(r)} className="ml-3 text-xs font-semibold text-forest hover:underline">View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="divide-y divide-stone-100 md:hidden">
              {filtered.map((r) => (
                <div key={r.id} className="px-4 py-3">
                  <button type="button" onClick={() => open(r)} className="block w-full text-left">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-slate-900">{r.employee?.name || '—'}</p>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-700">ID {r.employee?.code || '—'}{[r.employee?.department, r.employee?.designation].filter(Boolean).length ? ` · ${[r.employee?.department, r.employee?.designation].filter(Boolean).join(' · ')}` : ''}</p>
                    <p className="mt-1 text-sm text-slate-800">{itemsText(r)}</p>
                    {r.note ? <p className="mt-1 line-clamp-2 text-xs text-slate-600">{r.note}</p> : null}
                    <p className="mt-0.5 text-xs text-slate-600">#{r.id} · {fmtDate(r.createdAt)}{r.neededBy ? ` · needed ${fmtDate(r.neededBy)}` : ''}</p>
                  </button>
                  <button type="button" onClick={() => runPdf(r, 'download')} disabled={pdfRowId === r.id} className="mt-2 text-xs font-semibold text-forest disabled:opacity-60">
                    {pdfRowId === r.id ? 'Preparing PDF…' : 'PDF'}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <ViewDrawer
        open={!!view}
        title={view ? `Supply request #${view.id}` : ''}
        onClose={() => setView(null)}
        footer={view ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => runPdf(view, 'print')} disabled={pdfBusy} className={btnOutline}>
              {pdfBusy ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />} Print PDF
            </button>
            {canAct && (
              <>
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
              </>
            )}
          </div>
        ) : null}
      >
        {view && (
          <div className="space-y-4">
            <div className={`${cardClass} p-4`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Employee</p>
                  <p className="mt-0.5 text-base font-semibold text-slate-900">{view.employee?.name || '—'}</p>
                </div>
                <StatusBadge status={view.status} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-stone-100 pt-3">
                <Field label="Employee ID">{view.employee?.code}</Field>
                <Field label="Slip no.">{slipNo(view.id)}</Field>
                <Field label="Department">{view.employee?.department}</Field>
                <Field label="Designation">{view.employee?.designation}</Field>
                <Field label="Requested">{fmtDateTime(view.createdAt)}</Field>
                <Field label="Needed by">{view.neededBy ? fmtDate(view.neededBy) : ''}</Field>
              </div>
            </div>

            <div className={`${cardClass} overflow-hidden`}>
              <table className="w-full text-sm">
                <thead className="bg-stone-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Item</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {(view.items || []).length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-3 text-slate-500">No items on this request.</td></tr>
                  ) : (view.items || []).map((item, index) => (
                    <tr key={`${item.name}-${index}`}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{item.name}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">{item.qty}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.unit || 'pcs'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`${cardClass} p-4`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Reason / note</p>
              <p className={`mt-1 whitespace-pre-wrap text-sm ${view.note?.trim() ? 'font-medium text-slate-900' : 'text-slate-600'}`}>
                {view.note?.trim() ? view.note : 'No note from the employee.'}
              </p>
            </div>

            <div className={`${cardClass} p-4`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Approval and handover</p>
              <dl className="mt-2 space-y-2">
                {handoverRows(view).map((row) => (
                  <div key={row.label} className="flex items-baseline justify-between gap-3 text-sm">
                    <dt className="text-slate-600">{row.label}</dt>
                    <dd className="text-right font-semibold text-slate-900">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {canAct ? (
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Note to employee <span className="text-xs font-normal text-slate-500">(needed when rejecting)</span></label>
                <textarea rows={2} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} maxLength={500} className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-forest/50" />
                {noteError && <p className="mt-1 text-xs font-medium text-rose-600">{noteError}</p>}
              </div>
            ) : (
              <div className={`${cardClass} p-4`}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Note to employee</p>
                <p className={`mt-1 whitespace-pre-wrap text-sm ${view.adminNote ? 'font-medium text-slate-900' : 'text-slate-600'}`}>
                  {view.adminNote || 'No note was sent to the employee.'}
                </p>
              </div>
            )}
          </div>
        )}
      </ViewDrawer>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
