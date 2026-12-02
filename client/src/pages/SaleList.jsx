import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus, RotateCcw, Search, Receipt, Wallet, CircleAlert, Printer,
} from 'lucide-react';
import { getSales, getSale, deleteSale } from '../api/sale';
import { getProjects } from '../api/project';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import logo from '../assets/trikon-logo.png';
import { isAdminUser } from '../config/permissions';
import { currentStaffUser } from '../components/dashboard/dashboardUtils';
import {
  ConfirmDialog, EmptyState, ErrorBanner, KpiCard, PageHeader, PageShell,
  Pagination, RowActions, TableSkeleton, Toast, ViewDrawer,
  btnOutline, btnPrimary, cardClass, inputClass, inMonth, listOf, useToast,
} from '../components/inventory/AdjustmentKit';
import { Chip, DownloadMenu, ProgressBar } from '../components/inventory/FlatLandKit';
import {
  COMPANY, COMPANY_SUB, downloadCsv, downloadPdf, downloadPdfFromElement, downloadXlsx,
  formatDate, periodLabel, reportFileName, reportNo, formatDhaka,
} from '../components/inventory/inventoryReportExport';
import {
  InvoicePaper, INVOICE_PRINT_CSS, SaleStatusBadge,
  customerName, eid, formatBdt, num, projectName, saleApprovals, saleItems, salePayments, saleStatus,
} from '../components/inventory/SaleKit';

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

export default function SaleList() {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [projects, setProjects] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filterProject, setFilterProject] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [viewSale, setViewSale] = useState(null);
  const [printSale, setPrintSale] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const paperRef = useRef(null);
  const canApprove = isAdminUser(currentStaffUser());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (filterProject) params.project = filterProject;
      if (filterCustomer) params.customer = filterCustomer;
      const [sData, pData, cData] = await Promise.all([
        getSales(params),
        getProjects(),
        getChartOfAccounts({ contactType: 'Customer' }),
      ]);
      setSales(asList(sData));
      setProjects(asList(pData));
      setCustomers(asList(cData));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not load sales.');
      setSales([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, filterProject, filterCustomer]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [from, to, filterProject, filterCustomer, filterStatus, search, pageSize]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((row) => {
      if (filterStatus && saleStatus(row) !== filterStatus) return false;
      if (!q) return true;
      return [row.code, row.refWoNo, row.titleOfWork, row.addedBy, customerName(row), projectName(row, projects)]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [sales, filterStatus, search, projects]);

  const kpis = useMemo(() => {
    const month = filtered.filter((r) => inMonth(r.date));
    const total = filtered.reduce((s, r) => s + num(r.grandTotal), 0);
    const paid = filtered.reduce((s, r) => s + num(r.paid), 0);
    const due = filtered.reduce((s, r) => s + num(r.due), 0);
    const monthValue = month.reduce((s, r) => s + num(r.grandTotal), 0);
    const pending = filtered.filter((r) => saleStatus(r) === 'Pending').length;
    return { monthCount: month.length, monthValue, total, paid, due, pending, count: filtered.length };
  }, [filtered]);

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const hasFilters = Boolean(from || to || filterProject || filterCustomer || filterStatus || search.trim());

  async function openFull(row, into) {
    try {
      const full = await getSale(eid(row));
      into(full || row);
    } catch {
      into(row);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteSale(eid(pendingDelete));
      setToast({ type: 'ok', message: 'Sale removed.' });
      setPendingDelete(null);
      if (viewSale && eid(viewSale) === eid(pendingDelete)) setViewSale(null);
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || err.message || 'Could not delete this sale.' });
    } finally {
      setDeleting(false);
    }
  }

  function goEdit(row) {
    navigate(`/billing/item-sale-create/${eid(row)}`);
  }
  function goDuplicate(row) {
    navigate('/billing/item-sale-create', { state: { duplicate: eid(row) } });
  }
  function goApprove() {
    navigate('/accounts-module/approval-center?type=Sale');
  }

  const exportSpec = useMemo(() => ({
    title: 'Item Sale List',
    period: periodLabel(from, to),
    generatedAt: formatDhaka(),
    reportNo: reportNo('SAL'),
    filters: [
      filterProject ? projects.find((p) => String(eid(p)) === String(filterProject))?.name : null,
      filterCustomer ? customers.find((c) => String(eid(c)) === String(filterCustomer))?.name : null,
      filterStatus || null,
    ].filter(Boolean).join(' · ') || 'None',
    columns: [
      { key: 'code', header: 'Code' },
      { key: 'date', header: 'Date', type: 'date' },
      { key: 'projectName', header: 'Project' },
      { key: 'customerName', header: 'Customer' },
      { key: 'titleOfWork', header: 'Title of work' },
      { key: 'status', header: 'Status' },
      { key: 'grandTotal', header: 'Grand total', type: 'money' },
      { key: 'paid', header: 'Received', type: 'money' },
      { key: 'due', header: 'Due', type: 'money' },
    ],
    sections: [{
      title: '',
      rows: filtered.map((r) => ({
        ...r,
        projectName: projectName(r, projects),
        customerName: customerName(r),
        status: saleStatus(r),
      })),
    }],
    grandTotal: {
      label: 'Grand total',
      grandTotal: kpis.total,
      paid: kpis.paid,
      due: kpis.due,
    },
  }), [filtered, from, to, filterProject, filterCustomer, filterStatus, projects, customers, kpis]);

  async function onDownload(kind) {
    if (kind === 'print') {
      window.print();
      return;
    }
    setBusy(true);
    try {
      if (kind === 'csv') downloadCsv(exportSpec);
      else if (kind === 'xlsx') await downloadXlsx(exportSpec);
      else if (kind === 'pdf') await downloadPdf(exportSpec);
    } catch (e) {
      setToast({ type: 'err', message: e.message || 'Could not download.' });
    } finally {
      setBusy(false);
    }
  }

  async function printInvoice(row) {
    const full = viewSale && eid(viewSale) === eid(row) ? viewSale : await getSale(eid(row)).catch(() => row);
    setPrintSale(full);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }

  async function pdfInvoice(row) {
    const full = await getSale(eid(row)).catch(() => row);
    setPrintSale(full);
    setBusy(true);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await downloadPdfFromElement(paperRef.current, reportFileName(`Invoice-${full.code || 'sale'}`, 'pdf'));
    } catch (e) {
      setToast({ type: 'err', message: e.message || 'Could not build the invoice PDF.' });
    } finally {
      setBusy(false);
    }
  }


  return (
    <div className="sale-inv">
      <style>{INVOICE_PRINT_CSS}</style>
      <div className="sale-print-hide">
        <PageShell>
          <PageHeader
            crumbs={[
              { label: 'Home', to: '/dashboard' },
              { label: 'Billing', to: '/billing/item_sale_list' },
              { label: 'Sale list' },
            ]}
            title="Item sales"
            subtitle="Record a sale, see what has been received, and follow anything still waiting for approval."
          >
            <DownloadMenu onAction={onDownload} busy={busy} />
            <button type="button" onClick={() => navigate('/billing/item-sale-create')} className={btnPrimary}>
              <Plus className="size-4" /> New sale
            </button>
          </PageHeader>

          {error ? <ErrorBanner message={error} onRetry={load} /> : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="This month" value={kpis.monthCount} hint={formatBdt(kpis.monthValue)} icon={Receipt} loading={loading} />
            <KpiCard label="Sales value" value={formatBdt(kpis.total)} hint={`${kpis.count} sale${kpis.count === 1 ? '' : 's'}`} icon={Wallet} loading={loading} />
            <KpiCard label="Received / due" value={formatBdt(kpis.paid)} hint={`${formatBdt(kpis.due)} still due`} tone="lime" loading={loading} />
            <KpiCard label="Pending approval" value={kpis.pending} icon={CircleAlert} tone="amber" loading={loading} />
          </div>

          <div className={`${cardClass} p-4`}>
            <div className="flex flex-wrap items-center gap-2">
              <Chip active={!filterStatus} onClick={() => setFilterStatus('')}>All statuses</Chip>
              {['Pending', 'Approved'].map((s) => (
                <Chip key={s} active={filterStatus === s} onClick={() => setFilterStatus(s)}>{s}</Chip>
              ))}
              {projects.length > 0 && (
                <>
                  <span className="mx-1 h-4 w-px bg-stone-200" />
                  <Chip active={!filterProject} onClick={() => setFilterProject('')}>All projects</Chip>
                  {projects.map((p) => (
                    <Chip key={eid(p)} active={String(filterProject) === String(eid(p))} onClick={() => setFilterProject(eid(p))}>{p.name}</Chip>
                  ))}
                </>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-500">From
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1`} />
              </label>
              <label className="text-xs text-slate-500">To
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} />
              </label>
              {customers.length > 0 && (
                <label className="text-xs text-slate-500">Customer
                  <select value={filterCustomer} onChange={(e) => setFilterCustomer(e.target.value)} className={`${inputClass} mt-1 min-w-[180px]`}>
                    <option value="">All customers</option>
                    {customers.map((c) => <option key={eid(c)} value={eid(c)}>{c.name}</option>)}
                  </select>
                </label>
              )}
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-8 size-4 text-slate-400" />
                <label className="block text-xs text-slate-500">Search
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Code, customer, project or title…" className={`${inputClass} mt-1 pl-9`} />
                </label>
              </div>
              {hasFilters && (
                <button type="button" onClick={() => { setFrom(''); setTo(''); setFilterProject(''); setFilterCustomer(''); setFilterStatus(''); setSearch(''); }} className={btnOutline}>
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
                text={hasFilters ? 'Try a different date, project or customer, or clear the filters.' : 'Create the first sale: pick a customer, add items, and record what was received.'}
                actionLabel={hasFilters ? undefined : 'New sale'}
                onAction={hasFilters ? undefined : () => navigate('/billing/item-sale-create')}
                resetLabel="Clear filters"
                onReset={hasFilters ? () => { setFrom(''); setTo(''); setFilterProject(''); setFilterCustomer(''); setFilterStatus(''); setSearch(''); } : undefined}
              />
            </div>
          ) : (
            <div className={`${cardClass} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-[#0f3d33] text-[#d9f99d]">
                    <tr>
                      {['Sale', 'Date', 'Customer', 'Project / work', 'Value', 'Collection', 'Status', ''].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={eid(row)} className="border-t border-stone-100 hover:bg-[#f6f5f0]">
                        <td className="px-4 py-3 font-medium text-slate-900">{row.code || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(row.date)}</td>
                        <td className="px-4 py-3 text-slate-800">{customerName(row)}</td>
                        <td className="px-4 py-3 text-slate-600">
                          <div>{projectName(row, projects)}</div>
                          {row.titleOfWork ? <div className="text-xs text-slate-400">{row.titleOfWork}</div> : null}
                        </td>
                        <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{formatBdt(row.grandTotal)}</td>
                        <td className="min-w-[180px] px-4 py-3"><ProgressBar paid={row.paid} due={row.due} total={row.grandTotal} /></td>
                        <td className="px-4 py-3"><SaleStatusBadge status={saleStatus(row)} /></td>
                        <td className="px-4 py-3">
                          <RowActions
                            onView={() => openFull(row, setViewSale)}
                            onEdit={() => goEdit(row)}
                            onDuplicate={() => goDuplicate(row)}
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
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} onClick={() => goEdit(viewSale)}>Edit sale</button>
                <button type="button" className={btnOutline} onClick={() => printInvoice(viewSale)}>
                  <Printer className="size-4" /> Print invoice
                </button>
                <button type="button" className={btnOutline} onClick={() => pdfInvoice(viewSale)}>Download invoice</button>
                {saleStatus(viewSale) === 'Pending' && canApprove ? (
                  <button type="button" className={btnOutline} onClick={goApprove}>Approve in Approval Center</button>
                ) : null}
                <button type="button" className={btnOutline} onClick={() => goDuplicate(viewSale)}>Duplicate</button>
                <button type="button" className={btnOutline} onClick={() => setPendingDelete(viewSale)}>Delete</button>
              </div>
            ) : null}
          >
            {viewSale && (
              <div className="space-y-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <SaleStatusBadge status={saleStatus(viewSale)} />
                  <span className="text-xs text-slate-400">{viewSale.addedBy ? `Added by ${viewSale.addedBy}` : ''}</span>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt><dd className="font-medium">{customerName(viewSale)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Project</dt><dd className="font-medium">{projectName(viewSale, projects)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Date</dt><dd>{formatDate(viewSale.date)}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Ref</dt><dd>{viewSale.refWoNo || '—'}</dd></div>
                  <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-slate-400">Title of work</dt><dd>{viewSale.titleOfWork || '—'}</dd></div>
                </dl>
                <ProgressBar paid={viewSale.paid} due={viewSale.due} total={viewSale.grandTotal} />
                {saleItems(viewSale).length > 0 ? (
                  <ul className="space-y-1">
                    {saleItems(viewSale).map((it, i) => (
                      <li key={eid(it) || i} className="flex justify-between gap-2 text-slate-600">
                        <span>{it.itemName || 'Item'} × {it.quantity}</span>
                        <span className="tabular-nums">{formatBdt(it.amount ?? num(it.rate) * num(it.quantity))}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-xs text-slate-400">Item lines load when you open the sale.</p>}
                {salePayments(viewSale).length > 0 ? (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Payments</h3>
                    <ul className="mt-1 space-y-1">
                      {salePayments(viewSale).map((p, i) => (
                        <li key={p.transactionId || i} className="flex justify-between text-slate-600">
                          <span>{p.date || '—'} · {p.method || 'Cash'}</span>
                          <span className="tabular-nums">{formatBdt(p.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {saleApprovals(viewSale).length > 0 ? (
                  <p className="text-xs text-slate-500">
                    Approval: {saleApprovals(viewSale).map((a) => `${a.name || 'Approver'} (${a.approved ? 'approved' : 'pending'})`).join(', ')}.
                    {saleStatus(viewSale) === 'Pending' ? ' Approvals are completed in the Approval Center, not on this list.' : ''}
                  </p>
                ) : null}
              </div>
            )}
          </ViewDrawer>

          <ConfirmDialog
            open={!!pendingDelete}
            title="Remove this sale?"
            text={pendingDelete ? `Sale ${pendingDelete.code || ''} will be permanently removed.` : ''}
            confirmLabel="Delete"
            danger
            busy={deleting}
            onConfirm={confirmDelete}
            onCancel={() => setPendingDelete(null)}
          />
          <Toast toast={toast} onClose={() => setToast(null)} />
        </PageShell>
      </div>

      <div className="sale-paper-host" aria-hidden="true">
        <InvoicePaper
          sale={printSale}
          projects={projects}
          logo={logo}
          company={COMPANY}
          companySub={COMPANY_SUB}
          paperRef={paperRef}
        />
      </div>
    </div>
  );
}
