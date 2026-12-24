import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Banknote, Printer, RotateCcw, Search, Wallet } from 'lucide-react';
import logo from '../assets/trikon-logo.png';
import { downloadInstallmentReceipt, getInstallmentReport } from '../api/flatSale';
import { getProjects } from '../api/project';
import OverduePaymentModal from '../components/OverduePaymentModal';
import {
  Accordion, EmptyState, ErrorBanner, KpiCard, PageHeader, PageShell,
  btnOutline, btnPrimary, cardClass, inputClass, listOf, num, todayISO, useToast, Toast,
} from '../components/inventory/AdjustmentKit';
import {
  Chip, DownloadMenu, FlatLandTabs, eid, formatBdt, projectName, unitNo,
} from '../components/inventory/FlatLandKit';
import {
  COMPANY, COMPANY_SUB, downloadCsv, downloadPdfFromElement, downloadXlsx,
  formatDate, formatDhaka, periodLabel, reportFileName, reportNo,
} from '../components/inventory/inventoryReportExport';

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function isOverdue(row, today) {
  if (num(row.installmentDue) <= 0) return false;
  const d = row.installmentDate ? String(row.installmentDate).slice(0, 10) : '';
  return d && d < today;
}

function isUpcoming(row, today) {
  if (num(row.installmentDue) <= 0 || isOverdue(row, today)) return false;
  const d = row.installmentDate ? String(row.installmentDate).slice(0, 10) : '';
  return Boolean(d) && d <= addDays(today, 30);
}

function instStatus(row, today) {
  if (num(row.installmentDue) <= 0) return 'Paid';
  if (isOverdue(row, today)) return 'Overdue';
  return 'Due';
}

const PRINT_CSS = `
  .inv-rpt { --forest: #0d5965; --cream: #f6f7f9; --lime: #fddb91; }
  .inv-paper {
    width: 210mm; max-width: 100%; margin: 0 auto; background: #fff;
    color: #151a22; box-shadow: 0 18px 50px rgba(15,61,51,.10);
    border: 1px solid #e2e5ea; padding: 14mm 14mm 16mm;
  }
  .inv-paper table { width: 100%; border-collapse: collapse; }
  .inv-paper thead th {
    background: #0d5965; color: #fddb91; font-size: 9px; font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase; padding: 6px 6px;
    border: 1px solid #0d5965;
  }
  .inv-paper td { border: 1px solid #e2e5ea; padding: 5px 6px; font-size: 11px; vertical-align: middle; }
  .inv-paper .grp td { background: #0d5965; color: #fddb91; font-weight: 700; letter-spacing: .05em; font-size: 10px; text-transform: uppercase; border-color: #0d5965; }
  .inv-paper .sub td { background: #f6f7f9; color: #0d5965; font-weight: 700; border-top: 1px solid #0d5965; }
  .inv-paper .grand td { background: #0d5965; color: #fddb91; font-weight: 700; border-color: #0d5965; }
  .inv-paper .alert td { background: #fff1f2; color: #9f1239; }
  .inv-paper .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .inv-paper-host {
    position: fixed; left: -10000px; top: 0; width: 210mm; min-height: 1px;
    overflow: visible; pointer-events: none; z-index: -1;
  }
  .inv-paper-host .inv-paper { width: 210mm !important; max-width: 210mm !important; margin: 0 !important; }
  .inv-paper.inv-capture { box-shadow: none !important; border: none !important; width: 210mm !important; max-width: none !important; margin: 0 !important; }
  @media print {
    @page { size: A4 portrait; margin: 10mm 10mm 12mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .inv-print-hide { display: none !important; }
    .inv-paper-host { position: static !important; left: auto !important; top: auto !important; width: auto !important; z-index: auto !important; pointer-events: auto !important; }
    .inv-paper { width: 100% !important; max-width: none !important; margin: 0 !important; border: none !important; box-shadow: none !important; padding: 0 !important; }
    .inv-paper thead { display: table-header-group; }
    .inv-paper tr { break-inside: avoid; page-break-inside: avoid; }
  }
`;

export default function InstallmentReport() {
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();
  const [busy, setBusy] = useState(false);

  const [filterProject, setFilterProject] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [params] = useSearchParams();
  const initialStatus = params.get('status');
  const [filterStatus, setFilterStatus] = useState(
    ['Overdue', 'Upcoming', 'Due', 'Paid'].includes(initialStatus) ? initialStatus : '',
  );
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState(() => params.get('unit') || params.get('q') || '');

  const [pay, setPay] = useState(null);
  const paperRef = useRef(null);
  const today = todayISO();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (filterProject) params.project = filterProject;
      const [data, pData] = await Promise.all([getInstallmentReport(params), getProjects()]);
      setRows(asList(data));
      setProjects(asList(pData));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not load the installment report.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, filterProject]);

  useEffect(() => { load(); }, [load]);

  const customers = useMemo(() => {
    const names = [...new Set(rows.map((r) => r.customerName).filter((n) => n && n !== '-'))];
    return names.sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterCustomer && r.customerName !== filterCustomer) return false;
      if (filterStatus === 'Upcoming') {
        if (!isUpcoming(r, today)) return false;
      } else if (filterStatus && instStatus(r, today) !== filterStatus) return false;
      if (!q) return true;
      return [r.customerName, projectName(r, projects), unitNo(r), r.salesBy]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, filterCustomer, filterStatus, search, today, projects]);

  const kpis = useMemo(() => {
    const receivable = filtered.reduce((s, r) => s + num(r.installmentAmount), 0);
    const collected = filtered.reduce((s, r) => s + num(r.recovered), 0);
    const due = filtered.reduce((s, r) => s + num(r.installmentDue), 0);
    const overdue = filtered.reduce((s, r) => s + (isOverdue(r, today) ? num(r.installmentDue) : 0), 0);
    const overdueCount = filtered.filter((r) => isOverdue(r, today)).length;
    return { receivable, collected, due, overdue, overdueCount };
  }, [filtered, today]);

  const groups = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const key = r.customerName || 'Unknown customer';
      if (!map.has(key)) map.set(key, { customer: key, rows: [] });
      map.get(key).rows.push(r);
    });
    return [...map.values()].map((g) => {
      const due = g.rows.reduce((s, r) => s + num(r.installmentDue), 0);
      const overdue = g.rows.reduce((s, r) => s + (isOverdue(r, today) ? num(r.installmentDue) : 0), 0);
      const amount = g.rows.reduce((s, r) => s + num(r.installmentAmount), 0);
      const recovered = g.rows.reduce((s, r) => s + num(r.recovered), 0);
      return { ...g, due, overdue, amount, recovered };
    }).sort((a, b) => b.overdue - a.overdue || a.customer.localeCompare(b.customer));
  }, [filtered, today]);

  const hasFilters = Boolean(filterProject || filterCustomer || filterStatus || from || to || search.trim());
  const period = periodLabel(from, to);
  const generatedAt = formatDhaka();
  const number = reportNo('FLI');
  const filterSummary = [
    filterProject ? projects.find((p) => String(eid(p)) === String(filterProject))?.name : null,
    filterCustomer || null,
    filterStatus || null,
  ].filter(Boolean).join(' · ') || 'None';

  const exportSpec = useMemo(() => ({
    title: 'Installment Report',
    period,
    generatedAt,
    reportNo: number,
    filters: filterSummary,
    filterSummary,
    columns: [
      { key: 'customerName', header: 'Customer' },
      { key: 'projectName', header: 'Project' },
      { key: 'unit', header: 'Unit' },
      { key: 'installmentDate', header: 'Date', type: 'date' },
      { key: 'status', header: 'Status' },
      { key: 'installmentAmount', header: 'Amount', type: 'money' },
      { key: 'recovered', header: 'Collected', type: 'money' },
      { key: 'installmentDue', header: 'Due', type: 'money' },
    ],
    sections: groups.map((g) => ({
      title: g.customer,
      rows: g.rows.map((r) => ({
        ...r,
        projectName: projectName(r, projects),
        unit: unitNo(r),
        status: instStatus(r, today),
      })),
      subtotal: { installmentAmount: g.amount, recovered: g.recovered, installmentDue: g.due },
    })),
    grandTotal: {
      label: 'Grand total',
      installmentAmount: kpis.receivable,
      recovered: kpis.collected,
      installmentDue: kpis.due,
    },
  }), [groups, period, generatedAt, number, filterSummary, projects, today, kpis]);

  async function onAction(kind) {
    if (kind === 'print') { window.print(); return; }
    setBusy(true);
    try {
      if (kind === 'csv') downloadCsv(exportSpec);
      else if (kind === 'xlsx') await downloadXlsx(exportSpec);
      else if (kind === 'pdf') await downloadPdfFromElement(paperRef.current, reportFileName('Installment Report', 'pdf'));
    } catch (e) {
      setToast({ type: 'err', message: e.message || 'Could not download the report.' });
    } finally {
      setBusy(false);
    }
  }

  // The modal stays open on its "Payment recorded" step so the money receipt
  // can be printed; it closes itself with Done.
  function handlePaid() {
    setToast({ type: 'ok', message: 'Payment recorded.' });
    load();
  }

  return (
    <div className="inv-rpt">
      <style>{PRINT_CSS}</style>
      <div className="inv-print-hide">
        <PageShell>
          <PageHeader
            crumbs={[
              { label: 'Home', to: '/dashboard' },
              { label: 'Project', to: '/project-module/projects' },
              { label: 'Installment report' },
            ]}
            title="Installment report"
            subtitle="See what is still due, highlight overdue payments, and collect when a customer pays."
          >
            <FlatLandTabs />
            <DownloadMenu onAction={onAction} busy={busy} />
          </PageHeader>

          {error ? <ErrorBanner message={error} onRetry={load} /> : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Receivable" value={formatBdt(kpis.receivable)} icon={Wallet} loading={loading} />
            <KpiCard label="Collected" value={formatBdt(kpis.collected)} icon={Banknote} tone="lime" loading={loading} />
            <KpiCard label="Due" value={formatBdt(kpis.due)} tone="amber" loading={loading} />
            <KpiCard
              label="Overdue"
              value={formatBdt(kpis.overdue)}
              hint={kpis.overdueCount ? `${kpis.overdueCount} installment${kpis.overdueCount === 1 ? '' : 's'}` : 'None overdue'}
              icon={AlertTriangle}
              tone="slate"
              loading={loading}
            />
          </div>

          <div className={`${cardClass} p-4`}>
            <div className="flex flex-wrap items-center gap-2">
              <Chip active={!filterStatus} onClick={() => setFilterStatus('')}>All</Chip>
              {['Upcoming', 'Due', 'Overdue', 'Paid'].map((s) => (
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
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs text-slate-500">
                From
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1`} />
              </label>
              <label className="text-xs text-slate-500">
                To
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} />
              </label>
              {customers.length > 0 && (
                <label className="text-xs text-slate-500">
                  Customer
                  <select value={filterCustomer} onChange={(e) => setFilterCustomer(e.target.value)} className={`${inputClass} mt-1 min-w-[180px]`}>
                    <option value="">All customers</option>
                    {customers.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
              )}
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-8 size-4 text-slate-400" />
                <label className="block text-xs text-slate-500">
                  Search
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Customer, unit or project…" className={`${inputClass} mt-1 pl-9`} />
                </label>
              </div>
              {hasFilters && (
                <button type="button" onClick={() => { setFilterProject(''); setFilterCustomer(''); setFilterStatus(''); setFrom(''); setTo(''); setSearch(''); }} className={btnOutline}>
                  <RotateCcw className="size-4" /> Reset
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className={`${cardClass} px-6 py-16 text-center text-sm text-slate-500`}>Loading installments…</div>
          ) : filtered.length === 0 ? (
            <div className={cardClass}>
              <EmptyState
                icon={Wallet}
                title={hasFilters ? 'No installments match these filters' : 'No installment schedule yet'}
                text={hasFilters ? 'Try a different project, customer or date range.' : 'When you book a unit and generate a plan, the schedule will show up here.'}
                resetLabel="Clear filters"
                onReset={hasFilters ? () => { setFilterProject(''); setFilterCustomer(''); setFilterStatus(''); setFrom(''); setTo(''); setSearch(''); } : undefined}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((g) => (
                <div key={g.customer} className={`${cardClass} overflow-hidden ${g.overdue > 0 ? 'ring-1 ring-rose-200' : ''}`}>
                  <Accordion
                    title={g.customer}
                    hint={`${g.rows.length} installment${g.rows.length === 1 ? '' : 's'} · due ${formatBdt(g.due)}${g.overdue > 0 ? ` · overdue ${formatBdt(g.overdue)}` : ''}`}
                    defaultOpen={g.overdue > 0 || groups.length <= 4}
                    forceOpen={filterStatus === 'Overdue' ? true : undefined}
                  >
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead className="text-slate-500">
                          <tr>
                            {['Date', 'Unit', 'Project', 'Amount', 'Collected', 'Due', 'Status', 'Last collection', ''].map((h) => (
                              <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {g.rows.map((r) => {
                            const status = instStatus(r, today);
                            const overdue = status === 'Overdue';
                            return (
                              <tr key={`${r.saleId}-${r.installmentId}`} className={`border-t border-stone-100 ${overdue ? 'bg-rose-50' : ''}`}>
                                <td className="px-3 py-2">{formatDate(r.installmentDate)}</td>
                                <td className="px-3 py-2">{unitNo(r)}</td>
                                <td className="px-3 py-2 text-slate-600">{projectName(r, projects)}</td>
                                <td className="px-3 py-2 tabular-nums">{formatBdt(r.installmentAmount)}</td>
                                <td className="px-3 py-2 tabular-nums">{formatBdt(r.recovered)}</td>
                                <td className={`px-3 py-2 tabular-nums font-medium ${overdue ? 'text-rose-700' : ''}`}>{formatBdt(r.installmentDue)}</td>
                                <td className="px-3 py-2">
                                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    status === 'Paid' ? 'bg-emerald-50 text-emerald-800'
                                      : overdue ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-50 text-amber-800'
                                  }`}>{status}</span>
                                </td>
                                <td className="px-3 py-2 text-xs text-slate-600">
                                  {r.lastPaymentMethod
                                    ? `${r.lastPaymentMethod}${r.lastAccountName ? ` · ${r.lastAccountName}` : ''}`
                                    : '—'}
                                </td>
                                <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                                  {num(r.recovered) > 0 ? (
                                    <button
                                      type="button"
                                      className={btnOutline}
                                      title="Download the money receipt for the latest payment on this installment"
                                      onClick={() => downloadInstallmentReceipt(r.saleId, r.installmentId)
                                        .catch(() => setToast({ type: 'err', message: 'Could not create the money receipt.' }))}
                                    >
                                      <Printer size={14} className="mr-1 inline" />Receipt
                                    </button>
                                  ) : null}
                                  {num(r.installmentDue) > 0 ? (
                                    <button
                                      type="button"
                                      className={overdue ? btnPrimary : btnOutline}
                                      onClick={() => setPay({
                                        saleId: r.saleId,
                                        installmentId: r.installmentId,
                                        amount: r.installmentDue,
                                      })}
                                    >
                                      Collect payment
                                    </button>
                                  ) : null}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Accordion>
                </div>
              ))}
            </div>
          )}
        </PageShell>
      </div>

      <div className="inv-paper-host" aria-hidden="true">
        <article ref={paperRef} className="inv-paper" aria-label="Installment Report">
          <header className="flex items-start justify-between gap-6 border-b-2 border-[#0d5965] pb-4">
            <div className="flex items-center gap-3">
              <img src={logo} alt="Trikon Holdings" className="h-12 w-auto object-contain" />
              <div>
                <div className="text-lg font-bold tracking-tight text-[#0d5965]">{COMPANY}</div>
                <div className="text-[11px] text-stone-500">{COMPANY_SUB}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">Official report</div>
              <h1 className="text-xl font-bold text-[#0d5965]">Installment Report</h1>
              <div className="mt-1 text-[11px] text-stone-600">
                Period: <strong>{period}</strong>
                <span className="mx-1.5 text-stone-300">·</span>
                Generated: {generatedAt}
              </div>
              <div className="text-[11px] text-stone-500">
                Report no. <span className="font-mono font-semibold text-[#0d5965]">{number}</span>
              </div>
            </div>
          </header>
          <p className="mt-3 text-[11px] text-stone-500">Filters applied: <span className="text-stone-700">{filterSummary}</span></p>
          <section className="mt-5 grid grid-cols-4 gap-px overflow-hidden rounded border border-[#0d5965] bg-[#0d5965]">
            {[
              ['Receivable', kpis.receivable],
              ['Collected', kpis.collected],
              ['Due', kpis.due],
              ['Overdue', kpis.overdue],
            ].map(([label, value]) => (
              <div key={label} className="bg-white px-3 py-3">
                <div className="text-[9px] font-bold uppercase tracking-[0.1em] text-stone-500">{label}</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-[#0d5965]">{formatBdt(value)}</div>
              </div>
            ))}
          </section>
          <section className="mt-6">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">No installments in this period.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    {['Customer', 'Project', 'Unit', 'Date', 'Status', 'Amount', 'Collected', 'Due'].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.flatMap((g) => [
                    <tr key={`g-${g.customer}`} className="grp"><td colSpan={8}>{g.customer}</td></tr>,
                    ...g.rows.map((r) => {
                      const status = instStatus(r, today);
                      return (
                        <tr key={`${r.saleId}-${r.installmentId}`} className={status === 'Overdue' ? 'alert' : ''}>
                          <td>{r.customerName}</td>
                          <td>{projectName(r, projects)}</td>
                          <td>{unitNo(r)}</td>
                          <td>{formatDate(r.installmentDate)}</td>
                          <td>{status}</td>
                          <td className="num">{formatBdt(r.installmentAmount)}</td>
                          <td className="num">{formatBdt(r.recovered)}</td>
                          <td className="num">{formatBdt(r.installmentDue)}</td>
                        </tr>
                      );
                    }),
                    <tr key={`s-${g.customer}`} className="sub">
                      <td colSpan={5}>Subtotal</td>
                      <td className="num">{formatBdt(g.amount)}</td>
                      <td className="num">{formatBdt(g.recovered)}</td>
                      <td className="num">{formatBdt(g.due)}</td>
                    </tr>,
                  ])}
                  <tr className="grand">
                    <td colSpan={5}>Grand total</td>
                    <td className="num">{formatBdt(kpis.receivable)}</td>
                    <td className="num">{formatBdt(kpis.collected)}</td>
                    <td className="num">{formatBdt(kpis.due)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </section>
        </article>
      </div>

      <OverduePaymentModal
        open={!!pay}
        saleId={pay?.saleId}
        installmentId={pay?.installmentId}
        defaultAmount={pay?.amount}
        onClose={() => setPay(null)}
        onPaid={handlePaid}
      />
      <div className="inv-print-hide">
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
    </div>
  );
}
