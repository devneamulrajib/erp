import { useCallback, useEffect, useMemo, useState } from 'react';
import { getFundRequisitions } from '../api/fundRequisition';
import { getUsers } from '../api/user';
import api from '../api/axios';
import InventoryReportShell, { FilterField, ViewDrawer } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatBdt,
  formatDhaka,
  listOf,
  num,
  periodLabel,
} from '../components/inventory/inventoryReportExport';

const REQUISITION_REPORT_TABS = [
  { to: '/requisition-module/reports/fund-requisition', label: 'Fund Requisition', short: 'Fund' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'All (except cancelled)' },
  { value: 'approve:Pending Approval', label: 'Pending approval' },
  { value: 'approve:Approved', label: 'Approved' },
  { value: 'approve:Rejected', label: 'Rejected' },
  { value: 'pay:Unpaid', label: 'Unpaid' },
  { value: 'pay:Partial', label: 'Partially paid' },
  { value: 'pay:Paid', label: 'Paid' },
  { value: 'approve:Cancelled', label: 'Cancelled' },
];

function categoryLabel(c) {
  return c === 'Site Expense' ? 'Field Expense' : (c || '—');
}

function statusLabel(r) {
  if (r.cancelled || r.approvalStatus === 'Cancelled') return 'Cancelled';
  if (r.approvalStatus === 'Rejected') return 'Rejected';
  if (r.approvalStatus === 'Pending Approval') return 'Pending';
  if (r.paymentState === 'Paid') return 'Paid';
  if (r.paymentState === 'Partial') return 'Partial';
  return 'Approved';
}

function localDate(d) {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
}

function todayStr() {
  return localDate(new Date());
}

function yearStart() {
  const d = new Date();
  return localDate(new Date(d.getFullYear(), 0, 1));
}

function presetRange(id) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (id) {
    case 'month':
      return [localDate(new Date(y, m, 1)), todayStr()];
    case 'lastMonth':
      return [localDate(new Date(y, m - 1, 1)), localDate(new Date(y, m, 0))];
    case 'days90':
      return [localDate(new Date(y, m, now.getDate() - 90)), todayStr()];
    case 'year':
      return [yearStart(), todayStr()];
    default:
      return ['', ''];
  }
}

const PRESETS = [
  { id: 'year', label: 'This year' },
  { id: 'month', label: 'This month' },
  { id: 'days90', label: 'Last 90 days' },
  { id: 'all', label: 'All time' },
];

function reportId() {
  return `REQ-FR-${todayStr().replace(/-/g, '')}`;
}

export default function FundRequisitionReportPage() {
  // Default to this calendar year so the dashboard shows data even early in a month.
  // Empty from/to means all time (the API applies no date filter).
  const [from, setFrom] = useState(yearStart);
  const [to, setTo] = useState(todayStr);
  const [status, setStatus] = useState('');
  const [projectId, setProjectId] = useState('');
  const [requestedBy, setRequestedBy] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [generatedAt, setGeneratedAt] = useState(() => formatDhaka());
  const [openRow, setOpenRow] = useState(null);

  const rangeInvalid = !!(from && to && from > to);

  const load = useCallback(async () => {
    if (rangeInvalid) {
      setRows([]);
      setLoading(false);
      setError('The start date cannot be after the end date.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.dateFrom = from;
      if (to) params.dateTo = to;
      if (projectId) params.projectId = projectId;
      if (requestedBy) params.from = requestedBy;
      if (status.startsWith('approve:')) params.approveStatus = status.slice(8);
      if (status.startsWith('pay:')) params.paymentState = status.slice(4);
      const [data, pRes] = await Promise.all([
        getFundRequisitions(params),
        api.get('/projects').catch(() => ({ data: [] })),
      ]);
      setRows(listOf(data));
      setProjects(listOf(pRes));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setRows([]);
      setError(err.response?.data?.message || err.message || 'Could not load the fund requisition report.');
    } finally {
      setLoading(false);
    }
  }, [from, to, status, projectId, requestedBy, rangeInvalid]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getUsers().then((res) => setUsers(listOf(res))).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (!q) return true;
      return [r.reference, r.project?.name, r.from?.name, r.payTo, r.category, r.purpose, r.payTo]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search]);

  const mapped = useMemo(() => filtered.map((r) => ({
    __id: eid(r),
    id: r.id,
    date: r.date || '',
    reference: r.reference || '',
    project: r.project?.name || 'No project',
    fromName: r.from?.name || '—',
    payTo: r.payTo || '—',
    category: categoryLabel(r.category),
    purpose: r.purpose || '—',
    priority: r.priority || 'Normal',
    requested: num(r.amount),
    approved: num(r.payable),
    paid: num(r.paidAmount),
    balance: num(r.balance),
    status: statusLabel(r),
  })), [filtered]);

  const sections = useMemo(() => {
    const map = new Map();
    mapped.forEach((r) => {
      if (!map.has(r.project)) map.set(r.project, []);
      map.get(r.project).push(r);
    });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([title, groupRows]) => ({
        title,
        rows: groupRows,
        subtotal: {
          requested: groupRows.reduce((s, r) => s + r.requested, 0),
          approved: groupRows.reduce((s, r) => s + r.approved, 0),
          paid: groupRows.reduce((s, r) => s + r.paid, 0),
          balance: groupRows.reduce((s, r) => s + r.balance, 0),
        },
      }));
  }, [mapped]);

  const grandTotal = {
    label: 'Grand Total',
    requested: mapped.reduce((s, r) => s + r.requested, 0),
    approved: mapped.reduce((s, r) => s + r.approved, 0),
    paid: mapped.reduce((s, r) => s + r.paid, 0),
    balance: mapped.reduce((s, r) => s + r.balance, 0),
  };

  const pendingCount = mapped.filter((r) => r.status === 'Pending').length;
  const summary = [
    { label: 'Requisitions', value: String(mapped.length), hint: pendingCount ? `${pendingCount} pending approval` : undefined },
    { label: 'Requested', value: formatBdt(grandTotal.requested) },
    { label: 'Approved', value: formatBdt(grandTotal.approved) },
    { label: 'Paid', value: formatBdt(grandTotal.paid) },
    { label: 'Still due', value: formatBdt(grandTotal.balance) },
  ];

  const byProject = useMemo(() => {
    const map = new Map();
    mapped.forEach((r) => {
      const cur = map.get(r.project) || { name: r.project, value: 0 };
      cur.value += r.requested;
      map.set(r.project, cur);
    });
    return [...map.values()].sort((a, b) => b.value - a.value);
  }, [mapped]);

  const byStatus = useMemo(() => {
    const map = new Map();
    mapped.forEach((r) => {
      const cur = map.get(r.status) || { name: r.status, value: 0 };
      cur.value += r.requested;
      map.set(r.status, cur);
    });
    return [...map.values()].sort((a, b) => b.value - a.value);
  }, [mapped]);

  const byRequester = useMemo(() => {
    const map = new Map();
    mapped.forEach((r) => {
      const cur = map.get(r.fromName) || { name: r.fromName, value: 0 };
      cur.value += r.requested;
      map.set(r.fromName, cur);
    });
    return [...map.values()].sort((a, b) => b.value - a.value).slice(0, 8);
  }, [mapped]);

  const byCategory = useMemo(() => {
    const map = new Map();
    mapped.forEach((r) => {
      const cur = map.get(r.category) || { name: r.category, value: 0 };
      cur.value += r.requested;
      map.set(r.category, cur);
    });
    return [...map.values()].sort((a, b) => b.value - a.value).slice(0, 8);
  }, [mapped]);

  const charts = [
    { title: 'Requested amount by project', money: true, items: byProject },
    { title: 'By status', money: true, items: byStatus },
    { title: 'By requested by', money: true, items: byRequester },
    { title: 'Top categories', money: true, items: byCategory },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14 },
    { key: 'reference', header: 'Number', xlsxWidth: 14 },
    { key: 'fromName', header: 'Requested by', xlsxWidth: 18 },
    { key: 'category', header: 'Category', xlsxWidth: 16 },
    { key: 'purpose', header: 'Purpose', xlsxWidth: 28 },
    { key: 'requested', header: 'Requested', type: 'money' },
    { key: 'approved', header: 'Approved', type: 'money' },
    { key: 'paid', header: 'Paid', type: 'money' },
    { key: 'balance', header: 'Due', type: 'money' },
    { key: 'status', header: 'Status', xlsxWidth: 12 },
  ];

  const hasFilters = Boolean(from || to || status || projectId || requestedBy || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(projectId))?.name;
  const userName = users.find((u) => String(eid(u)) === String(requestedBy))?.name;
  const statusName = STATUS_OPTIONS.find((s) => s.value === status)?.label;
  const filterSummary = [
    !from && !to ? 'All dates' : null,
    projectName ? `Project: ${projectName}` : null,
    userName ? `Requested by: ${userName}` : null,
    status ? `Status: ${statusName}` : null,
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ') || 'All projects, all statuses';

  const chipCls = (active) =>
    `h-8 rounded-full px-3 text-xs font-semibold transition ${
      active ? 'bg-[#0f3d33] text-[#d9f99d]' : 'border border-stone-200 bg-white text-stone-600 hover:bg-[#f6f5f0]'
    }`;

  const isYear = from === yearStart() && to === todayStr();
  const isAll = !from && !to;
  const isMonth = from === presetRange('month')[0] && to === presetRange('month')[1];
  const is90 = from === presetRange('days90')[0] && to === presetRange('days90')[1];

  return (
    <InventoryReportShell
      title="Fund Requisition Report"
      tabs={REQUISITION_REPORT_TABS}
      moduleLabel="Requisition report"
      companySub="Trikon Real Estate & Developments  ·  Requisition"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => {
        setFrom(yearStart());
        setTo(todayStr());
        setStatus('');
        setProjectId('');
        setRequestedBy('');
        setSearch('');
      }}
      period={!from && !to ? 'All dates' : periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportId()}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText={
        rows.length === 0 && !hasFilters
          ? 'No fund requisitions have been recorded yet. Raise one under Requisition › Fund Requisition and it will appear here.'
          : 'No fund requisitions match this period or these filters. Try “This year” or “All time”, or clear the filters.'
      }
      notes="Paid amounts on approved fund requisitions are picked up in Project P&L as field / site cash when a project is selected. This report does not post accounting vouchers."
      onRowClick={setOpenRow}
      drawer={(
        <ViewDrawer open={!!openRow} title={openRow ? (openRow.reference || 'Fund requisition') : ''} onClose={() => setOpenRow(null)}>
          {openRow && (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
              <div><dt className="text-xs text-stone-500">Date</dt><dd className="font-medium">{openRow.date || '—'}</dd></div>
              <div><dt className="text-xs text-stone-500">Status</dt><dd className="font-medium">{openRow.status}</dd></div>
              <div><dt className="text-xs text-stone-500">Project</dt><dd className="font-medium">{openRow.project}</dd></div>
              <div><dt className="text-xs text-stone-500">Requested by</dt><dd className="font-medium">{openRow.fromName}</dd></div>
              <div><dt className="text-xs text-stone-500">Category</dt><dd className="font-medium">{openRow.category}</dd></div>
              <div><dt className="text-xs text-stone-500">Pay to</dt><dd className="font-medium">{openRow.payTo}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-stone-500">Purpose</dt><dd className="font-medium">{openRow.purpose}</dd></div>
              <div><dt className="text-xs text-stone-500">Requested</dt><dd className="font-medium">{formatBdt(openRow.requested)}</dd></div>
              <div><dt className="text-xs text-stone-500">Approved</dt><dd className="font-medium">{formatBdt(openRow.approved)}</dd></div>
              <div><dt className="text-xs text-stone-500">Paid</dt><dd className="font-medium">{formatBdt(openRow.paid)}</dd></div>
              <div><dt className="text-xs text-stone-500">Due</dt><dd className="font-medium">{formatBdt(openRow.balance)}</dd></div>
            </dl>
          )}
        </ViewDrawer>
      )}
      filters={(
        <>
          <div className="flex w-full flex-wrap items-center gap-1.5 pb-1">
            {PRESETS.map((p) => {
              const on = (p.id === 'year' && isYear) || (p.id === 'all' && isAll) || (p.id === 'month' && isMonth) || (p.id === 'days90' && is90);
              return (
                <button key={p.id} type="button" className={chipCls(on)} onClick={() => { const [f, t] = presetRange(p.id); setFrom(f); setTo(t); }}>
                  {p.label}
                </button>
              );
            })}
          </div>
          <FilterField label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></FilterField>
          <FilterField label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></FilterField>
          <FilterField label="Project">
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </FilterField>
          <FilterField label="Requested by">
            <select value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)}>
              <option value="">Anyone</option>
              {users.map((u) => <option key={eid(u)} value={eid(u)}>{u.name}</option>)}
            </select>
          </FilterField>
          <FilterField label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUS_OPTIONS.map((s) => <option key={s.value || 'all'} value={s.value}>{s.label}</option>)}
            </select>
          </FilterField>
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Number, purpose, payee…" />
          </FilterField>
        </>
      )}
    />
  );
}
