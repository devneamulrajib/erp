import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react';
import api from '../api/axios';
import { getStockTransfer, getStockTransfers, deleteStockTransfer } from '../api/stockTransfer';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Field,
  FromToVisual,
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
  monthPrefix,
  named,
  num,
  qtyFmt,
  shortDate,
  transferItems,
  useToast,
} from '../components/inventory/AdjustmentKit';

const LIST_PATH = '/inventory-module/stock_adjustment_list';
const FORM_PATH = '/inventory-module/stock_adjustment';

export default function StockTransferList() {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filterFromProject, setFilterFromProject] = useState('');
  const [filterToProject, setFilterToProject] = useState('');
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
      const data = await getStockTransfers({
        from,
        to,
        fromProject: filterFromProject,
        toProject: filterToProject,
      });
      setRows(listOf(data));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Failed to load stock transfers');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, filterFromProject, filterToProject]);

  useEffect(() => { loadRows(); }, [loadRows]);

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(listOf(res.data))).catch(() => setProjects([]));
    api.get('/employee').then((res) => setEmployees(listOf(res.data))).catch(() => setEmployees([]));
  }, []);


  const hasFilters = Boolean(from || to || filterFromProject || filterToProject || filterFromSite || filterToSite || search.trim());

  function resetFilters() {
    setFrom('');
    setTo('');
    setFilterFromProject('');
    setFilterToProject('');
    setSearch('');
    setPage(1);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterFromSite && eid(r.fromSite) !== String(filterFromSite) && String(r.fromSiteId || '') !== String(filterFromSite)) return false;
      if (filterToSite && eid(r.toSite) !== String(filterToSite) && String(r.toSiteId || '') !== String(filterToSite)) return false;
      if (!q) return true;
      const items = transferItems(r);
      const hay = [
        r.code, named(r.fromProject), named(r.toProject), named(r.fromSite), named(r.toSite),
        r.fromTask, r.toTask, r.toSubTask, r.contact, r.employee,
        employeeLabel(employees, r.employee),
        ...items.map((it) => it.itemName),
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [rows, search, employees]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize) || 1);
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const kpis = useMemo(() => {
    const ym = monthPrefix();
    const monthRows = rows.filter((r) => inMonth(r.date, ym));
    const qty = monthRows.reduce((s, r) => s + transferItems(r).reduce((a, it) => a + num(it.quantity), 0), 0);
    const byProject = new Map();
    monthRows.forEach((r) => {
      const name = named(r.fromProject) || 'Unassigned';
      byProject.set(name, (byProject.get(name) || 0) + 1);
    });
    const top = [...byProject.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      count: monthRows.length,
      qty,
      topName: top?.[0] || '\u2014',
      topCount: top?.[1] || 0,
    };
  }, [rows]);

  const footerQty = useMemo(
    () => filtered.reduce((s, r) => s + transferItems(r).reduce((a, it) => a + num(it.quantity), 0), 0),
    [filtered],
  );

  async function openView(row) {
    setViewLoading(true);
    setViewRow(row);
    try {
      const full = await getStockTransfer(eid(row));
      setViewRow(full || row);
    } catch {
      setViewRow(row);
    } finally {
      setViewLoading(false);
    }
  }

  async function handleDuplicate(row) {
    try {
      const full = await getStockTransfer(eid(row));
      navigate(FORM_PATH, { state: { duplicate: full } });
    } catch (e) {
      setToast({ type: 'err', message: e.response?.data?.message || 'Could not copy this transfer.' });
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const id = eid(pendingDelete);
      await deleteStockTransfer(id);
      setRows((prev) => prev.filter((r) => eid(r) !== id));
      setToast({ type: 'ok', message: `Deleted ${pendingDelete.code || 'stock transfer'}.` });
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
          { label: 'Stock Transfer' },
        ]}
        title="Stock Transfer"
        subtitle="Move materials from one project to another, with quantities checked against available stock."
      >
        <button type="button" onClick={loadRows} className={`${btnOutline} w-10 px-0`} aria-label="Refresh" title="Refresh">
          <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" onClick={() => navigate(FORM_PATH)} className={btnPrimary}>
          <Plus className="size-4" /> New transfer
        </button>
      </PageHeader>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard loading={loading} icon={ArrowRightLeft} tone="forest" label="This month" value={kpis.count} hint="Transfers" />
        <KpiCard loading={loading} icon={ArrowRightLeft} tone="lime" label="Qty moved this month" value={qtyFmt(kpis.qty)} hint="Sum of line quantities" />
        <KpiCard loading={loading} icon={ArrowRightLeft} tone="amber" label="Top from project" value={kpis.topName} hint={kpis.topCount ? `${kpis.topCount} this month` : 'No transfers this month'} />
        <KpiCard loading={loading} icon={ArrowRightLeft} tone="slate" label="Showing" value={filtered.length} hint={hasFilters ? 'After filters' : 'All transfers'} />
      </div>

      <ErrorBanner message={error} onRetry={loadRows} />

      <div className={`${cardClass} p-4`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <Field label="From date">
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={inputClass} />
          </Field>
          <Field label="To date">
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={inputClass} />
          </Field>
          <Field label="From project">
            <select value={filterFromProject} onChange={(e) => { setFilterFromProject(e.target.value); setPage(1); }} className={inputClass}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="To project">
            <select value={filterToProject} onChange={(e) => { setFilterToProject(e.target.value); setPage(1); }} className={inputClass}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Code, project, contact…" className={`${inputClass} pl-9`} />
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
            icon={ArrowRightLeft}
            title={hasFilters ? 'No transfers match these filters' : 'No stock transfers yet'}
            text={hasFilters ? 'Try a wider date range or clear the filters.' : 'Move materials from one project to another in a single transfer.'}
            actionLabel="New transfer"
            onAction={() => navigate(FORM_PATH)}
            onReset={hasFilters ? resetFilters : undefined}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    {['Code', 'Date', 'From', 'To', 'Items', 'Contact', ''].map((h, i) => (
                      <th key={i} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paged.map((row) => {
                    const items = transferItems(row);
                    const qty = items.reduce((s, it) => s + num(it.quantity), 0);
                    return (
                      <tr key={eid(row)} className="border-t border-stone-100 align-top hover:bg-forest-50/40">
                        <td className="px-3 py-3 font-medium text-slate-900">{row.code || '\u2014'}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-slate-600">{shortDate(row.date)}</td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{named(row.fromProject) || '\u2014'}</div>
                          <div className="text-xs text-slate-400">{row.fromTask || ''}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{named(row.toProject) || '\u2014'}</div>
                          <div className="text-xs text-slate-400">{row.toTask || ''}</div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {items.length} item{items.length === 1 ? '' : 's'}
                          <div className="text-xs text-slate-400">{qtyFmt(qty)} moved</div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">{row.contact || '\u2014'}</td>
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
                    <td className="px-3 py-2.5 text-slate-600">{qtyFmt(footerQty)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-3 p-3 md:hidden">
              {paged.map((row) => {
                const items = transferItems(row);
                const qty = items.reduce((s, it) => s + num(it.quantity), 0);
                return (
                  <article key={eid(row)} className="rounded-xl border border-stone-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{row.code || 'Transfer'}</p>
                        <p className="text-xs text-slate-400">{shortDate(row.date)}</p>
                      </div>
                      <p className="text-xs font-medium text-slate-500">{qtyFmt(qty)} moved</p>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">
                      {named(row.fromProject) || 'From ?'}
                      <span className="text-slate-400"> {'\u2192'} </span>
                      {named(row.toProject) || 'To ?'}
                    </p>
                    {row.contact && <p className="text-xs text-slate-400">{row.contact}</p>}
                    <div className="mt-3">
                      <RowActions onView={() => openView(row)} onDuplicate={() => handleDuplicate(row)} onEdit={() => navigate(`${FORM_PATH}/${eid(row)}`)} onDelete={() => setPendingDelete(row)} />
                    </div>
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
        title={viewRow ? (viewRow.code || 'Stock transfer') : ''}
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
          <TransferDetail row={viewRow} employees={employees} />
        )}
      </ViewDrawer>

      <ConfirmDialog
        open={!!pendingDelete}
        danger
        busy={deleting}
        title="Delete this stock transfer?"
        text={pendingDelete ? `This will remove ${pendingDelete.code || 'the transfer'} and its line items.` : ''}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}

function TransferDetail({ row, employees }) {
  const items = transferItems(row);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Date</dt>
          <dd className="mt-0.5 text-slate-800">{shortDate(row.date)}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Staff</dt>
          <dd className="mt-0.5 text-slate-800">{employeeLabel(employees, row.employee) || '\u2014'}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Contact</dt>
          <dd className="mt-0.5 text-slate-800">{row.contact || '\u2014'}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Added by</dt>
          <dd className="mt-0.5 text-slate-800">{row.addedBy || '\u2014'}</dd>
        </div>
      </dl>
      <FromToVisual
        fromTitle="From"
        toTitle="To"
        fromLines={[
          { label: 'Project', value: named(row.fromProject) },
          { label: 'Task', value: row.fromTask },
        ]}
        toLines={[
          { label: 'Project', value: named(row.toProject) },
          { label: 'Task', value: row.toTask },
          { label: 'Sub task', value: row.toSubTask },
        ]}
      />
      <div>
        <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400">Items</p>
        <div className="overflow-hidden rounded-xl border border-stone-200">
          <table className="min-w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 font-medium">Qty</th>
                <th className="px-3 py-2 font-medium">Available at save</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-400">No line items</td></tr>
              ) : items.map((it, i) => (
                <tr key={it.id || i} className="border-t border-stone-100">
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-800">{it.itemName || '\u2014'}</div>
                    <div className="text-xs text-slate-400">{[it.itemCode, it.unit, it.details].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{qtyFmt(it.quantity)}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-500">{qtyFmt(it.availableQty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
