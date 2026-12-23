import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RotateCcw, Search, Receipt, Wallet } from 'lucide-react';
import { getFlatSales, deleteFlatSale } from '../api/flatSale';
import { getProjects } from '../api/project';
import {
  ConfirmDialog, EmptyState, ErrorBanner, KpiCard, PageHeader, PageShell,
  Pagination, RowActions, TableSkeleton, Toast, ViewDrawer,
  btnOutline, btnPrimary, cardClass, inputClass, listOf, useToast,
} from '../components/inventory/AdjustmentKit';
import {
  Chip, FlatLandTabs, ProgressBar, StatusBadge,
  customerName, eid, formatBdt, num, projectName, unitNo,
} from '../components/inventory/FlatLandKit';

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

export default function FlatSaleList() {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const [filterProject, setFilterProject] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [viewSale, setViewSale] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sData, pData] = await Promise.all([getFlatSales(), getProjects()]);
      setSales(asList(sData));
      setProjects(asList(pData));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not load sales.');
      setSales([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [filterProject, filterStatus, search, pageSize]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((row) => {
      if (filterProject && String(row.projectId || eid(row.Project || row.project)) !== String(filterProject)) return false;
      if (filterStatus && row.status !== filterStatus) return false;
      if (!q) return true;
      return [row.code, row.bookingNo, row.salesBy, customerName(row), projectName(row, projects), unitNo(row)]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [sales, filterProject, filterStatus, search, projects]);

  const kpis = useMemo(() => {
    const total = filtered.reduce((s, r) => s + num(r.grandTotal), 0);
    const paid = filtered.reduce((s, r) => s + num(r.paid), 0);
    const due = filtered.reduce((s, r) => s + num(r.due), 0);
    return { count: filtered.length, total, paid, due };
  }, [filtered]);

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasFilters = Boolean(filterProject || filterStatus || search.trim());

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteFlatSale(eid(pendingDelete));
      setToast({ type: 'ok', message: 'Sale removed. The unit is available again.' });
      setPendingDelete(null);
      if (viewSale && eid(viewSale) === eid(pendingDelete)) setViewSale(null);
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || err.message || 'Could not delete this sale.' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Home', to: '/dashboard' },
          { label: 'Project', to: '/project-module/projects' },
          { label: 'Flat/Land sale' },
        ]}
        title="Flat and land sales"
        subtitle="Book a unit, record the down payment, and follow how much is still due."
      >
        <FlatLandTabs />
        <button type="button" onClick={() => navigate('/inventory-module/flat-sale/add')} className={btnPrimary}>
          <Plus className="size-4" /> New sale
        </button>
      </PageHeader>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Sales" value={kpis.count} icon={Receipt} loading={loading} />
        <KpiCard label="Total value" value={formatBdt(kpis.total)} icon={Wallet} loading={loading} />
        <KpiCard label="Collected" value={formatBdt(kpis.paid)} tone="lime" loading={loading} />
        <KpiCard label="Still due" value={formatBdt(kpis.due)} tone="amber" loading={loading} />
      </div>

      <div className={`${cardClass} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={!filterStatus} onClick={() => setFilterStatus('')}>All statuses</Chip>
          {['Booked', 'Sold'].map((s) => (
            <Chip key={s} active={filterStatus === s} onClick={() => setFilterStatus(s)}>{s}</Chip>
          ))}
          {projects.length > 0 && (
            <>
              <span className="mx-1 h-4 w-px bg-stone-200" />
              <Chip active={!filterProject} onClick={() => setFilterProject('')}>All projects</Chip>
              {projects.map((p) => (
                <Chip key={eid(p)} active={String(filterProject) === String(eid(p))} onClick={() => setFilterProject(eid(p))}>
                  {p.name}
                </Chip>
              ))}
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by sale, unit, customer or project…" className={`${inputClass} pl-9`} />
          </div>
          {hasFilters && (
            <button type="button" onClick={() => { setFilterProject(''); setFilterStatus(''); setSearch(''); }} className={btnOutline}>
              <RotateCcw className="size-4" /> Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className={cardClass}><TableSkeleton rows={6} /></div>
      ) : filtered.length === 0 ? (
        <div className={cardClass}>
          <EmptyState
            icon={Receipt}
            title={hasFilters ? 'No sales match these filters' : 'No sales yet'}
            text={hasFilters ? 'Try a different project or status, or clear the filters.' : 'Book an available unit, choose a customer, and set up the installment plan.'}
            actionLabel={hasFilters ? undefined : 'New sale'}
            onAction={hasFilters ? undefined : () => navigate('/inventory-module/flat-sale/add')}
            resetLabel="Clear filters"
            onReset={hasFilters ? () => { setFilterProject(''); setFilterStatus(''); setSearch(''); } : undefined}
          />
        </div>
      ) : (
        <div className={`${cardClass} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-[#0d5965] text-[#fddb91]">
                <tr>
                  {['Sale', 'Date', 'Unit', 'Project', 'Customer', 'Value', 'Collection', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={eid(row)} className="border-t border-stone-100 hover:bg-[#f6f7f9]">
                    <td className="px-4 py-3 font-medium text-slate-900">{row.code || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{row.date || '—'}</td>
                    <td className="px-4 py-3 text-slate-800">{unitNo(row)}</td>
                    <td className="px-4 py-3 text-slate-600">{projectName(row, projects)}</td>
                    <td className="px-4 py-3 text-slate-600">{customerName(row)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{formatBdt(row.grandTotal)}</td>
                    <td className="min-w-[180px] px-4 py-3"><ProgressBar paid={row.paid} due={row.due} total={row.grandTotal} /></td>
                    <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                    <td className="px-4 py-3">
                      <RowActions
                        onView={() => setViewSale(row)}
                        onEdit={() => navigate(`/inventory-module/flat-sale/add/${eid(row)}`)}
                        onDelete={() => setPendingDelete(row)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={setPageSize} />
      )}

      <ViewDrawer
        open={!!viewSale}
        title={viewSale ? `Sale ${viewSale.code || ''}` : 'Sale'}
        onClose={() => setViewSale(null)}
        footer={viewSale ? (
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} onClick={() => navigate(`/inventory-module/flat-sale/add/${eid(viewSale)}`)}>Edit sale</button>
            <button type="button" className={btnOutline} onClick={() => setPendingDelete(viewSale)}>Delete</button>
          </div>
        ) : null}
      >
        {viewSale && (
          <div className="space-y-4 text-sm">
            <StatusBadge status={viewSale.status} />
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Unit</dt><dd className="font-medium">{unitNo(viewSale)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Project</dt><dd className="font-medium">{projectName(viewSale, projects)}</dd></div>
              <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt><dd className="font-medium">{customerName(viewSale)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Date</dt><dd>{viewSale.date || '—'}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Booking no.</dt><dd>{viewSale.bookingNo || '—'}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Grand total</dt><dd className="font-semibold text-[#0d5965]">{formatBdt(viewSale.grandTotal)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Booking money</dt><dd>{formatBdt(viewSale.bookingMoney)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment method</dt><dd>{viewSale.paymentMethod || 'Cash'}{viewSale.accountName ? ` · ${viewSale.accountName}` : ''}</dd></div>
            </dl>
            <ProgressBar paid={viewSale.paid} due={viewSale.due} total={viewSale.grandTotal} />
            <p className="text-xs text-slate-400">Open this sale to see or edit the installment plan. Collect payments from the Installments tab.</p>
          </div>
        )}
      </ViewDrawer>

      <ConfirmDialog
        open={!!pendingDelete}
        title="Remove this sale?"
        text={pendingDelete ? `Sale ${pendingDelete.code || ''} will be removed and the unit will be marked available.` : ''}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
