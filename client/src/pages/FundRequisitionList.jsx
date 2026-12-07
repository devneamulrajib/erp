import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import {
  getFundRequisitions,
  createFundRequisition,
  updateFundRequisition,
  addFundRequisitionPayment,
  cancelFundRequisition,
  deleteFundRequisition,
  approveFundRequisition,
  rejectFundRequisition,
  uploadFundRequisitionFiles,
} from '../api/fundRequisition';
import FundRequisitionAttachments, { FUND_FILE_ACCEPT, fileSize } from '../components/FundRequisitionAttachments';
import { getUsers } from '../api/user';
import { canApproveFundRequisition, readStoredUser } from '../config/permissions';
import {
  Accordion,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  KpiCard,
  PageHeader,
  PageShell,
  Pagination,
  RowActions,
  StepCard,
  StickyFormBar,
  TableSkeleton,
  Toast,
  ViewDrawer,
  btnDanger,
  btnOutline,
  btnPrimary,
  cardClass,
  eid,
  inputClass,
  listOf,
  money,
  num,
  scrollToField,
  todayISO,
  useToast,
} from '../components/inventory/AdjustmentKit';
import {
  AlertCircle,
  Banknote,
  ClipboardList,
  Clock,
  PlusCircle,
  Search,
  Wallet,
  X,
} from 'lucide-react';

const CATEGORIES = [
  'Site Expense', // stored value; shown as Field Expense
  'Labour',
  'Supplier Advance',
  'Material',
  'Office',
  'Utility',
  'Transport',
  'Other',
];
const categoryLabel = (c) => (c === 'Site Expense' ? 'Field Expense' : (c || '—'));
const METHODS = ['Cash', 'Cheque', 'Bank'];

const emptyForm = (user) => ({
  date: todayISO(),
  category: '',
  project: '',
  from: user?.id ? String(user.id) : '',
  payTo: '',
  amount: '',
  priority: 'Normal',
  requiredBy: '',
  purpose: '',
  remarks: '',
  linkedReference: '',
});

const emptyFilters = {
  from: '',
  approveStatus: '',
  paymentState: '',
  projectId: '',
  dateFrom: '',
  dateTo: '',
  chip: 'all',
};

function fmtDate(d) {
  if (!d) return '—';
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number);
  if (!y || !m || !day) return '—';
  return new Date(y, m - 1, day).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function statusOf(r) {
  if (r.cancelled || r.approvalStatus === 'Cancelled') return 'Cancelled';
  if (r.approvalStatus === 'Rejected') return 'Rejected';
  if (r.approvalStatus === 'Pending Approval') return 'Pending';
  if (r.paymentState === 'Paid') return 'Paid';
  if (r.paymentState === 'Partial') return 'Partial';
  return 'Approved';
}

const STATUS_BADGE = {
  Approved: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Pending: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  Partial: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Paid: 'bg-forest-50 text-forest ring-1 ring-forest/20',
  Cancelled: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  Rejected: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
};

function StatusBadge({ row }) {
  const s = statusOf(row);
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[s] || 'bg-stone-100 text-slate-600'}`}>
      {s === 'Pending' ? 'Pending approval' : s}
    </span>
  );
}

function PaidBar({ row }) {
  const payable = num(row.payable) || num(row.amount);
  const paid = num(row.paidAmount);
  const pct = payable > 0 ? Math.min(100, Math.round((paid / payable) * 100)) : 0;
  if (row.cancelled || row.approvalStatus === 'Rejected' || row.approvalStatus === 'Pending Approval') {
    return <span className="text-xs text-slate-400">—</span>;
  }
  return (
    <div className="min-w-[110px]">
      <div className="mb-0.5 flex justify-between text-[10px] text-slate-500">
        <span>{money(paid)}</span>
        <span>{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full bg-forest" style={{ width: `${pct}%` }} />
      </div>
      {num(row.balance) > 0 && (
        <p className="mt-0.5 text-[10px] text-amber-700">{money(row.balance)} due</p>
      )}
    </div>
  );
}

function timeline(row) {
  const items = [];
  items.push({
    tone: 'forest',
    title: 'Raised',
    when: fmtDate(row.date),
    text: `${row.from?.name || row.addedBy || 'Someone'} asked for ${money(row.amount)}${row.purpose ? ` — ${row.purpose}` : ''}.`,
  });
  (row.approvals || []).forEach((a, i) => {
    items.push({
      tone: a.approved ? 'forest' : 'amber',
      title: a.approved ? `Approved (${a.name || 'Admin'})` : `Waiting for approval (${a.name || 'Admin'})`,
      when: a.approved && row.approvalNote ? 'Note on file' : undefined,
      text: a.approved
        ? `${money(row.approvedAmount || row.amount)} approved.${row.approvalNote ? ` ${row.approvalNote}` : ''}`
        : 'This requisition is waiting for an admin, superadmin or accountant.',
      key: `ap-${a.id || i}`,
    });
  });
  if (row.rejected) {
    items.push({
      tone: 'rose',
      title: 'Rejected',
      text: row.rejectReason || 'Rejected with no reason recorded.',
    });
  }
  (row.payments || []).forEach((p, i) => {
    items.push({
      tone: 'forest',
      title: `Payment ${p.method || 'Cash'}`,
      when: fmtDate(p.date),
      text: `${money(p.amount)}${p.reference ? ` · Ref ${p.reference}` : ''}${p.transactionId ? ` · ${p.transactionId}` : ''}${p.note ? ` · ${p.note}` : ''}`,
      key: `pay-${p.id || i}`,
    });
  });
  if (row.cancelled) {
    items.push({
      tone: 'rose',
      title: 'Cancelled',
      text: row.cancelReason || 'Cancelled with no reason recorded.',
    });
  } else if (row.paymentStatus === 'Done' || row.paymentState === 'Paid') {
    items.push({
      tone: 'forest',
      title: 'Settled',
      text: 'This requisition is fully paid and closed.',
    });
  }
  return items;
}

const CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending', approveStatus: 'Pending Approval' },
  { id: 'topay', label: 'To pay' },
  { id: 'paid', label: 'Paid', paymentState: 'Paid' },
  { id: 'rejected', label: 'Rejected', approveStatus: 'Rejected' },
  { id: 'cancelled', label: 'Cancelled', approveStatus: 'Cancelled' },
];

export default function FundRequisitionList() {
  const me = readStoredUser();
  const canSettle = canApproveFundRequisition(me);

  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [toast, setToast] = useToast();

  const [showForm, setShowForm] = useState(false);
  const [searchParams] = useSearchParams();
  const prefilledProject = useRef(false);
  useEffect(() => {
    const pid = searchParams.get('project');
    if (!pid || prefilledProject.current) return;
    prefilledProject.current = true;
    setFilters((f) => ({ ...f, projectId: f.projectId || pid }));
    setForm((f) => ({ ...f, project: f.project || pid }));
    setShowForm(true);
  }, [searchParams]);

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => emptyForm(me));
  const [formErrors, setFormErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formFiles, setFormFiles] = useState([]); // bills / receipts picked in the form, uploaded after save

  const [viewRow, setViewRow] = useState(null);
  const [deleteRow, setDeleteRow] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [approveRow, setApproveRow] = useState(null);
  const [approvedAmount, setApprovedAmount] = useState('');
  const [approvalNote, setApprovalNote] = useState('');
  const [approveError, setApproveError] = useState('');
  const [approving, setApproving] = useState(false);

  const [rejectRow, setRejectRow] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const [paymentRow, setPaymentRow] = useState(null);
  const [payment, setPayment] = useState({ amount: '', method: 'Cash', date: todayISO(), reference: '', note: '', account: '', markDone: false });
  const [paymentError, setPaymentError] = useState('');
  const [paying, setPaying] = useState(false);

  const [cancelRow, setCancelRow] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (filters.dateFrom) params.dateFrom = filters.dateFrom;
      if (filters.dateTo) params.dateTo = filters.dateTo;
      if (filters.projectId) params.projectId = filters.projectId;
      if (filters.from) params.from = filters.from;
      if (filters.approveStatus) params.approveStatus = filters.approveStatus;
      if (filters.paymentState) params.paymentState = filters.paymentState;
      const data = await getFundRequisitions(params);
      setRows(listOf(data));
    } catch (err) {
      setRows([]);
      setError(err.response?.data?.message || err.message || 'Could not load fund requisitions.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadRows(); }, [loadRows]);

  useEffect(() => {
    getUsers().then((res) => setUsers(listOf(res))).catch(() => {});
    api.get('/projects').then((res) => setProjects(listOf(res))).catch(() => {});
  }, []);

  function setChip(id) {
    const chip = CHIPS.find((c) => c.id === id) || CHIPS[0];
    setFilters((f) => ({
      ...f,
      chip: chip.id,
      approveStatus: chip.approveStatus || '',
      paymentState: chip.paymentState || '',
    }));
    setPage(1);
  }

  function patchFilter(key, value) {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filters.chip === 'topay' && !(num(r.balance) > 0 && r.approvalStatus === 'Approved')) return false;
      if (!q) return true;
      return [r.reference, r.project?.name, r.from?.name, r.payTo, r.category, r.purpose]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, filters.chip]);

  useEffect(() => { setPage(1); }, [search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize) || 1);
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const live = rows.filter((r) => !r.cancelled);
  const kpis = {
    total: rows.length,
    pending: live.filter((r) => r.approvalStatus === 'Pending Approval').length,
    requested: live.reduce((s, r) => s + num(r.amount), 0),
    paid: live.reduce((s, r) => s + num(r.paidAmount), 0),
    due: live.reduce((s, r) => s + num(r.balance), 0),
  };

  const hasFilters = Boolean(
    filters.from || filters.approveStatus || filters.paymentState || filters.projectId
    || filters.dateFrom || filters.dateTo || filters.chip !== 'all' || search.trim(),
  );

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function openAdd() {
    setFormFiles([]);
    setEditingId(null);
    setForm(emptyForm(me));
    setFormErrors({});
    setFormError('');
    setShowForm(true);
  }

  function openEdit(row) {
    setFormFiles([]);
    setEditingId(row.id);
    setForm({
      date: row.date || todayISO(),
      category: row.category || '',
      project: row.projectId ?? '',
      from: row.fromUserId ?? '',
      payTo: row.payTo || '',
      amount: row.amount ?? '',
      priority: row.priority || 'Normal',
      requiredBy: row.requiredBy || '',
      purpose: row.purpose || '',
      remarks: row.remarks || '',
      linkedReference: row.linkedReference || '',
    });
    setFormErrors({});
    setFormError('');
    setShowForm(true);
  }

  function validateForm() {
    const errs = {};
    if (!form.date) errs.date = 'Pick a date.';
    if (!form.category) errs.category = 'Choose a category.';
    if (num(form.amount) <= 0) errs.amount = 'Amount must be greater than 0.';
    if (!String(form.purpose || '').trim()) errs.purpose = 'Say what this money is for.';
    if (form.requiredBy && form.date && form.requiredBy < form.date) {
      errs.requiredBy = 'Needed-by cannot be before the requisition date.';
    }
    return errs;
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setFormError('');
    const errs = validateForm();
    setFormErrors(errs);
    if (Object.keys(errs).length) {
      scrollToField(Object.keys(errs)[0]);
      return;
    }
    setSubmitting(true);
    try {
      const payload = { ...form, amount: num(form.amount) };
      delete payload.site;
      const saved = editingId ? await updateFundRequisition(editingId, payload) : await createFundRequisition(payload);
      let fileNote = '';
      if (formFiles.length && (saved?.id || editingId)) {
        try {
          await uploadFundRequisitionFiles(saved?.id || editingId, formFiles);
        } catch (uploadErr) {
          fileNote = ` The files were not attached: ${uploadErr.response?.data?.message || 'upload failed'}. Open it and use Add files.`;
        }
      }
      setFormFiles([]);
      setShowForm(false);
      setToast({ message: `${editingId ? 'Requisition updated.' : 'Requisition submitted for approval.'}${fileNote}` });
      await loadRows();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Could not save this requisition.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!deleteRow) return;
    setDeleting(true);
    try {
      await deleteFundRequisition(deleteRow.id);
      setDeleteRow(null);
      if (viewRow?.id === deleteRow.id) setViewRow(null);
      setToast({ message: `${deleteRow.reference || 'Requisition'} deleted.` });
      await loadRows();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || err.message || 'Could not delete.' });
    } finally {
      setDeleting(false);
    }
  }

  function openApprove(row) {
    setApproveRow(row);
    setApprovedAmount(row.amount ?? '');
    setApprovalNote('');
    setApproveError('');
  }

  async function handleApprove() {
    const amt = num(approvedAmount);
    if (amt <= 0) return setApproveError('Approved amount must be greater than 0.');
    if (amt > num(approveRow.amount)) return setApproveError(`Cannot exceed the requested amount (${money(approveRow.amount)}).`);
    setApproving(true);
    try {
      const updated = await approveFundRequisition(approveRow.id, { approvedAmount: amt, note: approvalNote.trim() });
      setApproveRow(null);
      setViewRow(updated);
      setToast({ message: `${approveRow.reference} approved for ${money(amt)}.` });
      await loadRows();
    } catch (err) {
      setApproveError(err.response?.data?.message || err.message || 'Approval failed.');
    } finally {
      setApproving(false);
    }
  }

  async function handleReject() {
    if (!rejectReason.trim()) return setRejectError('A reason is required.');
    setRejecting(true);
    try {
      await rejectFundRequisition(rejectRow.id, { reason: rejectReason.trim() });
      setRejectRow(null);
      if (viewRow?.id === rejectRow.id) setViewRow(null);
      setToast({ message: `${rejectRow.reference} rejected.` });
      await loadRows();
    } catch (err) {
      setRejectError(err.response?.data?.message || err.message || 'Could not reject.');
    } finally {
      setRejecting(false);
    }
  }

  function openPay(row) {
    setPaymentRow(row);
    setPayment({
      amount: row.balance || '',
      method: 'Cash',
      date: todayISO(),
      reference: '',
      note: '',
      account: '',
      markDone: false,
    });
    setPaymentError('');
  }

  async function handlePay() {
    const amt = num(payment.amount);
    if (amt <= 0) return setPaymentError('Enter a payment amount greater than 0.');
    if (amt > num(paymentRow.balance)) return setPaymentError(`Cannot exceed the remaining balance (${money(paymentRow.balance)}).`);
    if (!payment.date) return setPaymentError('Pick a payment date.');
    setPaying(true);
    try {
      const payload = {
        amount: amt,
        method: payment.method,
        date: payment.date,
        reference: payment.reference,
        note: payment.note,
        account: payment.account,
        markDone: payment.markDone,
      };
      const updated = await addFundRequisitionPayment(paymentRow.id, payload);
      setPaymentRow(null);
      setViewRow(updated);
      setToast({ message: `Payment of ${money(amt)} recorded.` });
      await loadRows();
    } catch (err) {
      setPaymentError(err.response?.data?.message || err.message || 'Payment failed.');
    } finally {
      setPaying(false);
    }
  }

  async function handleCancel() {
    if (!cancelReason.trim()) return setCancelError('A reason is required to cancel.');
    setCancelling(true);
    try {
      await cancelFundRequisition(cancelRow.id, { reason: cancelReason.trim() });
      setCancelRow(null);
      if (viewRow?.id === cancelRow.id) setViewRow(null);
      setToast({ message: `${cancelRow.reference} cancelled.` });
      await loadRows();
    } catch (err) {
      setCancelError(err.response?.data?.message || err.message || 'Could not cancel.');
    } finally {
      setCancelling(false);
    }
  }

  const chipCls = (on) =>
    `h-8 rounded-full px-3 text-xs font-semibold transition ${
      on ? 'bg-forest text-lime-200' : 'border border-stone-200 bg-white text-slate-600 hover:bg-stone-50'
    }`;

  function actionsFor(row) {
    return {
      onView: () => setViewRow(row),
      onEdit: row.canEdit ? () => openEdit(row) : undefined,
      onDelete: row.canDelete ? () => setDeleteRow(row) : undefined,
    };
  }

  const settleButtons = (row, compact) => {
    if (!canSettle) return null;
    const btn = compact
      ? 'inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold'
      : 'inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold';
    return (
      <div className="flex flex-wrap gap-1.5">
        {row.canApprove && (
          <button type="button" className={`${btn} bg-forest text-white hover:bg-forest-900`} onClick={() => openApprove(row)}>Approve</button>
        )}
        {row.canApprove && (
          <button type="button" className={`${btn} border border-rose-200 bg-white text-rose-700 hover:bg-rose-50`} onClick={() => { setRejectRow(row); setRejectReason(''); setRejectError(''); }}>Reject</button>
        )}
        {row.canPay && (
          <button type="button" className={`${btn} border border-forest/30 bg-forest-50 text-forest hover:bg-lime-100`} onClick={() => openPay(row)}>Pay</button>
        )}
        {row.canCancel && (
          <button type="button" className={`${btn} border border-stone-200 bg-white text-slate-600 hover:bg-stone-50`} onClick={() => { setCancelRow(row); setCancelReason(''); setCancelError(''); }}>Cancel</button>
        )}
      </div>
    );
  };

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Requisition', to: '/requisition-module/fund-requisition' }, { label: 'Fund Requisition' }]}
        title="Fund Requisition"
        subtitle="Raise a request for cash, have an admin or accountant approve it, then record the payment. Paid amounts with a project are picked up in Project P&L."
      >
        <button type="button" className={btnPrimary} onClick={openAdd}>
          <PlusCircle className="size-4" />
          New fund requisition
        </button>
      </PageHeader>

      <ErrorBanner message={error} onRetry={loadRows} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard label="Requisitions" value={String(kpis.total)} hint={kpis.pending ? `${kpis.pending} waiting` : undefined} icon={ClipboardList} loading={loading} />
        <KpiCard label="Pending approval" value={String(kpis.pending)} icon={Clock} tone="amber" loading={loading} />
        <KpiCard label="Requested" value={money(kpis.requested)} icon={Wallet} tone="slate" loading={loading} />
        <KpiCard label="Paid" value={money(kpis.paid)} icon={Banknote} loading={loading} />
        <KpiCard label="Still due" value={money(kpis.due)} icon={AlertCircle} tone="amber" loading={loading} />
      </div>

      <div className={`${cardClass} p-4`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {CHIPS.map((c) => (
            <button key={c.id} type="button" className={chipCls(filters.chip === c.id)} onClick={() => setChip(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="From">
            <input type="date" className={inputClass} value={filters.dateFrom} onChange={(e) => patchFilter('dateFrom', e.target.value)} />
          </Field>
          <Field label="To">
            <input type="date" className={inputClass} value={filters.dateTo} onChange={(e) => patchFilter('dateTo', e.target.value)} />
          </Field>
          <Field label="Project">
            <select className={inputClass} value={filters.projectId} onChange={(e) => patchFilter('projectId', e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Requested by">
            <select className={inputClass} value={filters.from} onChange={(e) => patchFilter('from', e.target.value)}>
              <option value="">Anyone</option>
              {users.map((u) => <option key={eid(u)} value={eid(u)}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input type="search" className={`${inputClass} pl-9`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Number, purpose, payee…" />
            </div>
          </Field>
        </div>
        {hasFilters && (
          <div className="mt-3">
            <button
              type="button"
              className="text-sm font-semibold text-forest hover:underline"
              onClick={() => { setFilters(emptyFilters); setSearch(''); setPage(1); }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      <div className={cardClass}>
        {loading ? (
          <TableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={hasFilters ? 'No requisitions match these filters' : 'No fund requisitions yet'}
            text={hasFilters
              ? 'Try clearing the date range or status chips. Dates left blank show every requisition.'
              : 'Raise a fund requisition when someone needs cash for a project, a supplier, wages or office costs. Saving it sends it for approval.'}
            actionLabel={hasFilters ? undefined : 'New fund requisition'}
            onAction={hasFilters ? undefined : openAdd}
            resetLabel={hasFilters ? 'Clear filters' : undefined}
            onReset={hasFilters ? () => { setFilters(emptyFilters); setSearch(''); } : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-4 py-3">Number</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Requested by</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Requested</th>
                    <th className="px-4 py-3">Paid / due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((r) => (
                    <tr key={r.id} className="border-b border-stone-100 last:border-0 hover:bg-stone-50/80">
                      <td className="px-4 py-3">
                        <button type="button" className="font-semibold text-forest hover:underline" onClick={() => setViewRow(r)}>
                          {r.reference || `REQ-${r.id}`}
                        </button>
                        {r.priority === 'Urgent' && <span className="ml-2 text-[10px] font-semibold uppercase text-amber-700">Urgent</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{fmtDate(r.date)}</td>
                      <td className="px-4 py-3 text-slate-700">{r.project?.name || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{r.from?.name || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{categoryLabel(r.category)}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{money(r.amount)}</td>
                      <td className="px-4 py-3"><PaidBar row={r} /></td>
                      <td className="px-4 py-3"><StatusBadge row={r} /></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {settleButtons(r, true)}
                          <RowActions {...actionsFor(r)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 p-3 md:hidden">
              {paged.map((r) => (
                <article key={r.id} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" className="text-left font-semibold text-forest" onClick={() => setViewRow(r)}>
                      {r.reference || `REQ-${r.id}`}
                    </button>
                    <StatusBadge row={r} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{fmtDate(r.date)} · {r.project?.name || 'No project'} · {r.from?.name || '—'}</p>
                  <p className="mt-1 text-sm text-slate-700">{categoryLabel(r.category)}{r.purpose ? ` — ${r.purpose}` : ''}</p>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{money(r.amount)}</p>
                      <PaidBar row={r} />
                    </div>
                    <RowActions {...actionsFor(r)} />
                  </div>
                  <div className="mt-3">{settleButtons(r, true)}</div>
                </article>
              ))}
            </div>

            <Pagination page={safePage} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
      </div>

      <ViewDrawer
        open={!!viewRow}
        title={viewRow ? (viewRow.reference || 'Fund requisition') : ''}
        onClose={() => setViewRow(null)}
        footer={viewRow ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {viewRow.canEdit && <button type="button" className={btnOutline} onClick={() => { setViewRow(null); openEdit(viewRow); }}>Edit</button>}
              {viewRow.canDelete && <button type="button" className={btnDanger} onClick={() => setDeleteRow(viewRow)}>Delete</button>}
            </div>
            {settleButtons(viewRow, false)}
          </div>
        ) : null}
      >
        {viewRow && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge row={viewRow} />
              {viewRow.priority === 'Urgent' && <span className="text-xs font-semibold uppercase text-amber-700">Urgent</span>}
            </div>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Date</dt><dd className="text-sm font-medium">{fmtDate(viewRow.date)}</dd></div>
              <div><dt className="text-xs text-slate-500">Needed by</dt><dd className="text-sm font-medium">{fmtDate(viewRow.requiredBy)}</dd></div>
              <div><dt className="text-xs text-slate-500">Project</dt><dd className="text-sm font-medium">{viewRow.project?.name || '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">Requested by</dt><dd className="text-sm font-medium">{viewRow.from?.name || '—'}</dd></div>
              <div><dt className="text-xs text-slate-500">Category</dt><dd className="text-sm font-medium">{categoryLabel(viewRow.category)}</dd></div>
              <div><dt className="text-xs text-slate-500">Pay to</dt><dd className="text-sm font-medium">{viewRow.payTo || '—'}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Purpose</dt><dd className="text-sm font-medium">{viewRow.purpose || '—'}</dd></div>
              {viewRow.remarks && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Remarks</dt><dd className="text-sm">{viewRow.remarks}</dd></div>}
              {viewRow.linkedReference && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Linked reference</dt><dd className="text-sm">{viewRow.linkedReference}</dd></div>}
            </dl>
            <div className={`${cardClass} p-4`}>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Requested</span><span className="font-semibold">{money(viewRow.amount)}</span>
              </div>
              <div className="mt-1 flex justify-between text-sm">
                <span className="text-slate-500">Approved</span><span className="font-semibold">{money(viewRow.payable || viewRow.approvedAmount)}</span>
              </div>
              <div className="mt-3"><PaidBar row={viewRow} /></div>
            </div>
            <FundRequisitionAttachments
              row={viewRow}
              canUpload={!viewRow.cancelled}
              canRemove={viewRow.canEdit || canSettle}
              onUpdated={(updated) => { setViewRow(updated); loadRows(); }}
              onMessage={(message) => setToast({ message })}
            />
            <div>
              <h4 className="mb-3 text-sm font-semibold text-slate-800">History</h4>
              <ol className="space-y-3 border-l-2 border-stone-200 pl-4">
                {timeline(viewRow).map((ev, i) => (
                  <li key={ev.key || i} className="relative">
                    <span className={`absolute -left-[21px] top-1 size-2.5 rounded-full ${ev.tone === 'rose' ? 'bg-rose-500' : ev.tone === 'amber' ? 'bg-amber-500' : 'bg-forest'}`} />
                    <p className="text-sm font-semibold text-slate-800">{ev.title}{ev.when ? <span className="ml-2 font-normal text-slate-400">{ev.when}</span> : null}</p>
                    <p className="text-sm text-slate-600">{ev.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </ViewDrawer>

      {showForm && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close" onClick={() => !submitting && setShowForm(false)} />
          <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-cream shadow-2xl">
            <header className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{editingId ? 'Edit fund requisition' : 'New fund requisition'}</h3>
                <p className="mt-0.5 text-sm text-slate-500">
                  {editingId ? 'You can change this only while it is still waiting for approval and unpaid.' : 'Saving this sends it for approval. There is no separate draft.'}
                </p>
              </div>
              <button type="button" className="rounded-lg p-1.5 text-slate-400 hover:bg-stone-50" onClick={() => !submitting && setShowForm(false)} aria-label="Close">
                <X className="size-5" />
              </button>
            </header>
            <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {formError && <ErrorBanner message={formError} />}
                <StepCard step="1" title="What is needed" hint="Date, category, amount and who is asking." error={formErrors.date || formErrors.category || formErrors.amount}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Date" required name="date" error={formErrors.date}>
                      <input type="date" className={inputClass} value={form.date} onChange={(e) => setField('date', e.target.value)} />
                    </Field>
                    <Field label="Category" required name="category" error={formErrors.category}>
                      <select className={inputClass} value={form.category} onChange={(e) => setField('category', e.target.value)}>
                        <option value="">Choose a category</option>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                      </select>
                    </Field>
                    <Field label="Amount (৳)" required name="amount" error={formErrors.amount}>
                      <input type="number" min="0" step="0.01" className={inputClass} value={form.amount} onChange={(e) => setField('amount', e.target.value)} />
                    </Field>
                    <Field label="Priority">
                      <select className={inputClass} value={form.priority} onChange={(e) => setField('priority', e.target.value)}>
                        <option value="Normal">Normal</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </Field>
                    <Field label="Project" hint="Optional. Paid amounts on a project are picked up in Project P&L.">
                      <select className={inputClass} value={form.project} onChange={(e) => setField('project', e.target.value)}>
                        <option value="">No project</option>
                        {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Requested by">
                      <select className={inputClass} value={form.from} onChange={(e) => setField('from', e.target.value)}>
                        <option value="">Me / current user</option>
                        {users.map((u) => <option key={eid(u)} value={eid(u)}>{u.name}</option>)}
                      </select>
                    </Field>
                  </div>
                </StepCard>
                <StepCard step="2" title="Purpose and payee" hint="Say what the money is for and who should receive it." error={formErrors.purpose || formErrors.requiredBy}>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Purpose" required name="purpose" error={formErrors.purpose} className="sm:col-span-2">
                      <textarea className={`${inputClass} h-24 py-2`} value={form.purpose} onChange={(e) => setField('purpose', e.target.value)} placeholder="e.g. Weekly labour wages for Block A" />
                    </Field>
                    <Field label="Pay to">
                      <input type="text" className={inputClass} value={form.payTo} onChange={(e) => setField('payTo', e.target.value)} placeholder="Person or supplier" />
                    </Field>
                    <Field label="Needed by" name="requiredBy" error={formErrors.requiredBy}>
                      <input type="date" className={inputClass} value={form.requiredBy} onChange={(e) => setField('requiredBy', e.target.value)} />
                    </Field>
                  </div>
                </StepCard>
                <Accordion title="More details" hint="Remarks, a linked reference, or bill / receipt files. Optional.">
                  <div className="grid grid-cols-1 gap-4 px-5 pb-5 sm:grid-cols-2 sm:px-7">
                    <Field label="Remarks" className="sm:col-span-2">
                      <textarea className={`${inputClass} h-20 py-2`} value={form.remarks} onChange={(e) => setField('remarks', e.target.value)} />
                    </Field>
                    <Field label="Linked reference" hint="A bill, PO or other number, if you have one.">
                      <input type="text" className={inputClass} value={form.linkedReference} onChange={(e) => setField('linkedReference', e.target.value)} />
                    </Field>
                    <Field label="Bill / receipt files" hint="Photos, PDF, Excel or Word. Up to 5 files, 10 MB each." className="sm:col-span-2">
                      <input
                        type="file"
                        multiple
                        accept={FUND_FILE_ACCEPT}
                        className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-lime-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-forest hover:file:bg-lime-200"
                        onChange={(e) => { setFormFiles((prev) => [...prev, ...(e.target.files || [])].slice(0, 5)); e.target.value = ''; }}
                      />
                      {formFiles.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {formFiles.map((f, i) => (
                            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-stone-200">
                              {f.name} <span className="text-slate-400">{fileSize(f.size)}</span>
                              <button type="button" className="text-slate-400 hover:text-rose-600" aria-label={`Remove ${f.name}`} onClick={() => setFormFiles((prev) => prev.filter((_, j) => j !== i))}>
                                <X className="size-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Field>
                  </div>
                </Accordion>
              </div>
              <div className="px-5">
                <StickyFormBar summary={editingId ? 'Changes apply only while this is still waiting for approval.' : 'Saving submits this for approval. An admin or accountant will review it.'}>
                  <button type="button" className={btnOutline} disabled={submitting} onClick={() => setShowForm(false)}>Back</button>
                  <button type="submit" className={btnPrimary} disabled={submitting}>
                    {submitting ? 'Saving…' : (editingId ? 'Save changes' : 'Save & submit for approval')}
                  </button>
                </StickyFormBar>
              </div>
            </form>
          </aside>
        </div>
      )}

      <ActionDialog
        open={!!approveRow}
        title={`Approve ${approveRow?.reference || ''}`}
        onCancel={() => !approving && setApproveRow(null)}
        onConfirm={handleApprove}
        confirmLabel="Approve"
        busy={approving}
        error={approveError}
      >
        <Field label="Approved amount (৳)" required>
          <input type="number" min="0" step="0.01" className={inputClass} value={approvedAmount} onChange={(e) => setApprovedAmount(e.target.value)} />
        </Field>
        <p className="text-xs text-slate-500">Requested: {approveRow ? money(approveRow.amount) : '—'}. You can approve less, but not more.</p>
        <Field label="Note (optional)">
          <textarea className={`${inputClass} h-20 py-2`} value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} />
        </Field>
        {approveRow && (approveRow.attachments || []).length > 0 && (
          <FundRequisitionAttachments row={approveRow} canUpload={false} canRemove={false} />
        )}
      </ActionDialog>

      <ActionDialog
        open={!!rejectRow}
        title={`Reject ${rejectRow?.reference || ''}`}
        onCancel={() => !rejecting && setRejectRow(null)}
        onConfirm={handleReject}
        confirmLabel="Reject"
        danger
        busy={rejecting}
        error={rejectError}
      >
        <Field label="Reason" required>
          <textarea className={`${inputClass} h-24 py-2`} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        </Field>
      </ActionDialog>

      <ActionDialog
        open={!!paymentRow}
        title={`Record payment — ${paymentRow?.reference || ''}`}
        onCancel={() => !paying && setPaymentRow(null)}
        onConfirm={handlePay}
        confirmLabel="Record payment"
        busy={paying}
        error={paymentError}
      >
        <p className="text-sm text-slate-600">Remaining balance: {paymentRow ? money(paymentRow.balance) : '—'}.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Amount (৳)" required>
            <input type="number" min="0" step="0.01" className={inputClass} value={payment.amount} onChange={(e) => setPayment((p) => ({ ...p, amount: e.target.value }))} />
          </Field>
          <Field label="Date" required>
            <input type="date" className={inputClass} value={payment.date} onChange={(e) => setPayment((p) => ({ ...p, date: e.target.value }))} />
          </Field>
          <Field label="Method">
            <select className={inputClass} value={payment.method} onChange={(e) => setPayment((p) => ({ ...p, method: e.target.value }))}>
              {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Account (optional)" hint="Bank or cash account name. Stored with the payment note — there is no separate account column.">
            <input type="text" className={inputClass} value={payment.account} onChange={(e) => setPayment((p) => ({ ...p, account: e.target.value }))} placeholder="e.g. DBBL current, Petty cash" />
          </Field>
          <Field label="Reference">
            <input type="text" className={inputClass} value={payment.reference} onChange={(e) => setPayment((p) => ({ ...p, reference: e.target.value }))} placeholder="Cheque or transfer no." />
          </Field>
          <Field label="Note">
            <input type="text" className={inputClass} value={payment.note} onChange={(e) => setPayment((p) => ({ ...p, note: e.target.value }))} />
          </Field>
        </div>
        <label className="mt-1 flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={payment.markDone} onChange={(e) => setPayment((p) => ({ ...p, markDone: e.target.checked }))} />
          <span>Close this requisition now even if the payment is only partial. A full payment closes it automatically.</span>
        </label>
      </ActionDialog>

      <ActionDialog
        open={!!cancelRow}
        title={`Cancel ${cancelRow?.reference || ''}`}
        onCancel={() => !cancelling && setCancelRow(null)}
        onConfirm={handleCancel}
        confirmLabel="Cancel requisition"
        danger
        busy={cancelling}
        error={cancelError}
      >
        <p className="text-sm text-slate-600">Only approved, unpaid requisitions can be cancelled. A reason is required.</p>
        <Field label="Reason" required>
          <textarea className={`${inputClass} h-24 py-2`} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </Field>
      </ActionDialog>

      <ConfirmDialog
        open={!!deleteRow}
        title={`Delete ${deleteRow?.reference || 'this requisition'}?`}
        text="This cannot be undone. Only requisitions that have not been approved or paid can be deleted."
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setDeleteRow(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}

function ActionDialog({ open, title, children, onCancel, onConfirm, confirmLabel, danger, busy, error }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close" onClick={busy ? undefined : onCancel} />
      <div role="dialog" aria-modal="true" className={`${cardClass} relative z-10 w-full max-w-lg p-6`}>
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <div className="mt-4 space-y-3">{children}</div>
        {error && <p className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btnOutline} disabled={busy} onClick={onCancel}>Back</button>
          <button type="button" className={danger ? btnDanger : btnPrimary} disabled={busy} onClick={onConfirm}>
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
