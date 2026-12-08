// client/src/pages/Dashboard.jsx
// Executive command center (/dashboard) for admins / superadmins.
// Light theme only, in the workspace colours (forest green, lime, cream,
// white cards; tokens in index.css @theme). Layout: slim header row (date on
// the left with the Daily / Weekly / Monthly / Custom period picker under it,
// Refresh / Export / New requisition on the right), five KPI cards, an
// operations strip of four counters, then cards with one shared header style:
// cash flow, approvals, treasury, projects, inventory, expense mix, recent
// activity and a business snapshot.
// Every figure comes from the existing /dashboard/* endpoints; nothing is
// estimated. Admin navigation stays in the top floating menu (no sidebar).
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RealEstateBackdrop from '../components/RealEstateBackdrop';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  Landmark,
  Layers,
  PackageCheck,
  Plus,
  RefreshCw,
  Truck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import api from '../api/axios';
import Topbar from '../components/Topbar';
import DashboardPeriodPicker from '../components/dashboard/DashboardPeriodPicker';
import { fromYmd, getPeriod, shiftPeriod, canGoNext, startOfToday } from '../components/dashboard/periodUtils';
import { Skeleton } from '../components/dashboard/DashboardKit';
import { currentStaffUser } from '../components/dashboard/dashboardUtils';
import { canOpenLink } from '../config/permissions';

// Forest / lime family plus two warm accents for the expense mix.
const EXPENSE_COLORS = ['#0d5965', '#f29a0f', '#1a8291', '#fddb91', '#f59e0b', '#838c9a'];

const money = (value) =>
  `৳${Number(value || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const number = (value) => Number(value || 0).toLocaleString('en-BD');

// Short, readable Taka: 1.80 Cr / 4.25 Lakh / 12.5K.
function compact(value) {
  const n = Number(value) || 0;
  const a = Math.abs(n);
  const s = n < 0 ? '-' : '';
  if (a >= 1e7) return `${s}৳${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}৳${(a / 1e5).toFixed(2)} Lakh`;
  if (a >= 1e3) return `${s}৳${(a / 1e3).toFixed(1)}K`;
  return `${s}৳${Math.round(a)}`;
}

// One card style for the whole page.
const cardBase = 'rounded-2xl border border-slate-200/80 bg-white shadow-xs';
const btnOutline =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const btnPrimary =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-forest px-3.5 text-sm font-medium text-white transition-colors hover:bg-forest-900';

export default function Dashboard() {
  const navigate = useNavigate();
  // Buttons and shortcuts only for pages this user may open.
  const canGo = (path) => canOpenLink(currentStaffUser(), path);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [projects, setProjects] = useState([]);
  const [expenseChart, setExpenseChart] = useState([]);
  const [flow, setFlow] = useState({ labels: [], inflow: [], outflow: [] });
  const [banks, setBanks] = useState({ accounts: [], total: 0 });
  const [properties, setProperties] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [comments, setComments] = useState([]);
  const [officeOverview, setOfficeOverview] = useState(null);
  const [projectSummary, setProjectSummary] = useState(null);
  // Receipts / expenses for the selected period (plus all-time pair) from
  // /dashboard/executive (null until loaded).
  const [totals, setTotals] = useState(null);
  // Period picker: defaults to the current month.
  const [periodState, setPeriodState] = useState(() => ({ mode: 'month', anchor: startOfToday(), custom: null }));
  const period = useMemo(
    () => getPeriod(periodState.mode, periodState.anchor, periodState.custom),
    [periodState]
  );
  const [periodLoading, setPeriodLoading] = useState(true);
  const [periodError, setPeriodError] = useState('');
  const [approvingId, setApprovingId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  async function loadDashboard(showRefresh = false) {
    if (showRefresh) {
      setRefreshing(true);
      setReloadKey((k) => k + 1); // re-runs the cash flow / expense mix fetch too
    }
    setSummaryError('');
    const requests = [
      api.get('/dashboard/summary').then((r) => setSummary(r.data)).catch((e) =>
        setSummaryError(e.response?.data?.message || 'Unable to load dashboard summary.')
      ),
      api.get('/dashboard/projects').then((r) => setProjects(Array.isArray(r.data) ? r.data : [])).catch(() => setProjects([])),
      // Bank list + live balance (opening + receipts - payments) from /bank-accounts/summary.
      Promise.all([
        api.get('/dashboard/bank-balances'),
        api.get('/bank-accounts/summary').catch(() => ({ data: {} })),
      ]).then(([r, s]) => {
        const live = s.data || {};
        const accounts = (Array.isArray(r.data?.accounts) ? r.data.accounts : []).map((a) => ({
          ...a,
          balance: live[a.id]?.current ?? a.balance,
        }));
        setBanks({ accounts, total: accounts.reduce((t, a) => t + (Number(a.balance) || 0), 0) });
      }).catch(() => setBanks({ accounts: [], total: 0 })),
      // Flats / land not sold yet (Inventory > Flat).
      api.get('/dashboard/unsold-units').then((r) => setProperties(Array.isArray(r.data) ? r.data : [])).catch(() => setProperties([])),
      // Same queue as the Approval Center (office expenses, vouchers, budgets, payslips).
      api.get('/approvals', { params: { status: 'pending' } }).then((r) => setVouchers(Array.isArray(r.data) ? r.data : [])).catch(() => setVouchers([])),
      api.get('/dashboard/recent-activity').then((r) => setComments(Array.isArray(r.data) ? r.data : [])).catch(() => setComments([])),
      api.get('/dashboard/project-summary').then((r) => setProjectSummary(r.data)).catch(() => setProjectSummary(null)),
    ];
    await Promise.all(requests);
    if (showRefresh) setRefreshing(false);
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  // Month the office budget card reports on: the month the period ends in
  // (never a future month).
  const budgetDate = period.to > startOfToday() ? startOfToday() : period.to;
  const budgetYear = budgetDate.getFullYear();
  const budgetMonthNo = budgetDate.getMonth() + 1;

  // Period figures: receipts, expenses, cash flow and expense mix.
  useEffect(() => {
    let cancelled = false;
    setPeriodLoading(true);
    setPeriodError('');
    api.get('/dashboard/executive', { params: { from: period.fromYmd, to: period.toYmd } }).then((r) => {
      if (cancelled) return;
      const d = r.data || {};
      setFlow(d.cashflow || { labels: [], inflow: [], outflow: [] });
      setExpenseChart(Array.isArray(d.expenseMix) ? d.expenseMix : []);
      setTotals({
        receipts: Number(d.receipts) || 0,
        expenses: Number(d.expenses) || 0,
        allTime: { receipts: Number(d.allTime?.receipts) || 0, expenses: Number(d.allTime?.expenses) || 0 },
      });
    }).catch((e) => {
      if (cancelled) return;
      setTotals(null);
      setFlow({ labels: [], inflow: [], outflow: [] });
      setExpenseChart([]);
      setPeriodError(e.response?.data?.message || 'Could not load the figures for this period.');
    }).finally(() => {
      if (!cancelled) setPeriodLoading(false);
    });
    return () => { cancelled = true; };
  }, [period.fromYmd, period.toYmd, reloadKey]);

  // Office budget for the month the period ends in (+ customers / vendors / advances).
  useEffect(() => {
    let cancelled = false;
    api.get('/dashboard/office-overview', { params: { year: budgetYear, month: budgetMonthNo } })
      .then((r) => { if (!cancelled) setOfficeOverview(r.data); })
      .catch(() => { if (!cancelled) setOfficeOverview(null); });
    return () => { cancelled = true; };
  }, [budgetYear, budgetMonthNo, reloadKey]);

  function changeMode(mode) {
    setPeriodState({ mode, anchor: startOfToday(), custom: null });
  }
  function shiftBy(dir) {
    if (dir > 0 && !canGoNext(period)) return;
    const n = shiftPeriod(period, dir);
    setPeriodState({ mode: period.mode, anchor: n.anchor, custom: n.custom });
  }
  function applyCustom(from, to) {
    setPeriodState({ mode: 'custom', anchor: fromYmd(from), custom: { from, to } });
  }
  function resetPeriod() {
    setPeriodState({ mode: period.mode === 'custom' ? 'month' : period.mode, anchor: startOfToday(), custom: null });
  }

  const requisitionsTotal =
    (Number(summary?.materialReq) || 0) + (Number(summary?.serviceReq) || 0) ||
    summary?.requisitions || 0;

  const expenseTotal = useMemo(
    () => expenseChart.reduce((sum, item) => sum + Number(item.value ?? item.amount ?? item.total ?? 0), 0),
    [expenseChart]
  );

  const officeTotals = officeOverview?.officeTotals || {
    allocatedAmount: 0,
    spentAmount: 0,
    remainingAmount: 0,
  };

  const officeSpentPct =
    Number(officeTotals.allocatedAmount) > 0
      ? Math.min(100, Math.round((Number(officeTotals.spentAmount) / Number(officeTotals.allocatedAmount)) * 100))
      : 0;

  // Period figures from /dashboard/executive (receipt-voucher and office-expense
  // modules included). No fallback: the legacy summary is all-time and would be
  // mislabelled under a period tag.
  const periodReceipts = totals ? totals.receipts : 0;
  const periodExpenses = totals ? totals.expenses : 0;
  const netPosition = periodReceipts - periodExpenses;
  const allTimeNet = totals ? totals.allTime.receipts - totals.allTime.expenses : null;
  const dash = '\u2014';
  const budgetMonth = budgetDate.toLocaleDateString('en-GB', { month: 'long' });
  const budgetTag = budgetDate.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  const runningProjects = projectSummary?.runningProject ?? projects.length;


  const todayLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const sumOf = (list) => (Array.isArray(list) ? list : []).reduce((s, v) => s + (Number(v) || 0), 0);
  const inflowTotal = sumOf(flow.inflow);
  const outflowTotal = sumOf(flow.outflow);

  // Same action the Approval Center uses (keeps logs, notifications, budgets in sync).
  async function handleApproveVoucher(item) {
    if (!item?.id || !item.requestType) return;
    const key = `${item.requestType}-${item.id}`;
    if (!window.confirm(`Approve ${item.typeLabel || 'request'} ${item.reference || ''} for ${money(item.amount)}?`)) return;
    setApprovingId(key);
    try {
      await api.post('/approvals/action', { requestType: item.requestType, id: item.id, action: 'approved' });
      setVouchers((prev) => prev.filter((v) => `${v.requestType}-${v.id}` !== key));
    } catch (error) {
      window.alert(error.response?.data?.message || 'Failed to approve voucher');
    } finally {
      setApprovingId(null);
    }
  }

  function handleExportReport() {
    const rows = [
      ['Period', period.label],
      [],
      ['Metric', 'Value'],
      ['Receipts (period)', periodReceipts],
      ['Expenses (period)', periodExpenses],
      ['Net position (period)', netPosition],
      ['Inflow (cash flow)', inflowTotal],
      ['Outflow (cash flow)', outflowTotal],
      ['Receipts (all time)', totals ? totals.allTime.receipts : ''],
      ['Expenses (all time)', totals ? totals.allTime.expenses : ''],
      ['Gross Sales (all time)', summary?.sales ?? ''],
      ['Requisitions (all time)', requisitionsTotal ?? ''],
      ['Liquid Treasury (now)', banks.total ?? ''],
      [],
      [`Expense Breakdown (${period.label})`],
      ['Category', 'Total'],
      ...expenseChart.map((item) => [
        item.name ?? item.category ?? 'Category',
        item.value ?? item.amount ?? item.total ?? 0,
      ]),
    ];
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dashboard-report-${period.fromYmd}_to_${period.toYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const frame = (content) => (
    <div className="relative min-h-screen w-full bg-cream text-left text-slate-800">
      {/* Decorative real-estate line art; delete this line to turn it off */}
      <RealEstateBackdrop />
      <Topbar />
      <div className="relative z-[1]">{content}</div>
    </div>
  );

  if (!summary) {
    return frame(
      summaryError ? (
        <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
            <AlertCircle className="size-7" />
          </div>
          <h1 className="text-lg font-bold text-slate-800">Dashboard couldn&rsquo;t load</h1>
          <p className="mt-2 max-w-sm text-sm text-slate-500">{summaryError}</p>
          <button onClick={() => loadDashboard(true)} className={`${btnPrimary} mt-5`}>
            <RefreshCw className="size-4" /> Try again
          </button>
        </div>
      ) : (
        <DashboardSkeleton />
      )
    );
  }

  const ledger = [
    { label: 'Running projects', value: runningProjects, hint: 'Projects in progress \u00b7 live', icon: Building2, to: '/project-module/projects' },
    { label: 'Unsold units', value: properties.length, hint: 'Units available \u00b7 live', icon: PackageCheck, to: '/inventory-module/flat' },
    { label: 'Requisitions', value: requisitionsTotal, hint: 'Material + service \u00b7 all time', icon: ClipboardList, to: '/requisition-module/material-requisition-list' },
    { label: 'Pending approvals', value: vouchers.length, hint: 'Awaiting review \u00b7 live', icon: Clock3, to: '/accounts-module/approval-center' },
  ];

  const snapshot = [
    { label: 'Customers', value: officeOverview?.customers != null ? number(officeOverview.customers) : '\u2014', icon: UserCheck },
    { label: 'Vendors', value: officeOverview?.vendors != null ? number(officeOverview.vendors) : '\u2014', icon: Truck },
    { label: 'Payroll budget', value: officeOverview?.payroll && Number(officeOverview.payroll.allocatedAmount) > 0 ? money(officeOverview.payroll.allocatedAmount) : 'Not set', icon: Banknote },
    { label: 'Advances', value: officeOverview ? money(officeOverview.disbursedAdvances) : '\u2014', icon: Wallet },
  ];

  const netMovement = inflowTotal - outflowTotal;

  return frame(
    <main className="mx-auto w-full max-w-[1480px] space-y-5 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      {/* ===== PAGE HEADER ===== */}
      <header className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4">
        <div className="min-w-0 space-y-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-950">Company overview</h1>
            <p className="mt-0.5 text-sm text-slate-500">{todayLabel} &middot; money, operations and approvals in one place</p>
          </div>
          <DashboardPeriodPicker
            period={period}
            busy={periodLoading}
            onMode={changeMode}
            onShift={shiftBy}
            onCustom={applyCustom}
            onToday={resetPeriod}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            aria-label="Refresh"
            title="Refresh"
            className={`${btnOutline} w-9 px-0`}
          >
            <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={handleExportReport} className={btnOutline}>
            <Download className="size-4" /> Export
          </button>
          {canGo('/admin/live') && (
            <button onClick={() => navigate('/admin/live')} className={btnOutline} title="Approvals, attendance, expenses and money, live">
              <Activity className="size-4 text-forest" /> Live Control
            </button>
          )}
          {canGo('/requisition-module/material-requisition-add') && (
            <button onClick={() => navigate('/requisition-module/material-requisition-add')} className={btnPrimary}>
              <Plus className="size-4" /> New requisition
            </button>
          )}
        </div>
      </header>

      {periodError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <span className="flex items-center gap-2"><AlertCircle className="size-4 shrink-0" /> {periodError}</span>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="text-xs font-semibold underline underline-offset-2 hover:text-rose-900">Try again</button>
        </div>
      )}

      {/* ===== KPI BAND: hero net position + segmented metrics ===== */}
      <div className={`grid grid-cols-1 gap-4 transition-opacity lg:grid-cols-12 ${periodLoading ? 'opacity-60' : ''}`}>
        <section className="relative overflow-hidden rounded-2xl bg-petrol-950 p-6 text-white shadow-lg lg:col-span-4">
          <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-petrol-500/30 blur-3xl" />
          <div className="pointer-events-none absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
          <div className="relative flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xs font-medium text-white/70">
              <Landmark className="size-4 text-saffron-300" /> Net position
            </p>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/80 ring-1 ring-inset ring-white/15">{period.short}</span>
          </div>
          <p className={`relative mt-4 truncate text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${netPosition < 0 ? 'text-rose-300' : 'text-white'}`}>
            {totals ? money(netPosition) : dash}
          </p>
          <p className="relative mt-2 text-xs text-white/60">Receipts minus expenses</p>
          {totals && (periodReceipts > 0 || periodExpenses > 0) ? (
            <div className="relative mt-5">
              <div className="flex h-2 overflow-hidden rounded-full bg-white/10">
                <div className="bg-saffron-300" style={{ width: `${(periodReceipts / Math.max(periodReceipts + periodExpenses, 1)) * 100}%` }} />
                <div className="bg-white/40" style={{ width: `${(periodExpenses / Math.max(periodReceipts + periodExpenses, 1)) * 100}%` }} />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-white/60">
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-saffron-300" /> In</span>
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-white/40" /> Out</span>
              </div>
            </div>
          ) : (
            <div className="relative mt-5 h-2 rounded-full bg-white/10" />
          )}
          {allTimeNet != null && (
            <p className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-white/60">
              <span>All time</span>
              <span className={`font-semibold tabular-nums ${allTimeNet < 0 ? 'text-rose-300' : 'text-white'}`}>{money(allTimeNet)}</span>
            </p>
          )}
        </section>

        <section className={`${cardBase} grid grid-cols-2 overflow-hidden lg:col-span-8 xl:grid-cols-4`}>
          <Segment label="Receipts" value={totals ? money(periodReceipts) : dash} tag={period.short} sub="Excl. rejected" icon={ArrowUpRight} tone="bg-emerald-50 text-emerald-700 ring-emerald-100" />
          <Segment label="Expenses" value={totals ? money(periodExpenses) : dash} tag={period.short} sub="General + office, excl. rejected" icon={ArrowDownRight} tone="bg-rose-50 text-rose-600 ring-rose-100" />
          <Segment
            label="Treasury"
            value={money(banks.total)}
            tag="Live"
            live
            sub={`${number(banks.accounts.length)} linked account${banks.accounts.length === 1 ? '' : 's'}`}
            icon={Wallet}
            tone="bg-petrol-50 text-petrol-700 ring-petrol-100"
          />
          <Segment
            label="Office budget used"
            value={`${officeSpentPct}%`}
            tag={budgetTag}
            sub={
              Number(officeTotals.allocatedAmount) > 0
                ? `${money(officeTotals.spentAmount)} of ${money(officeTotals.allocatedAmount)}`
                : `No budget set for ${budgetMonth}`
            }
            icon={Layers}
            tone="bg-saffron-50 text-saffron-700 ring-saffron-100"
          >
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${officeSpentPct >= 90 ? 'bg-rose-500' : 'bg-petrol-600'}`} style={{ width: `${officeSpentPct}%` }} />
            </div>
            {!(Number(officeTotals.allocatedAmount) > 0) && canGo('/accounts-module/office-budget') && (
              <div className="mt-2"><TextLink onClick={() => navigate('/accounts-module/office-budget')}>Set budget</TextLink></div>
            )}
          </Segment>
        </section>
      </div>

      {/* ===== OPERATIONS STRIP ===== */}
      <section className={`${cardBase} grid grid-cols-2 overflow-hidden lg:grid-cols-4`}>
        {ledger.map((s, i) => {
          const ok = canGo(s.to);
          return (
            <button
              key={s.label}
              onClick={() => ok && navigate(s.to)}
              disabled={!ok}
              className={`group flex items-center gap-4 p-5 text-left transition-colors hover:bg-stone-50 disabled:cursor-default ${
                i % 2 === 1 ? 'border-l border-stone-200/80' : ''
              } ${i >= 2 ? 'border-t border-stone-200/80 lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-slate-600">
                <s.icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-slate-500">{s.label}</span>
                <span className="mt-0.5 block text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{number(s.value)}</span>
                <span className="block truncate text-xs text-slate-400">{s.hint}</span>
              </span>
              {ok && <ChevronRight className="size-4 shrink-0 text-slate-300 transition-colors group-hover:text-forest" />}
            </button>
          );
        })}
      </section>

      {/* ===== CASH FLOW | APPROVALS + TREASURY ===== */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className={`lg:col-span-8 transition-opacity ${periodLoading ? 'opacity-60' : ''}`}
          title="Cash flow"
          subtitle={`Inflow vs outflow \u00b7 ${period.label}`}
        >
          <div className="grid grid-cols-3 divide-x divide-stone-200/80 rounded-xl border border-stone-200/80">
            <FlowStat label="Inflow" value={money(inflowTotal)} swatch="bg-lime-400" />
            <FlowStat label="Outflow" value={money(outflowTotal)} swatch="bg-forest" />
            <FlowStat label="Net movement" value={money(netMovement)} negative={netMovement < 0} />
          </div>
          <div className="mt-6">
            <CashFlowChart labels={flow.labels || []} inflow={flow.inflow || []} outflow={flow.outflow || []} />
          </div>
        </Card>

        <div className="flex flex-col gap-5 lg:col-span-4">
          <Card
            title="Pending approvals"
            subtitle="Expenses, vouchers, budgets and payslips"
            action={
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${vouchers.length ? 'bg-lime-200 text-forest' : 'bg-stone-100 text-slate-500'}`}>
                {vouchers.length}
              </span>
            }
            bodyClassName="max-h-[300px] overflow-y-auto px-6 pb-6"
          >
            {vouchers.length === 0 ? (
              <EmptyBlock
                icon={CheckCircle2}
                title="All clear"
                text="Nothing is waiting for approval"
                actionLabel={canGo('/accounts-module/approval-center') ? 'Open approval center' : ''}
                onAction={() => navigate('/accounts-module/approval-center')}
              />
            ) : (
              <div className="divide-y divide-stone-100">
                {vouchers.slice(0, 6).map((voucher) => (
                  <div key={`${voucher.requestType}-${voucher.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-medium text-slate-600">{voucher.reference || voucher.typeLabel}</span>
                        <span className="truncate text-slate-400">
                          {voucher.typeLabel}
                          {voucher.date ? ` · ${new Date(voucher.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm text-slate-700">{voucher.title || voucher.category || 'Awaiting approval'}</p>
                      <p className="text-sm font-semibold tabular-nums text-slate-900">{money(voucher.amount)}</p>
                    </div>
                    <button
                      onClick={() => handleApproveVoucher(voucher)}
                      disabled={!voucher.id || approvingId === `${voucher.requestType}-${voucher.id}`}
                      className={`${btnPrimary} h-8 shrink-0 px-3 text-xs disabled:opacity-50`}
                    >
                      {approvingId === `${voucher.requestType}-${voucher.id}` ? 'Approving\u2026' : 'Approve'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            className="flex-1"
            title="Liquid treasury"
            subtitle={`${money(banks.total)} available`}
            action={canGo('/accounts-module/bank-accounts') && <TextLink onClick={() => navigate('/accounts-module/bank-accounts')}>Manage</TextLink>}
          >
            {banks.accounts.length === 0 ? (
              <EmptyBlock
                icon={Landmark}
                title="No bank accounts yet"
                text="Add a bank account to track live balances here"
                actionLabel={canGo('/accounts-module/bank-accounts') ? 'Add bank account' : ''}
                onAction={() => navigate('/accounts-module/bank-accounts')}
              />
            ) : (
              <div className="space-y-3">
                {banks.accounts.slice(0, 4).map((acc, i) => {
                  const share = Number(banks.total) > 0 ? Math.max(0, Math.min(100, (Number(acc.balance) / Number(banks.total)) * 100)) : 0;
                  return (
                    <div key={acc._id || i}>
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-800">{acc.name || acc.bank || 'Bank account'}</span>
                          <span className="block text-xs text-slate-400">
                            {acc.lastUpdated
                              ? `Opened ${new Date(acc.lastUpdated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                              : 'Bank account'}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{money(acc.balance)}</span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone-100">
                        <div className="h-full rounded-full bg-lime-400" style={{ width: `${share}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* ===== PROJECTS | INVENTORY | EXPENSE MIX ===== */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Project health"
          subtitle={`${number(projects.length)} active projects`}
          action={canGo('/project-module/projects') && <TextLink onClick={() => navigate('/project-module/projects')}>View all</TextLink>}
          bodyClassName="max-h-[320px] overflow-y-auto px-3 pb-4"
        >
          {projects.length === 0 ? (
            <div className="px-3 pb-2">
              <EmptyBlock
                icon={Building2}
                title="No projects yet"
                text="Create a project to track its task progress here"
                actionLabel={canGo('/project-module/projects') ? 'Create project' : ''}
                onAction={() => navigate('/project-module/projects')}
              />
            </div>
          ) : (
            projects.slice(0, 6).map((project, idx) => {
              const progress = Math.max(0, Math.min(100, Number(project.percentComplete ?? project.progress ?? 0)));
              return (
                <button
                  key={project._id || idx}
                  onClick={() => canGo('/project-module/projects') && navigate('/project-module/projects')}
                  disabled={!canGo('/project-module/projects')}
                  className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-stone-50"
                >
                  <ProgressRing value={progress} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{project.name || 'Unnamed Project'}</span>
                    <span className="block truncate text-xs text-slate-400">{[project.location, project.totalTasks ? `${project.completedTasks || 0}/${project.totalTasks} tasks` : 'No tasks yet'].filter(Boolean).join(' \u00b7 ')}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-slate-300 transition-colors group-hover:text-forest" />
                </button>
              );
            })
          )}
        </Card>

        <Card
          title="Unsold inventory"
          subtitle={`${number(properties.length)} units available`}
          action={canGo('/crm-module/lead') && <TextLink onClick={() => navigate('/crm-module/lead')}>Match leads</TextLink>}
          bodyClassName="max-h-[320px] overflow-y-auto px-6 pb-6"
        >
          {properties.length === 0 ? (
            <EmptyBlock
              icon={PackageCheck}
              title="No units in inventory"
              text="Add flats or land under Inventory to see what's unsold"
              actionLabel={canGo('/inventory-module/flat') ? 'Add flat or land' : ''}
              onAction={() => navigate('/inventory-module/flat')}
            />
          ) : (
            <div className="divide-y divide-stone-100">
              {properties.slice(0, 5).map((property, idx) => (
                <div key={property._id || property.unit || idx} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{property.unit || 'Unit'}</p>
                    <p className="truncate text-xs text-slate-400">{[property.project, property.type].filter(Boolean).join(' \u00b7 ')}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums text-slate-900">{money(property.price)}</p>
                    {property.status && (
                      <p className={`text-xs ${property.status === 'Booked' ? 'text-amber-600' : 'text-forest'}`}>{property.status}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Expense mix" subtitle={`${period.short} \u00b7 total ${money(expenseTotal)}`} className={`md:col-span-2 lg:col-span-1 transition-opacity ${periodLoading ? 'opacity-60' : ''}`}>
          {expenseChart.length === 0 || !expenseTotal ? (
            <EmptyBlock
              icon={Layers}
              title="No expenses in this period"
              text="Try another period, or record an office expense"
              actionLabel={canGo('/accounts-module/office-expense') ? 'Record expense' : ''}
              onAction={() => navigate('/accounts-module/office-expense')}
            />
          ) : (
            <>
              <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
                {expenseChart.slice(0, 6).map((item, index) => {
                  const value = Number(item.value ?? item.amount ?? item.total ?? 0);
                  const pct = (value / expenseTotal) * 100;
                  return pct > 0 ? (
                    <span
                      key={item.name ?? item.category ?? index}
                      title={`${item.name ?? item.category ?? 'Category'}: ${money(value)}`}
                      className="h-full"
                      style={{ width: `${pct}%`, backgroundColor: item.color ?? EXPENSE_COLORS[index % EXPENSE_COLORS.length] }}
                    />
                  ) : null;
                })}
              </div>
              <div className="mt-4 space-y-2.5">
                {expenseChart.slice(0, 6).map((item, index) => {
                  const value = Number(item.value ?? item.amount ?? item.total ?? 0);
                  const pct = Math.round((value / expenseTotal) * 100);
                  return (
                    <div key={item.name ?? item.category ?? index} className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2 text-slate-600">
                        <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: item.color ?? EXPENSE_COLORS[index % EXPENSE_COLORS.length] }} />
                        <span className="truncate">{item.name ?? item.category ?? 'Category'}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        <span className="font-medium text-slate-900">{money(value)}</span>
                        <span className="ml-2 inline-block w-9 text-right text-xs text-slate-400">{pct}%</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* ===== RECENT ACTIVITY | SNAPSHOT ===== */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className="lg:col-span-8"
          title="Recent activity"
          subtitle="Latest activity log entries and comments"
          bodyClassName="max-h-[360px] overflow-y-auto px-6 pb-6"
        >
          {comments.length === 0 ? (
            <EmptyBlock icon={FileText} title="No recent activity" text="Activity will appear here as your team works" />
          ) : (
            <div className="divide-y divide-stone-100">
              {comments.slice(0, 8).map((comment, idx) => (
                <div key={comment._id || idx} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-lime-100 text-xs font-semibold text-forest">
                    {(comment.userName || comment.author || comment.user || 'U').charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-medium text-slate-800">{comment.userName || comment.author || comment.user || 'System'}</p>
                      {comment.type && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-slate-600">{comment.type}</span>}
                      <span className="text-xs text-slate-400">
                        {comment.createdAt
                          ? new Date(comment.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                          : comment.time || comment.date || ''}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {comment.message || comment.comment || comment.text || comment.content || '\u2014'}
                    </p>
                    {(comment.module || comment.project) && <p className="mt-0.5 text-xs text-slate-400">{comment.module || comment.project}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4" title="Business snapshot" subtitle="Customers, vendors, payroll and advances" bodyClassName="px-6 pb-4">
          <div className="divide-y divide-stone-100">
            {snapshot.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <span className="flex items-center gap-3 text-sm text-slate-600">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-stone-100 text-slate-500">
                    <s.icon className="size-4" />
                  </span>
                  {s.label}
                </span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{s.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </main>
  );
}

function Card({ title, subtitle, action, children, className = '', bodyClassName = 'px-6 pb-6' }) {
  return (
    <section className={`${cardBase} flex flex-col ${className}`}>
      <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action || null}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

function Segment({ label, value, sub, tag, live = false, icon: Icon, tone, children }) {
  return (
    <div className="min-w-0 border-slate-200/80 p-4 sm:p-5 [&:nth-child(n+3)]:border-t [&:nth-child(even)]:border-l xl:[&:nth-child(n+3)]:border-t-0 xl:[&:not(:first-child)]:border-l">
      <div className="flex items-center gap-2.5">
        <span className={`flex size-7 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ${tone}`}>
          <Icon className="size-3.5" />
        </span>
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      </div>
      <p className="mt-3 truncate text-2xl font-semibold tabular-nums tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
        {tag && (
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none ${live ? 'bg-slate-100 text-slate-600' : 'bg-petrol-50 text-petrol-700'}`}>{tag}</span>
        )}
        <span className="truncate">{sub}</span>
      </p>
      {children}
    </div>
  );
}

function TextLink({ onClick, children }) {
  return (
    <button onClick={onClick} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-forest transition-colors hover:text-forest-900">
      {children} <ChevronRight className="size-3.5" />
    </button>
  );
}

function FlowStat({ label, value, swatch, negative = false }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        {swatch && <span className={`size-2 rounded-sm ${swatch}`} />}
        {label}
      </p>
      <p className={`mt-0.5 truncate text-base font-semibold tabular-nums ${negative ? 'text-rose-600' : 'text-slate-900'}`}>{value}</p>
    </div>
  );
}

// Round numbers for the y axis (1, 2, 2.5, 5 x 10^n).
function niceMax(max) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const f = max / p;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * p;
}

// Paired lime / forest columns with a hover read-out (no chart library).
function CashFlowChart({ labels, inflow, outflow }) {
  const [hover, setHover] = useState(null);
  const n = labels.length;
  const values = [...inflow, ...outflow].map((v) => Number(v) || 0);
  const top = niceMax(Math.max(0, ...values));
  const hasData = n > 0 && values.some((v) => v > 0);
  if (!hasData) {
    return <EmptyBlock icon={Layers} title="No cash movement" text="Receipts and payments for this period will chart here" />;
  }
  if (n === 1) {
    // One day has nothing to chart over time: show the two sides as bars.
    const rows = [
      { label: 'Inflow', value: Number(inflow[0]) || 0, bar: 'bg-lime-400' },
      { label: 'Outflow', value: Number(outflow[0]) || 0, bar: 'bg-forest' },
    ];
    return (
      <div className="space-y-5 py-4">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">{r.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">{money(r.value)}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-stone-100">
              <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${(r.value / top) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  const step = Math.max(1, Math.ceil(n / 12));
  const h = (v) => {
    const x = Number(v) || 0;
    return x > 0 ? Math.max(1.5, (x / top) * 100) : 0;
  };
  return (
    <div>
      <div className="relative h-56 pl-14">
        {[1, 0.5, 0].map((t) => (
          <div key={t} className="absolute left-14 right-0 border-t border-stone-100" style={{ bottom: `${t * 100}%` }}>
            <span className="absolute -left-14 -translate-y-1/2 text-[11px] tabular-nums text-slate-400">{compact(top * t)}</span>
          </div>
        ))}
        <div className="relative flex h-full items-end gap-1 sm:gap-2">
          {labels.map((label, i) => (
            <div
              key={`${label}-${i}`}
              className="relative flex h-full min-w-0 flex-1 items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <div className={`absolute inset-0 rounded-md transition-colors ${hover === i ? 'bg-stone-100/70' : ''}`} />
              <div className="relative flex h-full w-full items-end justify-center gap-0.5">
                <span className="w-full max-w-[14px] rounded-t bg-lime-400" style={{ height: `${h(inflow[i])}%` }} />
                <span className="w-full max-w-[14px] rounded-t bg-forest" style={{ height: `${h(outflow[i])}%` }} />
              </div>
              {hover === i && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg">
                  <p className="font-medium text-slate-900">{label}</p>
                  <p className="mt-1 flex items-center gap-1.5 tabular-nums text-slate-600"><span className="size-2 rounded-sm bg-lime-400" /> In {money(inflow[i])}</p>
                  <p className="flex items-center gap-1.5 tabular-nums text-slate-600"><span className="size-2 rounded-sm bg-forest" /> Out {money(outflow[i])}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-1 pl-14 sm:gap-2">
        {labels.map((label, i) => (
          <span key={`${label}-x-${i}`} className="min-w-0 flex-1 truncate text-center text-[11px] text-slate-400">
            {i % step === 0 ? label : ''}
          </span>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-lime-400" /> Inflow</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-forest" /> Outflow</span>
      </div>
    </div>
  );
}

function ProgressRing({ value }) {
  const c = 2 * Math.PI * 16;
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90">
        <circle cx="20" cy="20" r="16" fill="none" stroke="#f6f7f9" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          stroke="#0d5965"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
        />
      </svg>
      <span className="relative text-[10px] font-semibold tabular-nums text-slate-700">{value}%</span>
    </span>
  );
}

function EmptyBlock({ icon: Icon, title, text, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg bg-stone-100 text-slate-400">
        <Icon className="size-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-slate-700">{title}</p>
      {text && <p className="mt-0.5 max-w-[240px] text-xs text-slate-400">{text}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-forest transition-colors hover:bg-stone-50"
        >
          <Plus className="size-3.5" /> {actionLabel}
        </button>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-4 pb-10 pt-6 sm:px-6 lg:px-8" aria-busy="true" aria-label="Loading dashboard">
      <Skeleton className="h-16 w-72 rounded-xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-12 gap-6">
        <Skeleton className="col-span-12 h-96 rounded-2xl lg:col-span-8" />
        <Skeleton className="col-span-12 h-96 rounded-2xl lg:col-span-4" />
      </div>
    </main>
  );
}