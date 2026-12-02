import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  History,
  Inbox,
  Landmark,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import {
  getInvestorSummary,
  getInvestorAllocation,
  getInvestorHistory,
  getInvestorCompare,
  getInvestorProjectProgress,
} from '../api/portalInvestor';
import ProjectDonutChart from '../investor/components/ProjectDonutChart';
import StatusChip from '../investor/components/StatusChip';
import AmountText from '../investor/components/AmountText';
import ReturnTypeBadge from '../investor/components/ReturnTypeBadge';
import { PortfolioCardSkeleton, CardSkeleton } from '../investor/components/SkeletonLoader';
import { useInvestorPrivacy } from '../investor/context/InvestorPrivacyContext';
import {
  downloadPdfFromElement,
  downloadXlsx,
  formatBdt,
  formatDate as formatExportDate,
  reportFileName,
} from '../../components/inventory/inventoryReportExport';

const FOREST = '#0f3d33';
const CREAM = '#f6f5f0';
const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatMonth = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 7);
  return d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
};

const plural = (n, word) => `${Number(n) || 0} ${word}${Number(n) === 1 ? '' : 's'}`;

const STATUS_FILTERS = [
  ['all', 'All'],
  ['active', 'Active'],
  ['matured', 'Matured'],
  ['returned', 'Returned'],
];

const matchesStatus = (status, filter) => {
  const s = String(status || '').toLowerCase();
  if (filter === 'all') return true;
  if (filter === 'returned') return s === 'fully_returned' || s === 'partially_returned';
  return s === filter;
};

const EVENT_META = {
  investment: { label: 'Deposit', tone: 'bg-[#0f3d33]/10 text-[#0f3d33]' },
  payment: { label: 'Payout', tone: 'bg-lime-100 text-[#0f3d33]' },
  maturity: { label: 'Maturity', tone: 'bg-amber-50 text-amber-800' },
};

function Card({ title, subtitle, action, children, className = '', bodyClass = 'p-5 sm:p-6' }) {
  return (
    <section className={`overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4 sm:px-6">
          <div>
            <h3 className="text-[15px] font-semibold text-[#0f3d33]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-stone-500">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

function EmptyBlock({ title, text }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f6f5f0] text-stone-400">
        <Inbox className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-stone-700">{title}</p>
      <p className="mt-1 text-xs text-stone-400">{text}</p>
    </div>
  );
}

function KpiCard({ label, hint, children }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{label}</p>
      <div className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-[#0f3d33]">{children}</div>
      {hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
    </div>
  );
}

function QuickAction({ to, icon: Icon, title, text }) {
  return (
    <Link
      to={to}
      className="no-print group flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm transition hover:border-[#0f3d33]/30 hover:shadow-md"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f6f5f0] text-[#0f3d33]">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-[#0f3d33]">{title}</span>
        <span className="block truncate text-[11px] text-stone-500">{text}</span>
      </span>
      <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-[#0f3d33]" />
    </Link>
  );
}

const eventStatus = (ev) => {
  if (ev?.upcoming) return 'upcoming';
  if (ev?.status) return ev.status;
  return ev?.type === 'payment' ? 'completed' : 'active';
};

const PortalInvestorDashboard = () => {
  const { isMasked } = useInvestorPrivacy();
  const statementRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState('');
  const [summary, setSummary] = useState(null);
  const [allocation, setAllocation] = useState([]);
  const [activity, setActivity] = useState([]);
  const [horizons, setHorizons] = useState([]);
  const [series, setSeries] = useState([]);
  const [projectProgress, setProjectProgress] = useState([]);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(new Date());
  const [statusFilter, setStatusFilter] = useState('all');

  const money = (value) =>
    isMasked ? '••••••' : formatBdt(value);

  const loadData = async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [sumRes, allocRes, histRes, cmpRes, progRes] = await Promise.allSettled([
        getInvestorSummary(),
        getInvestorAllocation(),
        getInvestorHistory({ limit: 50 }),
        getInvestorCompare({ period: '1y' }),
        getInvestorProjectProgress(),
      ]);
      if (sumRes.status === 'rejected') throw sumRes.reason;
      setSummary(sumRes.value.data);
      setAllocation(allocRes.status === 'fulfilled' ? allocRes.value.data?.allocation || [] : []);
      setActivity(histRes.status === 'fulfilled' ? histRes.value.data?.events || [] : []);
      const compare = cmpRes.status === 'fulfilled' ? cmpRes.value.data || {} : {};
      setHorizons(compare.horizons || []);
      setSeries(Array.isArray(compare.series) ? compare.series : []);
      setProjectProgress(progRes.status === 'fulfilled' ? progRes.value.data?.projects || [] : []);
      setUpdatedAt(new Date());
    } catch (err) {
      console.error('Failed to load investor portfolio:', err);
      setError('We could not load your portfolio. Please check your connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const nextDue = summary?.nextDue || null;
  const payoutSchedule = summary?.paymentSchedule || [];
  const recent = useMemo(() => summary?.recentInvestments || [], [summary]);
  const progressRows = projectProgress.length > 0 ? projectProgress : payoutSchedule.map((row) => ({
    projectId: null,
    projectName: row.project,
    invested: null,
    paidAmount: row.paidAmount,
    dueAmount: row.dueAmount,
    payoutPct: row.totalAmount > 0 ? Math.min(Math.round((row.paidAmount / row.totalAmount) * 100), 100) : 0,
    budget: null,
    cost: null,
    budgetUsedPct: null,
    agreements: null,
    projectStatus: null,
  }));

  const filteredRecent = useMemo(
    () => recent.filter((item) => matchesStatus(item.status, statusFilter)),
    [recent, statusFilter],
  );

  const recentTx = activity.slice(0, 8);
  const chartData = useMemo(
    () =>
      (series || []).map((point) => ({
        ...point,
        label: formatMonth(point.date),
      })),
    [series],
  );

  const statementRows = activity.filter((ev) => ev.type !== 'maturity' || !ev.upcoming);

  const exportSpec = () => ({
    title: 'Investor Portfolio Statement',
    period: `As of ${formatExportDate(updatedAt)}`,
    generatedAt: formatExportDate(updatedAt),
    reportNo: `INV-STMT-${updatedAt.toISOString().slice(0, 10)}`,
    filters: summary?.investorName ? `Account: ${summary.investorName}` : 'Own portfolio',
    summary: [
      { label: 'Total invested', value: formatBdt(summary?.totalInvested) },
      { label: 'Current value', value: formatBdt(summary?.currentValue) },
      { label: 'Expected return', value: formatBdt(summary?.expectedTotalReturn) },
      { label: 'Profit received', value: formatBdt(summary?.profitEarned) },
      { label: 'Payouts received', value: formatBdt(summary?.payoutsReceived) },
      { label: 'Pending payouts', value: formatBdt(summary?.pendingAmount) },
      { label: 'Agreements', value: String(summary?.totalInvestmentsCount ?? 0) },
    ],
    columns: [
      { key: 'date', header: 'Date', type: 'date' },
      { key: 'type', header: 'Type' },
      { key: 'projectName', header: 'Project' },
      { key: 'reference', header: 'Reference' },
      { key: 'amount', header: 'Amount', type: 'money' },
      { key: 'status', header: 'Status' },
    ],
    sections: [
      {
        title: 'Transactions',
        rows: statementRows.map((ev) => ({
          date: ev.date,
          type: EVENT_META[ev.type]?.label || ev.title || ev.type,
          projectName: ev.projectName,
          reference: ev.referenceNo || ev.agreementRef || '',
          amount: ev.amount,
          status: eventStatus(ev),
        })),
      },
    ],
  });

  const handlePdf = async () => {
    if (!statementRef.current) return;
    setExporting('pdf');
    try {
      await downloadPdfFromElement(statementRef.current, reportFileName('Investor-Portfolio-Statement', 'pdf'));
    } catch (err) {
      console.error('Statement PDF failed:', err);
      setError('The statement PDF could not be prepared. Please try again.');
    } finally {
      setExporting('');
    }
  };

  const handleExcel = async () => {
    setExporting('xlsx');
    try {
      await downloadXlsx(exportSpec());
    } catch (err) {
      console.error('Statement Excel failed:', err);
      setError('The Excel statement could not be prepared. Please try again.');
    } finally {
      setExporting('');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PortfolioCardSkeleton />
        <CardSkeleton count={2} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <AlertCircle className="h-6 w-6" />
        </span>
        <h2 className="mt-4 text-base font-bold text-[#0f3d33]">Dashboard unavailable</h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-500">{error}</p>
        <button
          type="button"
          onClick={() => loadData()}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#0f3d33] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0a2e26]"
        >
          <RefreshCw className="h-4 w-4" />
          Try again
        </button>
      </div>
    );
  }

  const dueLabel = nextDue
    ? nextDue.overdue
      ? `Overdue by ${plural(Math.abs(nextDue.daysLeft), 'day')}`
      : nextDue.daysLeft === 0
        ? 'Due today'
        : `Due in ${plural(nextDue.daysLeft, 'day')}`
    : '';

  return (
    <div className="space-y-6 text-[#0f3d33]">
      {error ? (
        <div className="no-print rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0f3d33] sm:text-[28px]">Portfolio</h1>
          <p className="mt-1 text-sm text-stone-500">
            Capital, returns and payouts on your agreements
            <span className="text-stone-400">
              {' '}
              · updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-[#f6f5f0] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={handlePdf}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-[#f6f5f0] disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5" />
            {exporting === 'pdf' ? 'Preparing PDF' : 'PDF statement'}
          </button>
          <button
            type="button"
            onClick={handleExcel}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f3d33] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0a2e26] disabled:opacity-60"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exporting === 'xlsx' ? 'Preparing Excel' : 'Excel statement'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <QuickAction to="/portal/investor/history" icon={History} title="Investment history" text="Every deposit and payout" />
        <QuickAction to="/portal/investor/investments" icon={Landmark} title="Agreements" text="Terms and return types" />
        <QuickAction to="/portal/investor/payments" icon={Wallet} title="Payout statement" text="Received payments" />
        <QuickAction to="/portal/investor/inbox" icon={Inbox} title="Inbox" text="Message the wealth desk" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Total invested"
          hint={`Across ${plural(summary?.activeProjectsCount ?? 0, 'active project')}`}
        >
          <AmountText amount={summary?.totalInvested} />
        </KpiCard>
        <KpiCard
          label="Agreements"
          hint={`${plural(summary?.activeInvestmentsCount ?? 0, 'active')} of ${summary?.totalInvestmentsCount ?? 0}`}
        >
          {summary?.totalInvestmentsCount ?? 0}
        </KpiCard>
        <KpiCard label="Current value" hint={summary?.roiPercentage != null ? `${summary.roiPercentage}% ROI to date` : 'Agreed book value'}>
          <AmountText amount={summary?.currentValue} />
        </KpiCard>
        <KpiCard label="Expected return" hint="Agreed total at maturity">
          <AmountText amount={summary?.expectedTotalReturn} />
        </KpiCard>
        <KpiCard label="Profit received" hint="Dividends and profit paid to you">
          <AmountText amount={summary?.profitEarned} className="text-2xl font-semibold text-[#0f3d33]" />
        </KpiCard>
        <KpiCard label="Payouts received" hint="All disbursements to date">
          <AmountText amount={summary?.payoutsReceived} />
        </KpiCard>
        <KpiCard
          label="Pending payouts"
          hint={
            summary?.pendingProjectsCount
              ? `Across ${plural(summary.pendingProjectsCount, 'project')}`
              : 'Nothing outstanding'
          }
        >
          <AmountText amount={summary?.pendingAmount} />
        </KpiCard>
        <KpiCard
          label="Next due"
          hint={nextDue ? `${dueLabel} · ${nextDue.projectName}` : 'No upcoming due date'}
        >
          {nextDue ? <AmountText amount={nextDue.dueAmount} /> : '—'}
        </KpiCard>
      </div>

      {nextDue && (
        <section
          className={`flex flex-col gap-4 rounded-2xl border border-stone-200 border-l-4 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between ${
            nextDue.overdue ? 'border-l-rose-500' : 'border-l-amber-400'
          }`}
        >
          <div className="flex items-start gap-4">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                nextDue.overdue ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={nextDue.overdue ? 'overdue' : 'due_soon'} />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Next due</span>
              </div>
              <h3 className="mt-1 text-base font-semibold">{nextDue.projectName}</h3>
              <p className="text-xs text-stone-500">
                Scheduled for <span className="font-semibold text-stone-700">{formatDate(nextDue.dueDate)}</span>
                {dueLabel ? ` · ${dueLabel}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-5 sm:justify-end">
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Amount due</p>
              <AmountText
                amount={nextDue.dueAmount}
                className={`text-xl font-semibold ${nextDue.overdue ? 'text-rose-600' : 'text-[#0f3d33]'}`}
              />
            </div>
            <Link
              to="/portal/investor/payments"
              className="no-print inline-flex items-center gap-1.5 rounded-xl bg-[#0f3d33] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0a2e26]"
            >
              Payments
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Investment timeline"
          subtitle="Capital in, expected value and amounts already received"
          action={
            <Link
              to="/portal/investor/compare"
              className="no-print inline-flex items-center gap-1 text-xs font-semibold text-[#0f3d33] hover:underline"
            >
              Compare in detail
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {chartData.length === 0 ? (
            <EmptyBlock title="No timeline yet" text="The chart appears once an agreement is recorded." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="invInvested" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={FOREST} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={FOREST} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="invExpected" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#c5a44e" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#c5a44e" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="invReceived" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#65a30d" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#65a30d" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e7e5e4" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78716c' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#78716c' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tickFormatter={(v) => (isMasked ? '••' : `${Math.round(Number(v) / 1000)}k`)}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, borderColor: '#e7e5e4', fontSize: 12 }}
                    formatter={(value, name) => [money(value), name]}
                    labelFormatter={(_, pts) => (pts?.[0]?.payload?.date ? formatDate(pts[0].payload.date) : '')}
                  />
                  <Area type="monotone" dataKey="invested" name="Invested" stroke={FOREST} fill="url(#invInvested)" strokeWidth={2} />
                  <Area type="monotone" dataKey="expectedValue" name="Expected value" stroke="#c5a44e" fill="url(#invExpected)" strokeWidth={2} />
                  <Area type="monotone" dataKey="received" name="Received" stroke="#65a30d" fill="url(#invReceived)" strokeWidth={2} connectNulls={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          {horizons.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {horizons.map((h) => (
                <div key={h.key} className="rounded-xl border border-stone-100 bg-[#f6f5f0] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">{h.label}</p>
                  <AmountText amount={h.expectedValue} className="mt-1 block text-lg font-semibold" />
                  <p className="mt-1 text-[11px] text-stone-500">
                    Profit <AmountText amount={h.expectedProfit} className="font-semibold" />
                  </p>
                  <p className="text-[11px] text-stone-400">{formatDate(h.date)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          className="lg:col-span-5"
          title="Allocation by project"
          subtitle="How your capital is spread"
          action={
            <span className="rounded-full bg-[#f6f5f0] px-2.5 py-1 text-[11px] font-semibold text-stone-600">
              {plural(allocation.length, 'project')}
            </span>
          }
        >
          <div className="flex min-h-[240px] items-center justify-center">
            <ProjectDonutChart allocation={allocation} />
          </div>
        </Card>
      </div>

      <Card
        title="Project progress"
        subtitle="Payout progress on your agreements, plus project cost progress where it is available"
        bodyClass="p-0"
      >
        {progressRows.length === 0 ? (
          <EmptyBlock title="No projects yet" text="Progress appears here once you have an agreement." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {progressRows.map((row) => {
              const key = row.projectId || row.projectName;
              const costPct =
                row.budgetUsedPct != null
                  ? Math.min(Math.round(Number(row.budgetUsedPct)), 100)
                  : row.budget > 0 && row.cost != null
                    ? Math.min(Math.round((Number(row.cost) / Number(row.budget)) * 100), 100)
                    : null;
              return (
                <li key={key} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{row.projectName}</p>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {row.agreements != null ? plural(row.agreements, 'agreement') : 'Payout progress'}
                        {row.projectStatus ? ` · ${row.projectStatus}` : ''}
                      </p>
                    </div>
                    {row.invested != null && (
                      <p className="text-xs text-stone-500">
                        Your capital <AmountText amount={row.invested} className="font-semibold text-stone-700" />
                      </p>
                    )}
                  </div>
                  <div className="mt-3 space-y-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-stone-500">
                        <span>Payouts received</span>
                        <span className="font-semibold text-[#0f3d33]">{row.payoutPct || 0}%</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full bg-[#0f3d33] transition-all duration-500"
                          style={{ width: `${row.payoutPct || 0}%` }}
                        />
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-stone-500">
                        <span>
                          Paid <AmountText amount={row.paidAmount} className="font-semibold text-stone-700" />
                        </span>
                        <span>
                          Still due <AmountText amount={row.dueAmount} className="font-semibold text-stone-700" />
                        </span>
                      </div>
                    </div>
                    {costPct != null && (
                      <div>
                        <div className="flex justify-between text-[11px] text-stone-500">
                          <span>Project cost vs budget</span>
                          <span className="font-semibold text-[#0f3d33]">{costPct}%</span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full rounded-full bg-lime-500/80 transition-all duration-500"
                            style={{ width: `${Math.min(costPct, 100)}%`, backgroundColor: costPct > 100 ? '#e11d48' : undefined }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between text-[11px] text-stone-500">
                          <span>
                            Cost <AmountText amount={row.cost} className="font-semibold text-stone-700" />
                          </span>
                          <span>
                            Budget <AmountText amount={row.budget} className="font-semibold text-stone-700" />
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card
        title="Recent transactions"
        subtitle="Deposits, payouts and maturities on your agreements"
        bodyClass="p-0"
        action={
          <Link
            to="/portal/investor/history"
            className="no-print inline-flex items-center gap-1 text-xs font-semibold text-[#0f3d33] hover:underline"
          >
            Full history
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      >
        {recentTx.length === 0 ? (
          <EmptyBlock title="No activity yet" text="Deposits and payouts will show up here." />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#f6f5f0] text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="px-6 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {recentTx.map((ev) => {
                    const meta = EVENT_META[ev.type] || EVENT_META.investment;
                    return (
                      <tr key={ev.key} className="transition hover:bg-[#f6f5f0]/70">
                        <td className="whitespace-nowrap px-6 py-3.5 text-stone-500">{formatDate(ev.date)}</td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.tone}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-[#0f3d33]">{ev.projectName}</td>
                        <td className="px-4 py-3.5 text-stone-500">{ev.referenceNo || ev.agreementRef || '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold">
                          <AmountText amount={ev.amount} className={ev.type === 'payment' ? 'text-emerald-700' : ''} />
                        </td>
                        <td className="whitespace-nowrap px-6 py-3.5 text-right">
                          <StatusChip status={eventStatus(ev)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-stone-100 md:hidden">
              {recentTx.map((ev) => {
                const meta = EVENT_META[ev.type] || EVENT_META.investment;
                return (
                  <li key={ev.key} className="flex items-start gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.tone}`}>
                          {meta.label}
                        </span>
                        <StatusChip status={eventStatus(ev)} />
                      </div>
                      <p className="mt-1.5 truncate text-sm font-semibold">{ev.projectName}</p>
                      <p className="text-[11px] text-stone-500">
                        {formatDate(ev.date)}
                        {ev.referenceNo || ev.agreementRef ? ` · ${ev.referenceNo || ev.agreementRef}` : ''}
                      </p>
                    </div>
                    <AmountText
                      amount={ev.amount}
                      className={`shrink-0 text-sm font-semibold ${ev.type === 'payment' ? 'text-emerald-700' : ''}`}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <Card
        title="Recent agreements"
        subtitle="Your latest investments"
        bodyClass="p-0"
        action={
          <Link
            to="/portal/investor/investments"
            className="no-print inline-flex items-center gap-1 text-xs font-semibold text-[#0f3d33] hover:underline"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      >
        <div className="no-print flex gap-1.5 overflow-x-auto border-b border-stone-100 px-5 py-3.5 sm:px-6">
          {STATUS_FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === key
                  ? 'bg-[#0f3d33] text-white shadow-sm'
                  : 'bg-[#f6f5f0] text-stone-600 hover:bg-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredRecent.length === 0 ? (
          <EmptyBlock title="No matching investments" text="Try a different filter." />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#f6f5f0] text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="px-6 py-3">Date</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Return type</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Due</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredRecent.map((inv) => (
                    <tr key={inv.id} className="transition hover:bg-[#f6f5f0]/70">
                      <td className="whitespace-nowrap px-6 py-3.5 text-stone-500">{formatDate(inv.investmentDate)}</td>
                      <td className="px-4 py-3.5">
                        <Link
                          to={`/portal/investor/investments/${inv.id}`}
                          className="font-semibold text-[#0f3d33] hover:underline"
                        >
                          {inv.projectName}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <ReturnTypeBadge type={inv.investmentType} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold">
                        <AmountText amount={inv.amount} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right text-emerald-700">
                        <AmountText amount={inv.paidAmount} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <AmountText
                          amount={inv.dueAmount}
                          className={inv.dueAmount > 0 ? 'font-semibold text-rose-600' : 'text-stone-400'}
                        />
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        <StatusChip status={inv.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-stone-100 md:hidden">
              {filteredRecent.map((inv) => (
                <li key={inv.id}>
                  <Link to={`/portal/investor/investments/${inv.id}`} className="block space-y-3 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{inv.projectName}</p>
                        <p className="mt-0.5 text-[11px] text-stone-500">{formatDate(inv.investmentDate)}</p>
                      </div>
                      <StatusChip status={inv.status} />
                    </div>
                    <ReturnTypeBadge type={inv.investmentType} />
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <p className="text-stone-400">Amount</p>
                        <AmountText amount={inv.amount} className="text-sm font-semibold" />
                      </div>
                      <div>
                        <p className="text-stone-400">Paid</p>
                        <AmountText amount={inv.paidAmount} className="text-sm font-semibold text-emerald-700" />
                      </div>
                      <div>
                        <p className="text-stone-400">Due</p>
                        <AmountText
                          amount={inv.dueAmount}
                          className={`text-sm font-semibold ${inv.dueAmount > 0 ? 'text-rose-600' : 'text-stone-400'}`}
                        />
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* Hidden A4 statement — off-screen, never display:none, fixed 210mm for PDF capture */}
      <div
        ref={statementRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: '210mm',
          background: '#ffffff',
          color: '#1c1917',
          zIndex: -1,
          pointerEvents: 'none',
        }}
      >
        <header style={{ background: FOREST, color: CREAM, padding: '16px 18px' }}>
          <div style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase' }}>TRIKON HOLDINGS</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>Investor Portfolio Statement</div>
          <div style={{ fontSize: 11, marginTop: 6, opacity: 0.85 }}>
            Generated {formatExportDate(updatedAt)} · Asia/Dhaka
            {summary?.investorName ? ` · ${summary.investorName}` : ''}
          </div>
        </header>
        <section style={{ padding: '16px 18px', background: CREAM }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, fontSize: 11 }}>
            {[
              ['Total invested', formatBdt(summary?.totalInvested)],
              ['Current value', formatBdt(summary?.currentValue)],
              ['Expected return', formatBdt(summary?.expectedTotalReturn)],
              ['Profit received', formatBdt(summary?.profitEarned)],
              ['Payouts received', formatBdt(summary?.payoutsReceived)],
              ['Pending payouts', formatBdt(summary?.pendingAmount)],
              ['Agreements', String(summary?.totalInvestmentsCount ?? 0)],
              ['Next due', nextDue ? `${formatBdt(nextDue.dueAmount)} · ${formatDate(nextDue.dueDate)}` : '—'],
            ].map(([label, value]) => (
              <div key={label} style={{ background: '#fff', border: '1px solid #e7e5e4', borderRadius: 8, padding: '8px 10px' }}>
                <div style={{ color: '#78716c', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 9 }}>{label}</div>
                <div style={{ fontWeight: 700, marginTop: 4, color: FOREST }}>{value}</div>
              </div>
            ))}
          </div>
        </section>
        <section style={{ padding: '14px 18px' }}>
          <h2 style={{ fontSize: 12, fontWeight: 700, color: FOREST, margin: '0 0 8px' }}>Allocation by project</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
            <thead>
              <tr style={{ background: CREAM, textAlign: 'left' }}>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4' }}>Project</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4', textAlign: 'right' }}>Agreements</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4', textAlign: 'right' }}>Share</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4', textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(allocation.length ? allocation : [{ project: 'None recorded', count: 0, percentage: 0, amount: 0 }]).map((row) => (
                <tr key={row.project}>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4' }}>{row.project}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4', textAlign: 'right' }}>{row.count}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4', textAlign: 'right' }}>{row.percentage}%</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4', textAlign: 'right' }}>{formatBdt(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section style={{ padding: '4px 18px 14px' }}>
          <h2 style={{ fontSize: 12, fontWeight: 700, color: FOREST, margin: '0 0 8px' }}>Transactions</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
            <thead>
              <tr style={{ background: CREAM, textAlign: 'left' }}>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4' }}>Date</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4' }}>Type</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4' }}>Project</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4' }}>Reference</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '6px 8px', borderBottom: '1px solid #e7e5e4', textAlign: 'right' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {(statementRows.length ? statementRows : [{ key: 'empty', date: '', type: '', projectName: 'No transactions', amount: 0, status: '' }]).map((ev) => (
                <tr key={ev.key || `${ev.date}-${ev.projectName}`}>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4' }}>{ev.date ? formatDate(ev.date) : '—'}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4' }}>{EVENT_META[ev.type]?.label || ev.title || ev.type || '—'}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4' }}>{ev.projectName}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4' }}>{ev.referenceNo || ev.agreementRef || '—'}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4', textAlign: 'right' }}>{formatBdt(ev.amount)}</td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f5f5f4', textAlign: 'right' }}>{eventStatus(ev)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <footer style={{ padding: '10px 18px 16px', fontSize: 9, color: '#78716c' }}>
          TRIKON HOLDINGS · Confidential investor statement · Figures are in Bangladeshi Taka (BDT)
        </footer>
      </div>
    </div>
  );
};

export default PortalInvestorDashboard;
