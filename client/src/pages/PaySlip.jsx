import { useEffect, useMemo, useState } from 'react';
import {
  Banknote, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Download, Eye, FileSpreadsheet,
  Loader2, Printer, ReceiptText, Search, Users,
} from 'lucide-react';
import {
  KpiCard, PageHeader, PageShell, ViewDrawer, EmptyState, TableSkeleton, btnOutline, btnPrimary, cardClass, inputClass,
} from '../components/inventory/AdjustmentKit';
import {
  getPaySlips, getPaySlip, downloadPaySlipPdf, downloadPayrollReportPdf, getPaySlipPdfBlob,
} from '../api/paySlip';
import { getEmployees } from '../api/employee';

const TZ = 'Asia/Dhaka';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Current month / year in Dhaka (the page opens on this month).
function dhakaYM() {
  const [y, m] = new Date().toLocaleDateString('en-CA', { timeZone: TZ }).split('-');
  return { year: Number(y), month: Number(m) };
}

function fmt(n) {
  return `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function fmtDate(d) {
  if (!d) return '-';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ });
}

function parseList(v) {
  if (Array.isArray(v)) return v;
  try { return v ? JSON.parse(v) : []; } catch { return []; }
}

function StatusBadge({ status, included }) {
  if (included) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">
        <CheckCircle2 className="size-3.5" /> Included
      </span>
    );
  }
  const paid = status === 'Paid';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
      paid ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
    }`}>
      {paid ? <CheckCircle2 className="size-3.5" /> : <Clock3 className="size-3.5" />}
      {status}
    </span>
  );
}

function cashOf(row) {
  if (row.settledByPaySlipId) return 0;
  if (row.status === 'Paid' && row.amountPaid !== null && row.amountPaid !== undefined && row.amountPaid !== '') {
    return Number(row.amountPaid) || 0;
  }
  return Number(row.netSalary) || 0;
}

function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition ${
        active ? 'border-forest bg-forest text-lime-200' : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'
      }`}>
      {children}
    </button>
  );
}

function Line({ label, value, tone, note }) {
  const color = tone === 'plus' ? 'text-emerald-700' : tone === 'minus' ? 'text-amber-700' : 'text-slate-800';
  return (
    <div className="flex items-start justify-between gap-3 border-b border-dashed border-stone-200 py-2 text-sm last:border-0">
      <span className="text-slate-600">
        {label}
        {note ? <span className="mt-0.5 block text-xs text-slate-400">{note}</span> : null}
      </span>
      <span className={`shrink-0 font-semibold tabular-nums ${color}`}>
        {tone === 'plus' ? '+ ' : tone === 'minus' ? '- ' : ''}{fmt(value)}
      </span>
    </div>
  );
}

async function openPdfForPrint(slip) {
  const win = window.open('', '_blank');
  try {
    const blob = await getPaySlipPdfBlob(slip.id);
    const url = window.URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else window.location.href = url;
  } catch {
    if (win) win.close();
  }
}

function PaySlipDrawer({ id, onClose }) {
  const [slip, setSlip] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setSlip(null);
    setError('');
    getPaySlip(id).then(setSlip).catch(() => setError('Could not load this payslip.'));
  }, [id]);

  async function run(kind) {
    if (!slip) return;
    setBusy(kind);
    try {
      if (kind === 'pdf') await downloadPaySlipPdf(slip);
      else await openPdfForPrint(slip);
    } finally {
      setBusy('');
    }
  }

  const standing = parseList(slip?.standingBreakdown);
  const advance = parseList(slip?.advanceBreakdown);
  const carried = parseList(slip?.duesBreakdown).reduce((s, l) => s + (Number(l.carried) || 0), 0);
  const totalEarnings = (Number(slip?.grossSalary) || 0) + (Number(slip?.otherAddition) || 0);

  return (
    <ViewDrawer
      open
      title={slip ? `Payslip · ${MONTHS[slip.month - 1]} ${slip.year}` : 'Payslip'}
      onClose={onClose}
      footer={slip && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => run('print')} disabled={!!busy} className={btnOutline}>
            {busy === 'print' ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />} Print
          </button>
          <button type="button" onClick={() => run('pdf')} disabled={!!busy} className={btnPrimary}>
            {busy === 'pdf' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download PDF
          </button>
        </div>
      )}
    >
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {!slip && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p>}
      {slip && (
        <div className="space-y-4">
          <div className={`${cardClass} p-5`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-slate-900">{slip.employee?.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {[slip.employee?.code, slip.employee?.designation, slip.employee?.department].filter(Boolean).join(' · ')}
                </p>
              </div>
              <StatusBadge status={slip.status} included={!!slip.settledByPaySlipId} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 text-sm">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Pay period</p>
                <p className="mt-0.5 font-semibold text-slate-800">{MONTHS[slip.month - 1]} {slip.year}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Payment date</p>
                <p className="mt-0.5 font-semibold text-slate-800">{slip.status === 'Paid' ? fmtDate(slip.paidDate) : 'Not paid yet'}</p>
              </div>
            </div>
          </div>

          <div className={`${cardClass} p-5`}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-forest">Earnings</p>
            <Line label="Basic salary" value={slip.basicSalary} />
            {Number(slip.houseRent) > 0 && <Line label="House rent" value={slip.houseRent} />}
            {Number(slip.medicalAllowance) > 0 && <Line label="Medical allowance" value={slip.medicalAllowance} />}
            {Number(slip.otherAllowance) > 0 && <Line label="Other allowance" value={slip.otherAllowance} />}
            {(slip.additions || []).map((d) => <Line key={`a-${d.id}`} label={d.title} note={d.note} value={d.amount} tone="plus" />)}
            {standing.filter((s) => s.type === 'Addition').map((s, i) => <Line key={`sa-${i}`} label={s.title} value={s.amount} tone="plus" />)}
            <div className="mt-2 flex items-center justify-between rounded-lg bg-forest-50 px-3 py-2 text-sm font-semibold text-forest">
              <span>Total earnings</span><span className="tabular-nums">{fmt(totalEarnings)}</span>
            </div>
          </div>

          <div className={`${cardClass} p-5`}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-700">Deductions</p>
            {advance.map((b) => {
              const bits = [];
              if (b.requestDate) bits.push(`Requested ${fmtDate(b.requestDate)}`);
              if (b.type) bits.push(b.type);
              if (Number(b.originalAmount)) bits.push(`Original ${fmt(b.originalAmount)}`);
              if (b.outstanding != null && b.outstanding !== '') bits.push(`Left ${fmt(b.outstanding)}`);
              if (b.reason) bits.push(b.reason);
              if (Number(b.missed) > 0) bits.push(`${b.missed} missed`);
              return <Line key={`adv-${b.advanceId}`} label={`${b.type || 'Advance'} installment (#${b.advanceId})`} note={bits.join(' · ')} value={b.deduct} tone="minus" />;
            })}
            {standing.filter((s) => s.type !== 'Addition').map((s, i) => <Line key={`sd-${i}`} label={s.title} value={s.amount} tone="minus" />)}
            {(slip.deductions || []).map((d) => <Line key={`d-${d.id}`} label={d.title} note={d.note} value={d.amount} tone="minus" />)}
            {Number(slip.totalDeduction) === 0 && <p className="py-2 text-sm text-slate-400">No deductions this month.</p>}
            <div className="mt-2 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
              <span>Total deductions</span><span className="tabular-nums">{fmt(slip.totalDeduction)}</span>
            </div>
            {carried > 0 && (
              <p className="mt-2 text-xs text-amber-700">{fmt(carried)} of dues was carried forward to the next salary.</p>
            )}
          </div>

          {slip.settledByPaySlipId && (
            <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900">
              Included in {slip.settledByMonth ? `${MONTHS[slip.settledByMonth - 1]} ${slip.settledByYear}` : 'a later salary'}.
              This month was not paid separately.
            </p>
          )}
          <div className="rounded-2xl bg-forest p-5 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-lime-200">Net pay</p>
            <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight">{fmt(slip.settledByPaySlipId ? slip.netSalary : (slip.amountPaid != null && slip.status === 'Paid' ? slip.amountPaid : slip.netSalary))}</p>
            <p className="mt-1 text-xs text-forest-200">
              {Number(slip.balanceCarried) > 0
                ? `${fmt(slip.amountPaid)} paid now · ${fmt(slip.balanceCarried)} carries to the next salary · net was ${fmt(slip.netSalary)}`
                : `${fmt(totalEarnings)} earnings − ${fmt(slip.totalDeduction)} deductions`}
            </p>
          </div>
        </div>
      )}
    </ViewDrawer>
  );
}

export default function PaySlip() {
  const current = useMemo(() => dhakaYM(), []);
  const [year, setYear] = useState(String(current.year));
  const [month, setMonth] = useState(String(current.month));
  const [status, setStatus] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [search, setSearch] = useState('');
  const [employees, setEmployees] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadingReport, setDownloadingReport] = useState(false);

  useEffect(() => {
    getEmployees()
      .then((res) => setEmployees(Array.isArray(res.data) ? res.data : (res.data?.data || [])))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    getPaySlips({ year, month, status, employeeId })
      .then(setRows)
      .catch(() => { setRows([]); setLoadError('Could not load payslips. Check your connection and try again.'); })
      .finally(() => setLoading(false));
  }, [year, month, status, employeeId, reloadKey]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => [r.employee?.name, r.employee?.code, r.employee?.department, r.employee?.designation]
      .filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
  }, [rows, search]);

  const stats = useMemo(() => {
    const counted = visible.filter((r) => !r.settledByPaySlipId);
    const paid = counted.filter((r) => r.status === 'Paid');
    const totalNet = counted.reduce((s, r) => s + (Number(r.netSalary) || 0), 0);
    const paidNet = paid.reduce((s, r) => s + cashOf(r), 0);
    const deductions = visible.reduce((s, r) => s + (Number(r.totalDeduction) || 0), 0);
    return {
      count: visible.length, paidCount: paid.length, totalNet, paidNet,
      dueNet: totalNet - paidNet, deductions,
      paidPct: totalNet > 0 ? Math.round((paidNet / totalNet) * 100) : 0,
    };
  }, [visible]);

  const isCurrent = year === String(current.year) && month === String(current.month);
  const isAll = !year && !month;
  const periodLabel = month
    ? `${MONTHS[Number(month) - 1]}${year ? ` ${year}` : ' (every year)'}`
    : (year ? `All of ${year}` : 'All months');

  function shiftMonth(delta) {
    let y = Number(year) || current.year;
    let m = (Number(month) || current.month) + delta;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    setYear(String(y));
    setMonth(String(m));
  }
  function goCurrent() {
    setYear(String(current.year));
    setMonth(String(current.month));
  }
  function goAll() {
    setYear('');
    setMonth('');
  }
  function reset() {
    goCurrent();
    setStatus('');
    setEmployeeId('');
    setSearch('');
  }

  async function handleRowDownload(e, row) {
    e.stopPropagation();
    setDownloadingId(row.id);
    try {
      await downloadPaySlipPdf(row);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleReportDownload() {
    setDownloadingReport(true);
    try {
      await downloadPayrollReportPdf({ year, month, status, employeeId });
    } finally {
      setDownloadingReport(false);
    }
  }

  const years = Array.from({ length: 6 }, (_, i) => current.year - i);
  const filtered = !isCurrent || status || employeeId || search;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'HRM', to: '/hrm-module/employee' }, { label: 'Pay Slips' }]}
        title="Pay Slips"
        subtitle={`Salary slips for ${periodLabel}. Pick another month, or All months, to look back.`}
      >
        <button type="button" onClick={handleReportDownload} disabled={downloadingReport || visible.length === 0} className={btnPrimary}>
          {downloadingReport ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
          {downloadingReport ? 'Preparing…' : 'Download report'}
        </button>
      </PageHeader>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="Payslips" icon={Users} loading={loading} value={stats.count}
          hint={`${stats.paidCount} paid · ${stats.count - stats.paidCount} draft`} />
        <KpiCard label="Total net salary" icon={Banknote} loading={loading} value={fmt(stats.totalNet)}
          hint={`After ${fmt(stats.deductions)} deductions`} />
        <div className={`${cardClass} p-5`}>
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-lime-200 text-forest"><CheckCircle2 className="size-[18px]" /></span>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Paid</p>
          </div>
          <p className="mt-4 truncate text-2xl font-bold tabular-nums tracking-tight text-slate-900">{loading ? '…' : fmt(stats.paidNet)}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-forest" style={{ width: `${stats.paidPct}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{stats.paidPct}% of net salary paid</p>
        </div>
        <KpiCard label="Still to pay" icon={Clock3} tone="amber" loading={loading} value={fmt(stats.dueNet)}
          hint={stats.count - stats.paidCount ? `${stats.count - stats.paidCount} draft payslip(s)` : 'Nothing pending'} />
      </section>

      <section className={`${cardClass} space-y-3 p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => shiftMonth(-1)} className={`${btnOutline} w-10 px-0`} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </button>
            <select className={`${inputClass} w-44`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
              <option value="">All months</option>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <select className={`${inputClass} w-28`} value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
              <option value="">All years</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button type="button" onClick={() => shiftMonth(1)} className={`${btnOutline} w-10 px-0`} aria-label="Next month">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <select className={`${inputClass} w-full sm:w-56`} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} aria-label="Employee">
            <option value="">All employees</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}
          </select>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input className={`${inputClass} pl-9`} placeholder="Search name, ID, department" value={search}
              onChange={(e) => setSearch(e.target.value)} />
          </div>
          {filtered && (
            <button type="button" onClick={reset} className="text-sm font-semibold text-forest hover:underline">Reset</button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="size-4 text-slate-400" />
          <Chip active={isCurrent} onClick={goCurrent}>This month</Chip>
          <Chip active={isAll} onClick={goAll}>All months</Chip>
          <span className="mx-1 h-5 w-px bg-stone-200" />
          {[['', 'All'], ['Draft', 'Draft'], ['Paid', 'Paid']].map(([v, l]) => (
            <Chip key={l} active={status === v} onClick={() => setStatus(v)}>{l}</Chip>
          ))}
        </div>
      </section>

      <section className={`${cardClass} overflow-hidden`}>
        {loadError && (
          <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3 text-sm text-slate-600">
            <span>{loadError}</span>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={btnOutline}>Try again</button>
          </div>
        )}
        {loading ? (
          <div className="p-4"><TableSkeleton rows={6} /></div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title={`No payslips for ${periodLabel}`}
            text={isCurrent ? 'Payslips for this month have not been generated yet. Generate them from Pay Slip Process, or look at another month.' : 'Try another month, or show all months.'}
            actionLabel={isAll ? undefined : 'Show all months'}
            onAction={isAll ? undefined : goAll}
            onReset={filtered ? reset : undefined}
            resetLabel="Back to this month"
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-3 py-3">Period</th>
                    <th className="px-3 py-3 text-right">Gross</th>
                    <th className="px-3 py-3 text-right">Deductions</th>
                    <th className="px-3 py-3 text-right">Addition</th>
                    <th className="px-3 py-3 text-right">Net pay</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} onClick={() => setOpenId(r.id)}
                      className="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-cream/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest-50 text-xs font-bold text-forest">
                            {(r.employee?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-800">{r.employee?.name}</p>
                            <p className="truncate text-[11px] text-slate-400">{[r.employee?.code, r.employee?.designation].filter(Boolean).join(' · ')}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{MONTHS[r.month - 1].slice(0, 3)} {r.year}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{fmt(r.grossSalary)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-amber-700">{Number(r.totalDeduction) ? `- ${fmt(r.totalDeduction)}` : '—'}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{Number(r.otherAddition) ? `+ ${fmt(r.otherAddition)}` : '—'}</td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">{fmt(r.netSalary)}</td>
                      <td className="px-3 py-3 text-center">
                        <StatusBadge status={r.status} included={!!r.settledByPaySlipId} />
                        {r.status === 'Paid' && r.paidDate && <p className="mt-1 text-[10px] text-slate-400">{fmtDate(r.paidDate)}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" title="View" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}
                            className="flex size-8 items-center justify-center rounded-lg border border-stone-200 text-slate-500 hover:bg-stone-50 hover:text-forest">
                            <Eye className="size-4" />
                          </button>
                          <button type="button" title="Download PDF" onClick={(e) => handleRowDownload(e, r)} disabled={downloadingId === r.id}
                            className="flex size-8 items-center justify-center rounded-lg border border-stone-200 text-slate-500 hover:bg-stone-50 hover:text-forest disabled:opacity-50">
                            {downloadingId === r.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-stone-100 md:hidden">
              {visible.map((r) => (
                <button type="button" key={r.id} onClick={() => setOpenId(r.id)} className="block w-full px-4 py-3 text-left">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">{r.employee?.name}</p>
                      <p className="text-[11px] text-slate-400">{r.employee?.code} · {MONTHS[r.month - 1].slice(0, 3)} {r.year}</p>
                    </div>
                    <StatusBadge status={r.status} included={!!r.settledByPaySlipId} />
                  </div>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="text-xs text-slate-500">
                      Gross {fmt(r.grossSalary)}
                      {Number(r.totalDeduction) > 0 && <span className="text-amber-700"> · - {fmt(r.totalDeduction)}</span>}
                    </p>
                    <p className="text-base font-bold tabular-nums text-slate-900">{fmt(r.netSalary)}</p>
                  </div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-forest-50/60 px-4 py-3.5">
              <span className="text-sm font-semibold text-slate-700">
                Total net pay <span className="font-normal text-slate-400">({stats.count} payslip{stats.count === 1 ? '' : 's'}, {stats.paidCount} paid)</span>
              </span>
              <span className="text-sm text-slate-600">
                Paid <span className="text-lg font-bold text-forest">{fmt(stats.paidNet)}</span>
                <span className="text-slate-400"> / {fmt(stats.totalNet)}</span>
              </span>
            </div>
          </>
        )}
      </section>

      {openId && <PaySlipDrawer id={openId} onClose={() => setOpenId(null)} />}
    </PageShell>
  );
}
