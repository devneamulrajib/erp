import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Hammer, Plus, RefreshCw, RotateCcw, Search, Wallet } from 'lucide-react';
import api from '../api/axios';
import { getMaterialUsage, getMaterialUsages, deleteMaterialUsage } from '../api/materialUsage';
import {
  ApprovalStatus,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  KpiCard,
  PageHeader,
  PageShell,
  Pagination,
  RowActions,
  TableSkeleton,
  Toast,
  ViewDrawer,
  btnOutline,
  btnPrimary,
  cardClass,
  eid,
  employeeLabel,
  inMonth,
  inputClass,
  listOf,
  money,
  monthPrefix,
  named,
  num,
  projectOf,
  qtyFmt,
  shortDate,
  useToast,
  usageApprovals,
  usageItems,
} from '../components/inventory/AdjustmentKit';

const LIST_PATH = '/inventory-module/material_usage';
const FORM_PATH = '/inventory-module/materialusage';

export default function MaterialUsageList() {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [filterTitleOfWork, setFilterTitleOfWork] = useState('');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const [toast, setToast] = useToast();
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [viewRow, setViewRow] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMaterialUsages({ from, to, project: filterProject });
      setRows(listOf(data));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Failed to load material usage');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, filterProject]);

  useEffect(() => { loadRows(); }, [loadRows]);

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(listOf(res.data))).catch(() => setProjects([]));
    api.get('/employee').then((res) => setEmployees(listOf(res.data))).catch(() => setEmployees([]));
  }, []);

  const titleOfWorkOptions = useMemo(() => {
    const set = new Set();
    rows.forEach((r) => { if (r.titleOfWork) set.add(r.titleOfWork); });
    return Array.from(set).sort();
  }, [rows]);


  const hasFilters = Boolean(from || to || filterProject || filterTitleOfWork || search.trim());

  function resetFilters() {
    setFrom('');
    setTo('');
    setFilterProject('');
    setFilterTitleOfWork('');
    setSearch('');
    setPage(1);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterTitleOfWork && r.titleOfWork !== filterTitleOfWork) return false;
      if (!q) return true;
      const items = usageItems(r);
      const hay = [
        r.code, r.purchaseRef, named(projectOf(r)),
        r.employee, employeeLabel(employees, r.employee), r.titleOfWork, r.task,
        ...items.map((it) => it.itemName),
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [rows, filterTitleOfWork, search, employees]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize) || 1);
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const kpis = useMemo(() => {
    const ym = monthPrefix();
    const monthRows = rows.filter((r) => inMonth(r.date, ym));
    const value = monthRows.reduce((s, r) => s + num(r.grandTotal ?? r.subtotal), 0);
    const qty = monthRows.reduce((s, r) => s + usageItems(r).reduce((a, it) => a + num(it.useQty), 0), 0);
    const byProject = new Map();
    monthRows.forEach((r) => {
      const name = named(projectOf(r)) || 'Unassigned';
      byProject.set(name, (byProject.get(name) || 0) + num(r.grandTotal ?? r.subtotal));
    });
    const top = [...byProject.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      count: monthRows.length,
      value,
      qty,
      topName: top?.[0] || '\u2014',
      topValue: top?.[1] || 0,
    };
  }, [rows]);

  const footerTotals = useMemo(() => ({
    subtotal: filtered.reduce((s, r) => s + num(r.subtotal), 0),
    grand: filtered.reduce((s, r) => s + num(r.grandTotal), 0),
    qty: filtered.reduce((s, r) => s + usageItems(r).reduce((a, it) => a + num(it.useQty), 0), 0),
  }), [filtered]);

  async function openView(row) {
    setViewLoading(true);
    setViewRow(row);
    try {
      const full = await getMaterialUsage(eid(row));
      setViewRow(full || row);
    } catch {
      setViewRow(row);
    } finally {
      setViewLoading(false);
    }
  }

  async function handleDuplicate(row) {
    try {
      const full = await getMaterialUsage(eid(row));
      navigate(FORM_PATH, { state: { duplicate: full } });
    } catch (e) {
      setToast({ type: 'err', message: e.response?.data?.message || 'Could not copy this entry.' });
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const id = eid(pendingDelete);
      await deleteMaterialUsage(id);
      setRows((prev) => prev.filter((r) => eid(r) !== id));
      setToast({ type: 'ok', message: `Deleted ${pendingDelete.code || 'material usage'}.` });
      setPendingDelete(null);
      if (eid(viewRow) === id) setViewRow(null);
    } catch (e) {
      setToast({ type: 'err', message: e.response?.data?.message || e.message || 'Failed to delete' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Home', to: '/dashboard' },
          { label: 'Inventory', to: LIST_PATH },
          { label: 'Material Usage' },
        ]}
        title="Material Usage"
        subtitle="Record materials issued to a project, with quantities, rates and running totals."
      >
        <button type="button" onClick={loadRows} className={`${btnOutline} w-10 px-0`} aria-label="Refresh" title="Refresh">
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" onClick={() => navigate(FORM_PATH)} className={btnPrimary}>
          <Plus className="size-4" /> New material usage
        </button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard loading={loading} icon={Hammer} tone="forest" label="This month" value={kpis.count} hint="Usage entries" />
        <KpiCard loading={loading} icon={Wallet} tone="lime" label="This month value" value={money(kpis.value)} hint={`${qtyFmt(kpis.qty)} units used`} />
        <KpiCard loading={loading} icon={Hammer} tone="amber" label="Top project" value={kpis.topName} hint={kpis.topValue ? money(kpis.topValue) + ' this month' : 'No usage this month'} />
        <KpiCard loading={loading} icon={Wallet} tone="slate" label="Showing" value={filtered.length} hint={hasFilters ? 'After filters' : 'All entries'} />
      </div>

      <ErrorBanner message={error} onRetry={loadRows} />

      <div className={`${cardClass} p-4`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="From">
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={inputClass} />
          </Field>
          <Field label="To">
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={inputClass} />
          </Field>
          <Field label="Project">
            <select value={filterProject} onChange={(e) => { setFilterProject(e.target.value); setPage(1); }} className={inputClass}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Title of work">
            <select value={filterTitleOfWork} onChange={(e) => { setFilterTitleOfWork(e.target.value); setPage(1); }} className={inputClass}>
              <option value="">All titles</option>
              {titleOfWorkOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Code, project, item…" className={`${inputClass} pl-9`} />
            </div>
          </Field>
        </div>
        {hasFilters && (
          <button type="button" onClick={resetFilters} className={`${btnOutline} mt-3 h-9 text-xs`}>
            <RotateCcw className="size-3.5" /> Reset filters
          </button>
        )}
      </div>

      <div className={cardClass}>
        {loading ? (
          <TableSkeleton />
        ) : paged.length === 0 ? (
          <EmptyState
            icon={Hammer}
            title={hasFilters ? 'No usage matches these filters' : 'No material usage yet'}
            text={hasFilters ? 'Try a wider date range or clear the filters.' : 'Record materials issued to a project so stock and project cost stay in sync.'}
            actionLabel="New material usage"
            onAction={() => navigate(FORM_PATH)}
            onReset={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    {['Code', 'Date', 'Project', 'Work / Staff', 'Items', 'Value', 'Approval', ''].map((h, i) => (
                      <th key={i} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paged.map((row) => {
                    const items = usageItems(row);
                    const qty = items.reduce((s, it) => s + num(it.useQty), 0);
                    return (
                      <tr key={eid(row)} className="border-t border-stone-100 align-top hover:bg-forest-50/40">
                        <td className="px-3 py-3 font-medium text-slate-900">{row.code || '\u2014'}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-slate-600">{shortDate(row.date)}</td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{named(projectOf(row)) || '\u2014'}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-slate-800">{row.titleOfWork || '\u2014'}</div>
                          <div className="text-xs text-slate-400">{employeeLabel(employees, row.employee) || 'No staff'}</div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {items.length} item{items.length === 1 ? '' : 's'}
                          <div className="text-xs text-slate-400">{qtyFmt(qty)} used</div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-medium tabular-nums text-slate-900">{money(row.grandTotal)}</td>
                        <td className="px-3 py-3"><ApprovalStatus approvals={usageApprovals(row)} empty={'\u2014'} /></td>
                        <td className="px-3 py-3">
                          <RowActions
                            onView={() => openView(row)}
                            onDuplicate={() => handleDuplicate(row)}
                            onEdit={() => navigate(`${FORM_PATH}/${eid(row)}`)}
                            onDelete={() => setPendingDelete(row)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-stone-200 bg-stone-50 text-sm font-semibold">
                    <td colSpan={4} className="px-3 py-2.5">Filtered total</td>
                    <td className="px-3 py-2.5 text-slate-600">{qtyFmt(footerTotals.qty)}</td>
                    <td className="px-3 py-2.5 tabular-nums">{money(footerTotals.grand)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-3 p-3 md:hidden">
              {paged.map((row) => {
                const items = usageItems(row);
                return (
                  <article key={eid(row)} className="rounded-xl border border-stone-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{row.code || 'Usage'}</p>
                        <p className="text-xs text-slate-400">{shortDate(row.date)}</p>
                      </div>
                      <p className="text-sm font-semibold tabular-nums">{money(row.grandTotal)}</p>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{named(projectOf(row)) || 'No project'}{named(siteOf(row)) ? ` · ${named(siteOf(row))}` : ''}</p>
                    <p className="text-xs text-slate-400">{row.titleOfWork || 'No title'} · {items.length} item{items.length === 1 ? '' : 's'}</p>
                    <div className="mt-3"><RowActions onView={() => openView(row)} onDuplicate={() => handleDuplicate(row)} onEdit={() => navigate(`${FORM_PATH}/${eid(row)}`)} onDelete={() => setPendingDelete(row)} /></div>
                  </article>
                );
              })}
            </div>

            <Pagination
              page={safePage}
              pageSize={pageSize}
              total={filtered.length}
              onPage={setPage}
              onPageSize={(n) => { setPageSize(n); setPage(1); }}
            />
          </>
        )}
      </div>

      <ViewDrawer
        open={!!viewRow}
        title={viewRow ? (viewRow.code || 'Material usage') : ''}
        onClose={() => setViewRow(null)}
        footer={viewRow && (
          <div className="flex justify-end gap-2">
            <button type="button" className={btnOutline} onClick={() => handleDuplicate(viewRow)}>Duplicate</button>
            <button type="button" className={btnPrimary} onClick={() => navigate(`${FORM_PATH}/${eid(viewRow)}`)}>Edit</button>
          </div>
        )}
      >
        {viewLoading || !viewRow ? (
          <TableSkeleton rows={5} />
        ) : (
          <UsageDetail row={viewRow} employees={employees} />
        )}
      </ViewDrawer>

      <ConfirmDialog
        open={!!pendingDelete}
        danger
        busy={deleting}
        title="Delete this material usage?"
        text={pendingDelete ? `This will remove ${pendingDelete.code || 'the entry'} and its line items. Stock figures will change after the next refresh.` : ''}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}

function UsageDetail({ row, employees }) {
  const items = usageItems(row);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Detail label="Date" value={shortDate(row.date)} />
        <Detail label="Staff" value={employeeLabel(employees, row.employee) || '\u2014'} />
        <Detail label="Project" value={named(projectOf(row)) || '\u2014'} />
        <Detail label="Title of work" value={row.titleOfWork || '\u2014'} />
        <Detail label="Task" value={row.task || '\u2014'} />
        <Detail label="Credit ledger" value={row.creditLedger || '\u2014'} />
        <Detail label="Debit ledger" value={row.debitLedger || '\u2014'} />
        <Detail label="Purchase / GRN" value={row.purchaseRef || '\u2014'} />
        <Detail label="Added by" value={row.addedBy || '\u2014'} />
      </dl>
      <ApprovalStatus approvals={usageApprovals(row)} />
      <div>
        <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400">Items</p>
        <div className="overflow-hidden rounded-xl border border-stone-200">
          <table className="min-w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">Qty</th>
                <th className="px-3 py-2 font-medium">Rate</th>
                <th className="px-3 py-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-400">No line items</td></tr>
              ) : items.map((it, i) => (
                <tr key={it.id || i} className="border-t border-stone-100">
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-800">{it.itemName || '\u2014'}</div>
                    <div className="text-xs text-slate-400">{[it.itemCode, it.unit, it.details].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{qtyFmt(it.useQty)}</td>
                  <td className="px-3 py-2 tabular-nums">{money(it.rate)}</td>
                  <td className="px-3 py-2 font-medium tabular-nums">{money(it.amount ?? num(it.rate) * num(it.useQty))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-right text-sm font-semibold text-slate-900">Grand total {money(row.grandTotal)}</p>
      </div>
      {row.attachment && (
        <p className="text-sm text-slate-500">Attachment: <span className="font-medium text-slate-700">{row.attachment}</span></p>
      )}
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{value}</dd>
    </div>
  );
}
