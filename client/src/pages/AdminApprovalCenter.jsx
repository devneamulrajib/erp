// One Approval Center. Office requests sit on the left, every other money
// request on the right. Approve and reject still go through /approvals/action,
// so the rules are unchanged.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check, X, RefreshCw, Search, ShieldCheck, Building2, Wallet,
  Paperclip, ChevronDown, AlertCircle,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import { resolveFileUrl } from '../api/axios';
import { getApprovalRequests, submitApprovalAction } from '../api/approvals';

const STATUS_TABS = [
  { id: 'pending', label: 'Waiting' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
];

const OFFICE_TYPES = new Set(['OfficeExpense', 'MonthlyBudget']);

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
};

const money = (v) =>
  `৳${Number(v || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function matchesSearch(item, q) {
  if (!q) return true;
  return `${item.title || ''} ${item.reference || ''} ${item.category || ''} ${item.requestedBy || ''} ${item.typeLabel || ''}`
    .toLowerCase()
    .includes(q);
}

export default function AdminApprovalCenter() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('pending');
  const requestedType = searchParams.get('type') || '';
  const [typeFilter, setTypeFilter] = useState(requestedType === 'PaySlip' ? '' : requestedType);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState('');
  const [rejectionModal, setRejectionModal] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getApprovalRequests({ status: statusFilter, type: typeFilter || undefined });
      setItems((data || []).filter((item) => item.requestType !== 'PaySlip'));
    } catch (err) {
      console.error('Failed to load approval requests:', err);
      setError(err.response?.data?.message || 'Could not load what is waiting.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, typeFilter]);

  const q = search.trim().toLowerCase();
  const visible = useMemo(
    () => items.filter((item) => matchesSearch(item, q)),
    [items, q],
  );
  const officeItems = visible.filter((item) => OFFICE_TYPES.has(item.requestType));
  const overallItems = visible.filter((item) => !OFFICE_TYPES.has(item.requestType));

  const clearType = () => {
    setTypeFilter('');
    const next = new URLSearchParams(searchParams);
    next.delete('type');
    setSearchParams(next, { replace: true });
  };

  const handleApprove = async (item) => {
    const label = TYPE_LABELS[item.requestType] || item.typeLabel || 'request';
    if (!window.confirm(`Approve this ${label.toLowerCase()} of ${money(item.amount)}?`)) return;
    try {
      setSubmitting(true);
      await submitApprovalAction({
        requestType: item.requestType,
        id: item.id,
        action: 'approved',
      });
      await loadData();
    } catch (err) {
      window.alert(err.response?.data?.message || 'Could not approve this.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async () => {
    if (!rejectionReason.trim()) return;
    try {
      setSubmitting(true);
      await submitApprovalAction({
        requestType: rejectionModal.requestType,
        id: rejectionModal.id,
        action: 'rejected',
        remarks: rejectionReason.trim(),
      });
      setRejectionModal(null);
      setRejectionReason('');
      await loadData();
    } catch (err) {
      window.alert(err.response?.data?.message || 'Could not reject this.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />

      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
        <Breadcrumb
          items={[
            { label: 'Home', to: '/dashboard' },
            { label: 'Accounting', to: '/dashboard/accounts' },
            { label: 'Approval Center' },
          ]}
        />

        <div className="mt-3 mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <ShieldCheck className="text-petrol-700" size={24} />
              Approval Center
            </h1>
            <p className="mt-1 max-w-xl text-sm text-slate-500">
              Office requests are on the left. Other money requests are on the right. Approve or send one back from here.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex h-9 items-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, person, or reference"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-sm focus:border-petrol-600 focus:outline-none focus:ring-2 focus:ring-petrol-600/15"
            />
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  statusFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {typeFilter && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-petrol-100 bg-petrol-50 px-3 py-2 text-sm text-petrol-800">
            <span>Showing only {TYPE_LABELS[typeFilter] || typeFilter}.</span>
            <button type="button" onClick={clearType} className="font-semibold underline">
              Show both columns
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Queue
            title="Office"
            hint="Daily expenses and office budgets"
            icon={Building2}
            items={officeItems}
            loading={loading}
            openId={openId}
            setOpenId={setOpenId}
            submitting={submitting}
            onApprove={handleApprove}
            onReject={(item) => {
              setRejectionModal(item);
              setRejectionReason('');
            }}
          />
          <Queue
            title="Overall"
            hint="Vouchers, sales, and other money"
            icon={Wallet}
            items={overallItems}
            loading={loading}
            openId={openId}
            setOpenId={setOpenId}
            submitting={submitting}
            onApprove={handleApprove}
            onReject={(item) => {
              setRejectionModal(item);
              setRejectionReason('');
            }}
          />
        </div>
      </main>

      {rejectionModal && (
        <div className="fixed inset-0 z-[100010] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Send this back</h3>
            <p className="mt-1 text-sm text-slate-500">
              Say why, so {rejectionModal.requestedBy || 'the person who sent it'} can fix it.
            </p>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="For example: the bill is missing, or this is over the budget."
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/15"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectionModal(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !rejectionReason.trim()}
                onClick={handleRejectSubmit}
                className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Send back
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Queue({ title, hint, icon: Icon, items, loading, openId, setOpenId, submitting, onApprove, onReject }) {
  const waiting = items.filter((item) => item.status === 'pending');
  const waitingAmount = waiting.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Icon size={16} className="text-petrol-700" />
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold tabular-nums leading-none text-slate-900">{waiting.length}</p>
          <p className="mt-1 text-[11px] text-slate-500">{waiting.length ? `${money(waitingAmount)} waiting` : 'nothing waiting'}</p>
        </div>
      </header>

      <div className="max-h-[70vh] space-y-2 overflow-y-auto p-3 lg:max-h-[calc(100vh-280px)]">
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading…</p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">Nothing in this column.</p>
        ) : (
          items.map((item) => (
            <RequestCard
              key={`${item.requestType}-${item.id}`}
              item={item}
              open={openId === `${item.requestType}-${item.id}`}
              onToggle={() => {
                const key = `${item.requestType}-${item.id}`;
                setOpenId((cur) => (cur === key ? '' : key));
              }}
              submitting={submitting}
              onApprove={() => onApprove(item)}
              onReject={() => onReject(item)}
            />
          ))
        )}
      </div>
    </section>
  );
}

function RequestCard({ item, open, onToggle, submitting, onApprove, onReject }) {
  const pending = item.status === 'pending';
  const dr = item.details?.drAccount || item.details?.debitAccount;
  const cr = item.details?.crAccount || item.details?.creditAccount;
  const tone = item.status === 'approved'
    ? 'bg-emerald-50 text-emerald-700'
    : item.status === 'rejected'
      ? 'bg-rose-50 text-rose-700'
      : 'bg-amber-50 text-amber-700';

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {TYPE_LABELS[item.requestType] || item.typeLabel}
          </p>
          <h3 className="mt-0.5 truncate text-sm font-semibold text-slate-900">{item.title || item.reference || 'Request'}</h3>
          <p className="mt-1 text-xs text-slate-500">
            {item.requestedBy || 'Someone'}
            {item.category ? ` · ${item.category}` : ''}
            {item.date ? ` · ${fmtDate(item.date)}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${tone}`}>
            {item.status === 'pending' ? 'Waiting' : item.status}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {pending && (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={onApprove}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-petrol-700 px-3 text-xs font-semibold text-white hover:bg-petrol-800 disabled:opacity-50"
            >
              <Check size={14} /> Approve
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onReject}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <X size={14} /> Send back
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex h-8 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          Details
          <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {item.reference && <span className="ml-auto font-mono text-[11px] text-slate-400">{item.reference}</span>}
      </div>

      {open && (
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          {(dr || cr) && (
            <p>
              Accounting: {dr || '—'} charged, paid from {cr || '—'}.
            </p>
          )}
          {item.details?.customer && <p>Customer: {item.details.customer}</p>}
          {item.details?.note && <p>Note: {item.details.note}</p>}
          {item.remarks && <p>Note: {item.remarks}</p>}
          {item.attachment && (
            <a
              href={resolveFileUrl(item.attachment)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-petrol-700 hover:underline"
            >
              <Paperclip size={13} /> Open attachment
            </a>
          )}
        </div>
      )}
    </article>
  );
}
