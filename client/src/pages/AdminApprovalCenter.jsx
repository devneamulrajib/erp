import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check, X, RefreshCw, Search, ShieldCheck, Paperclip, AlertCircle, Clock3, Eye,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import { resolveFileUrl } from '../api/axios';
import {
  getApprovalRequests, submitApprovalAction, getApprovalSummary, getTodaysApprovals, submitBulkApprovalAction,
} from '../api/approvals';

const STATUS_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'approvedToday', label: 'Approved Today' },
  { id: 'all', label: 'All History' },
];

const CATEGORIES = [
  { id: '', label: 'All' },
  { id: 'MaterialRequisition', label: 'Material Req' },
  { id: 'ServiceRequisition', label: 'Service Req' },
  { id: 'FundRequisition', label: 'Fund Req' },
  { id: 'GoodsReceipt', label: 'Goods Receipt' },
  { id: 'OfficeExpense', label: 'Expenses' },
  { id: 'Expense', label: 'Site Expenses' },
  { id: 'EmployeeAdvance', label: 'Salary Advances/Loans' },
  { id: 'PaymentVoucher', label: 'Vouchers' },
];

const TYPE_LABELS = {
  OfficeExpense: 'Office expense',
  MonthlyBudget: 'Office budget',
  Expense: 'General expense',
  PaymentVoucher: 'Payment',
  ReceiptVoucher: 'Receipt',
  JournalVoucher: 'Journal',
  ContraVoucher: 'Transfer',
  Sale: 'Sale',
  MaterialRequisition: 'Material requisition',
  ServiceRequisition: 'Service requisition',
  FundRequisition: 'Fund requisition',
  GoodsReceipt: 'Goods receipt',
  EmployeeAdvance: 'Advance / Loan',
};

const money = (v) => `৳${Number(v || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const itemKey = (item) => `${item.requestType}-${item.id}`;

function ageLabel(value) {
  if (!value) return '';
  const ms = Date.now() - new Date(value).getTime();
  if (Number.isNaN(ms) || ms < 0) return '';
  const hours = ms / 36e5;
  if (hours < 1) return `${Math.max(1, Math.round(ms / 60000))}m ago`;
  if (hours < 24) return `${Math.round(hours)}h ago`;
  return '>24h';
}

function isToday(value) {
  if (!value) return false;
  return new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }) === todayDhaka();
}

function matchesSearch(item, q) {
  if (!q) return true;
  return `${item.title || ''} ${item.reference || ''} ${item.category || ''} ${item.requestedBy || ''} ${item.typeLabel || ''} ${item.details?.project || ''}`
    .toLowerCase()
    .includes(q);
}

function errorMessage(err, fallback) {
  return err.response?.data?.message || err.message || fallback;
}

function Overlay({ children, onClose, labelledBy }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[1000000] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <button type="button" className="absolute inset-0" aria-label="Close" onClick={onClose} />
      <div className="relative z-10 w-full">{children}</div>
    </div>,
    document.body,
  );
}

export default function AdminApprovalCenter() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [todayActivity, setTodayActivity] = useState({ approved: [], rejected: [] });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [drawer, setDrawer] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [activityTab, setActivityTab] = useState(false);
  const [rejectionModal, setRejectionModal] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = (type, message) => setToast({ type, message });

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const apiStatus = statusFilter === 'approvedToday' ? 'approved' : statusFilter;
      const [data, sum, today] = await Promise.all([
        getApprovalRequests({ status: apiStatus, type: typeFilter && typeFilter !== 'PaymentVoucher' ? typeFilter : undefined }),
        getApprovalSummary(),
        getTodaysApprovals(),
      ]);
      setItems((data || []).filter((item) => item.requestType !== 'PaySlip'));
      setSummary(sum);
      setTodayActivity(today || { approved: [], rejected: [] });
    } catch (err) {
      const message = errorMessage(err, 'Could not load approvals.');
      setError(message);
      showToast('err', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [statusFilter, typeFilter]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (rejectionModal) {
        setRejectionModal(null);
        return;
      }
      setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rejectionModal]);

  const q = search.trim().toLowerCase();
  const visible = useMemo(() => {
    let rows = items.filter((item) => matchesSearch(item, q));
    if (statusFilter === 'approvedToday') {
      rows = rows.filter((item) => isToday(item.decidedAt || item.updatedAt || item.date));
    }
    if (typeFilter === 'PaymentVoucher') {
      rows = rows.filter((item) => ['PaymentVoucher', 'ReceiptVoucher', 'JournalVoucher', 'ContraVoucher'].includes(item.requestType) || item.requestType === typeFilter);
    }
    rows = [...rows].sort((a, b) => {
      if (sort === 'oldest') return new Date(a.createdAt || a.date) - new Date(b.createdAt || b.date);
      if (sort === 'amount') return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      return new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date);
    });
    return rows;
  }, [items, q, statusFilter, sort, typeFilter]);

  const toggle = (key) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const chosenPending = () => visible.filter((item) => selected.has(itemKey(item)) && item.status === 'pending');

  const handleApprove = async (item) => {
    try {
      setSubmitting(true);
      await submitApprovalAction({ requestType: item.requestType, id: item.id, action: 'approved' });
      setDrawer(null);
      showToast('ok', `Approved ${item.reference || item.title || 'request'}.`);
      await loadData();
    } catch (err) {
      showToast('err', errorMessage(err, 'Could not approve this.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openReject = (target) => {
    setToast(null);
    setRejectionModal(target);
    setRejectionReason('');
  };

  const handleRejectSubmit = async () => {
    if (!rejectionModal) return;
    const remarks = rejectionReason.trim();
    if (!remarks) {
      showToast('err', 'Enter a reason before rejecting.');
      return;
    }
    try {
      setSubmitting(true);
      if (rejectionModal.bulk) {
        const chosen = chosenPending();
        if (!chosen.length) {
          showToast('err', 'Select at least one pending request to reject.');
          return;
        }
        const result = await submitBulkApprovalAction({
          action: 'rejected',
          remarks,
          items: chosen.map((item) => ({ requestType: item.requestType, id: item.id })),
        });
        if (result?.failed) {
          const firstFail = (result.results || []).find((r) => !r.ok);
          showToast('err', firstFail?.message || `Rejected ${result.ok || 0}, ${result.failed} failed.`);
        } else {
          showToast('ok', `Rejected ${result?.ok ?? chosen.length} request${(result?.ok ?? chosen.length) === 1 ? '' : 's'}.`);
        }
        setSelected(new Set());
      } else {
        await submitApprovalAction({
          requestType: rejectionModal.requestType,
          id: rejectionModal.id,
          action: 'rejected',
          remarks,
        });
        showToast('ok', `Rejected ${rejectionModal.reference || rejectionModal.title || 'request'}.`);
      }
      setRejectionModal(null);
      setRejectionReason('');
      setDrawer(null);
      await loadData();
    } catch (err) {
      showToast('err', errorMessage(err, 'Could not reject this.'));
    } finally {
      setSubmitting(false);
    }
  };

  const bulkApprove = async () => {
    const chosen = chosenPending();
    if (!chosen.length) {
      showToast('err', 'Select at least one pending request to approve.');
      return;
    }
    try {
      setSubmitting(true);
      const result = await submitBulkApprovalAction({
        action: 'approved',
        items: chosen.map((item) => ({ requestType: item.requestType, id: item.id })),
      });
      if (result?.failed) {
        const firstFail = (result.results || []).find((r) => !r.ok);
        showToast('err', firstFail?.message || `Approved ${result.ok || 0}, ${result.failed} failed.`);
      } else {
        showToast('ok', `Approved ${result?.ok ?? chosen.length} request${(result?.ok ?? chosen.length) === 1 ? '' : 's'}.`);
      }
      setSelected(new Set());
      await loadData();
    } catch (err) {
      showToast('err', errorMessage(err, 'Bulk approve failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const counts = summary?.byType || [];
  const countFor = (id) => {
    if (!id) return summary?.pendingCount ?? items.filter((i) => i.status === 'pending').length;
    if (id === 'PaymentVoucher') {
      return counts.filter((c) => String(c.requestType).includes('Voucher')).reduce((s, c) => s + (c.pending || 0), 0);
    }
    return counts.find((c) => c.requestType === id)?.pending || 0;
  };

  const renderActions = (item) => (
    item.status === 'pending' ? (
      <div className="flex flex-wrap justify-end gap-1">
        <button type="button" onClick={() => setDrawer(item)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700">
          <Eye size={12} /> View
        </button>
        <button type="button" disabled={submitting} onClick={() => handleApprove(item)} className="rounded-lg bg-petrol-700 px-2 py-1 text-xs text-white disabled:opacity-50">Approve</button>
        <button type="button" disabled={submitting} onClick={() => openReject(item)} className="rounded-lg border border-rose-200 px-2 py-1 text-xs text-rose-700 disabled:opacity-50">Reject</button>
      </div>
    ) : (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setDrawer(item)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700">
          <Eye size={12} /> View
        </button>
        <span className="text-xs capitalize text-slate-500">{item.status}</span>
      </div>
    )
  );

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'Accounting', to: '/dashboard/accounts' }, { label: 'Approval Center' }]} />

        <div className="mt-3 mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <ShieldCheck className="text-petrol-700" size={24} /> Approval Center
            </h1>
            <p className="mt-1 text-sm text-slate-500">Review money requests, approve in batch, and see today&apos;s decisions.</p>
          </div>
          <button type="button" onClick={loadData} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Pending Approvals" value={summary?.pendingCount ?? '—'} sub={money(summary?.pendingAmount)} />
          <Kpi label="Approved Today" value={summary?.approvedTodayCount ?? '—'} sub={money(summary?.approvedTodayAmount)} />
          <Kpi label="Rejected Today" value={summary?.rejectedTodayCount ?? '—'} />
          <Kpi label="Overdue >24h" value={summary?.overdueCount ?? '—'} warn />
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id || 'all'}
              type="button"
              onClick={() => setTypeFilter(c.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${typeFilter === c.id ? 'bg-petrol-700 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}
            >
              {c.label} <span className="opacity-70">{countFor(c.id)}</span>
            </button>
          ))}
        </div>

        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, employee, project, reference" className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex max-w-full flex-wrap rounded-lg bg-slate-100 p-1 text-xs">
              {STATUS_TABS.map((tab) => (
                <button key={tab.id} type="button" onClick={() => { setStatusFilter(tab.id); setActivityTab(false); }} className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${statusFilter === tab.id && !activityTab ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{tab.label}</button>
              ))}
              <button type="button" onClick={() => setActivityTab(true)} className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${activityTab ? 'bg-white shadow-sm' : 'text-slate-500'}`}>Today&apos;s Approvals</button>
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs">
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="amount">Highest amount</option>
            </select>
            <button type="button" disabled={submitting || selected.size === 0} onClick={bulkApprove} className="h-9 rounded-lg bg-petrol-700 px-3 text-xs font-semibold text-white disabled:opacity-40">Bulk approve</button>
            <button type="button" disabled={submitting || selected.size === 0} onClick={() => openReject({ bulk: true })} className="h-9 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 disabled:opacity-40">Bulk reject</button>
          </div>
        </div>

        {error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"><AlertCircle size={16} /> {error}</div>}

        {activityTab ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold">Today&apos;s Approvals Activity</h2>
            <ActivityTable rows={[...(todayActivity.approved || []), ...(todayActivity.rejected || [])].filter((item) => {
              if (!typeFilter) return true;
              if (typeFilter === 'PaymentVoucher') return String(item.requestType || '').includes('Voucher');
              return item.requestType === typeFilter;
            })} />
          </section>
        ) : (
          <>
            <div className="space-y-3 sm:hidden">
              {loading ? (
                <div className="rounded-2xl border border-slate-200 bg-white py-10 text-center text-slate-400">Loading…</div>
              ) : visible.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white py-10 text-center text-slate-400">Nothing in this view.</div>
              ) : visible.map((item) => {
                const key = itemKey(item);
                const age = ageLabel(item.createdAt || item.date);
                const overdue = age === '>24h' && item.status === 'pending';
                return (
                  <article key={key} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start gap-3">
                      {item.status === 'pending' && (
                        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={selected.has(key)} onChange={() => toggle(key)} aria-label={`Select ${item.reference || item.title}`} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] uppercase tracking-wide text-slate-400">{TYPE_LABELS[item.requestType] || item.typeLabel}</div>
                        <div className="font-medium text-slate-900">{item.title || item.reference}</div>
                        <div className="font-mono text-[11px] text-slate-400">{item.reference}</div>
                        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                          <div><dt className="text-slate-400">Requester</dt><dd>{item.requestedBy || '—'}</dd></div>
                          <div><dt className="text-slate-400">Project</dt><dd>{item.details?.project || item.category || '—'}</dd></div>
                          <div><dt className="text-slate-400">Amount</dt><dd className="font-semibold tabular-nums text-slate-900">{money(item.amount)}</dd></div>
                          <div>
                            <dt className="text-slate-400">Age</dt>
                            <dd>
                              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${overdue ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
                                <Clock3 size={11} /> {age || '—'}
                              </span>
                            </dd>
                          </div>
                        </dl>
                        <div className="mt-3">{renderActions(item)}</div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3 w-10" />
                    <th className="px-4 py-3">Request</th>
                    <th className="px-4 py-3">Requester</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Age</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={7} className="py-10 text-center text-slate-400">Loading…</td></tr>
                  ) : visible.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-slate-400">Nothing in this view.</td></tr>
                  ) : visible.map((item) => {
                    const key = itemKey(item);
                    const age = ageLabel(item.createdAt || item.date);
                    const overdue = age === '>24h' && item.status === 'pending';
                    return (
                      <tr key={key} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          {item.status === 'pending' && <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} />}
                        </td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => setDrawer(item)} className="text-left">
                            <div className="text-[11px] uppercase tracking-wide text-slate-400">{TYPE_LABELS[item.requestType] || item.typeLabel}</div>
                            <div className="font-medium text-slate-900">{item.title || item.reference}</div>
                            <div className="font-mono text-[11px] text-slate-400">{item.reference}</div>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{item.requestedBy || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{item.details?.project || item.category || '—'}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">{money(item.amount)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${overdue ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>
                            <Clock3 size={11} /> {age || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">{renderActions(item)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {drawer && createPortal(
        <div className="fixed inset-0 z-[1000000] flex justify-end bg-slate-900/40">
          <button type="button" className="h-full flex-1" onClick={() => setDrawer(null)} aria-label="Close details" />
          <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">{TYPE_LABELS[drawer.requestType] || drawer.typeLabel}</p>
                <h3 className="text-lg font-semibold">{drawer.title}</h3>
              </div>
              <button type="button" onClick={() => setDrawer(null)}><X size={18} /></button>
            </div>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-xs text-slate-400">Requester</dt><dd>{drawer.requestedBy}</dd></div>
              <div><dt className="text-xs text-slate-400">Project / category</dt><dd>{drawer.details?.project || drawer.category || '—'}</dd></div>
              <div><dt className="text-xs text-slate-400">Amount</dt><dd className="font-semibold">{money(drawer.amount)}</dd></div>
              <div><dt className="text-xs text-slate-400">Status</dt><dd className="capitalize">{drawer.status}</dd></div>
              <div><dt className="text-xs text-slate-400">Age</dt><dd>{ageLabel(drawer.createdAt || drawer.date) || '—'}</dd></div>
              <div><dt className="text-xs text-slate-400">Reference</dt><dd className="font-mono">{drawer.reference}</dd></div>
              {drawer.details?.note && <div><dt className="text-xs text-slate-400">Note</dt><dd>{drawer.details.note}</dd></div>}
              {drawer.details?.reason && <div><dt className="text-xs text-slate-400">Reason</dt><dd>{drawer.details.reason}</dd></div>}
              {drawer.attachment && <a href={resolveFileUrl(drawer.attachment)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-petrol-700"><Paperclip size={13} /> Attachment</a>}
            </dl>
            {drawer.status === 'pending' && (
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" disabled={submitting} onClick={() => handleApprove(drawer)} className="inline-flex items-center gap-1 rounded-lg bg-petrol-700 px-3 py-2 text-sm text-white disabled:opacity-50"><Check size={14} /> Approve</button>
                <button type="button" disabled={submitting} onClick={() => openReject(drawer)} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-700 disabled:opacity-50">Reject</button>
              </div>
            )}
          </aside>
        </div>,
        document.body,
      )}

      {rejectionModal && (
        <Overlay onClose={() => setRejectionModal(null)} labelledBy="reject-title">
          <div className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
            <h3 id="reject-title" className="text-base font-semibold">
              {rejectionModal.bulk ? 'Reject selected requests' : 'Reject this request'}
            </h3>
            <textarea rows={3} value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} placeholder="Reason for rejection" className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectionModal(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button>
              <button type="button" disabled={submitting || !rejectionReason.trim()} onClick={handleRejectSubmit} className="rounded-lg bg-rose-600 px-3 py-2 text-sm text-white disabled:opacity-50">Reject</button>
            </div>
          </div>
        </Overlay>
      )}

      {toast && createPortal(
        <div className="fixed top-4 left-1/2 z-[999990] w-[min(24rem,calc(100%-2rem))] -translate-x-1/2">
          <div className={`flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${toast.type === 'err' ? 'border-rose-200 bg-white text-slate-800' : 'border-emerald-200 bg-white text-slate-800'}`}>
            <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${toast.type === 'err' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
              {toast.type === 'err' ? <AlertCircle className="size-3.5" /> : <Check className="size-3.5" />}
            </span>
            <p className="text-sm font-medium">{toast.message}</p>
            <button type="button" onClick={() => setToast(null)} className="ml-1 text-slate-400 hover:text-slate-700" aria-label="Dismiss">
              <X className="size-4" />
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function Kpi({ label, value, sub, warn }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${warn ? 'text-rose-600' : 'text-slate-900'}`}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function ActivityTable({ rows }) {
  if (!rows.length) return <p className="text-sm text-slate-400">Nothing approved or rejected today.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs uppercase text-slate-400"><th className="py-2">Time</th><th>Category</th><th>Title</th><th>Amount</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((item) => (
            <tr key={`${item.requestType}-${item.id}-${item.status}`} className="border-t border-slate-100">
              <td className="py-2 text-xs text-slate-500">{item.decidedAt ? new Date(item.decidedAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
              <td>{item.typeLabel}</td>
              <td>{item.title}</td>
              <td>{money(item.amount)}</td>
              <td className="capitalize">{item.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
