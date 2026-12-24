// Projects — land deals and buildings in one list.
// Money figures come from GET /api/projects/tracking/summary, which uses Project P&L.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Eye,
  HandCoins,
  Landmark,
  LayoutGrid,
  List,
  Plus,
  Scale,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getProjectsTrackingSummary } from '../api/project';
import {
  EmptyState,
  ErrorBanner,
  PageHeader,
  PageShell,
  TableSkeleton,
  Toast,
  btnPrimary,
  cardClass,
  inputClass,
  useToast,
} from '../components/inventory/AdjustmentKit';
import DeleteProjectModal from '../components/DeleteProjectModal';
import KpiLink, { MiniBar, MiniRing, KPI_TONE } from '../components/KpiLink';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const count = (v) => Number(v || 0).toLocaleString('en-BD');

function fmtDate(v) {
  const s = String(v || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

const CATEGORIES = [
  { key: 'all', label: 'All types' },
  { key: 'Building', label: 'Building' },
  { key: 'Land', label: 'Land' },
];

const CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'attention', label: 'Needs attention' },
  { key: 'overBudget', label: 'Over budget' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'complete', label: 'Complete' },
  { key: 'profit', label: 'In profit' },
  { key: 'loss', label: 'At a loss' },
  { key: 'unsold', label: 'Unsold' },
];

const STATUS_PILL = {
  Active: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Complete: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Completed: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'Work finished': 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'Selling finished': 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'On Proposed': 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  Inactive: 'bg-stone-100 text-slate-600 ring-1 ring-stone-200',
};

function CategoryPill({ category }) {
  const land = category === 'Land';
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
      land ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-petrol-50 text-petrol-700 ring-1 ring-petrol-100'
    }`}>
      {land ? 'Land' : 'Building'}
    </span>
  );
}

function StatusPill({ status }) {
  const label = status || 'Active';
  const cls = STATUS_PILL[label] || 'bg-stone-100 text-slate-700 ring-1 ring-stone-200';
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{label}</span>;
}

function matchesChip(row, chip) {
  const status = String(row.status || '');
  if (chip === 'all') return true;
  if (chip === 'active') return status === 'Active' || status === 'Work finished' || status === 'Selling finished';
  if (chip === 'complete') return status === 'Complete' || status === 'Completed';
  if (chip === 'attention') return (row.attention || []).length > 0;
  if (chip === 'overBudget') return (row.attention || []).some((a) => a.key === 'overBudget');
  if (chip === 'overdue') {
    return Number(row.overdueAmount) > 0 || (row.attention || []).some((a) => a.key === 'overdue' || a.key === 'sellerOverdue');
  }
  if (chip === 'profit') return row.outcome === 'sold-profit' || row.partialTone === 'profit';
  if (chip === 'loss') return row.outcome === 'sold-loss' || row.partialTone === 'loss';
  if (chip === 'unsold') return row.outcome === 'unsold' || row.outcome === 'partial' || Number(row.unsoldInvestment) > 0;
  return true;
}

function resultCopy(row) {
  if (row.costInBuilding) {
    return {
      text: `This land’s cost is included in ${row.countedInBuilding?.name || 'the building'}. Company total counts it once.`,
      tone: 'text-slate-500',
    };
  }
  if (row.outcome === 'sold-profit') {
    return { text: `Profit ${money(row.profitAmount)}`, tone: 'text-emerald-800' };
  }
  if (row.outcome === 'sold-loss') {
    return { text: `Loss ${money(row.lossAmount)}`, tone: 'text-rose-700' };
  }
  if (row.outcome === 'sold-even') {
    return { text: 'Sold · the sale price matches the cost', tone: 'text-slate-500' };
  }
  if (row.outcome === 'partial') {
    const bit = row.partialTone === 'profit'
      ? `Sold part is a profit of ${money(row.profitAmount)}. `
      : row.partialTone === 'loss'
        ? `Sold part is a loss of ${money(row.lossAmount)}. `
        : '';
    return {
      text: `${bit}Sell the rest for at least ${money(row.breakEven)} to make a profit.`,
      tone: 'text-slate-600',
    };
  }
  return { text: `Sell above ${money(row.breakEven ?? row.invested)} to make a profit`, tone: 'text-slate-600' };
}

function Fact({ label, value, warn }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className={`mt-0.5 font-medium tabular-nums ${warn ? 'text-rose-700' : 'text-slate-800'}`}>{value}</dd>
    </div>
  );
}

const viewBtnClass =
  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-petrol-200 bg-white px-2.5 text-xs font-semibold text-petrol-700 transition-all duration-150 hover:border-petrol-500 hover:bg-petrol-50 hover:text-petrol-800 hover:shadow-sm';
const deleteBtnClass =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-stone-200 bg-white text-slate-400 transition-all duration-150 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 hover:shadow-sm';

function ProjectRowActions({ row, onView, onDelete }) {
  return (
    <div
      className="flex items-center gap-1.5"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        title="View project"
        aria-label={`View project ${row.name}`}
        onClick={(e) => { e.stopPropagation(); onView(row.id); }}
        className={viewBtnClass}
      >
        <Eye className="size-3.5" />
        View
      </button>
      <button
        type="button"
        title="Delete project"
        aria-label={`Delete ${row.name}`}
        onClick={(e) => { e.stopPropagation(); onDelete(row); }}
        className={deleteBtnClass}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

function ProjectCard({ row, onOpen, onDelete }) {
  const land = row.category === 'Land';
  const payLate = row.nextPayDate && row.stillOwed > 0 && row.nextPayDate < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(row.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(row.id); } }}
      className={`${cardClass} cursor-pointer p-5 text-left transition-all duration-150 hover:border-petrol-200 hover:shadow-[0_8px_24px_rgba(15,61,51,0.08)]`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-base font-semibold text-slate-900 sm:truncate">{row.name}</p>
          <p className="mt-0.5 text-xs text-slate-500 sm:truncate">
            {[row.code, land ? row.areaLabel : null, row.location].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 sm:items-start sm:justify-end">
          <div className="flex flex-wrap items-center gap-1 sm:flex-col sm:items-end">
            <CategoryPill category={row.category} />
            <StatusPill status={row.status} />
          </div>
          <ProjectRowActions row={row} onView={onOpen} onDelete={onDelete} />
        </div>
      </div>

      {(row.attention || []).length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {row.attention.map((flag) => (
            <span key={flag.key} className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">
              <AlertTriangle className="size-3" />
              {flag.label}
            </span>
          ))}
        </div>
      )}

      {land ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Fact label="Bought for" value={row.purchasePrice ? money(row.purchasePrice) : '—'} />
          <Fact label="Paid to seller" value={money(row.paidToSeller)} />
          <Fact label="Still owed" value={money(row.stillOwed)} warn={row.stillOwed > 0 && payLate} />
          <Fact
            label="Next payment"
            value={row.nextPayDate ? fmtDate(row.nextPayDate) : (row.stillOwed > 0 ? 'No date yet' : 'Nothing due')}
            warn={payLate}
          />
          <Fact label="Sale status" value={row.soldStatus || 'Not sold'} />
          <Fact label="Investor funding" value={money(row.investorReceived ?? row.investorFunding ?? row.funds)} />
          <Fact label="Sales received" value={money(row.collected)} />
        </dl>
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Land</dt>
            <dd className="mt-0.5 text-sm text-slate-800">
              {row.landSource === 'customer_land'
                ? `Customer’s land${row.landownerName ? ` · ${row.landownerName}` : ''}`
                : row.linkedLand
                  ? `${row.linkedLand.name}${row.linkedLand.code ? ` (${row.linkedLand.code})` : ''}`
                  : 'Not linked yet'}
            </dd>
          </div>
          <Fact label="Floors" value={row.floors ? count(row.floors) : '—'} />
          <Fact
            label="Parking"
            value={row.parkingSpaces ? `${count(row.parkingSpaces)} spaces` : (row.parkingNote || '—')}
          />
          <Fact
            label="Total invested"
            value={money(row.invested)}
          />
          <Fact
            label="Investor funding"
            value={money(row.investorReceived ?? row.investorFunding ?? row.funds)}
          />
          <Fact label="Sales received" value={`${money(row.collected)}`} />
          <Fact
            label="Flats sold / available"
            value={`${count(row.units?.sold)} / ${count(row.units?.available)}`}
          />
        </dl>
      )}

      <p className={`mt-3 text-xs ${resultCopy(row).tone}`}>{resultCopy(row).text}</p>
      {!land && row.linkedLandCost > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          Includes {money(row.linkedLandCost)} already paid for the land. Not added again in the company total.
        </p>
      )}
      {!land && row.budget > 0 && (
        <p className="mt-1 text-[11px] tabular-nums text-slate-400">
          Budget {money(row.budget)}
          {row.totalUnits ? ` · ${count(row.totalUnits)} flats planned` : ''}
        </p>
      )}
    </div>
  );
}

export default function ProjectHome() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [toast, setToast] = useToast();
  const [pendingDelete, setPendingDelete] = useState(null);
  const category = params.get('type') === 'Land' || params.get('type') === 'Building' ? params.get('type') : 'all';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chip, setChip] = useState(() => {
    const r = params.get('result');
    return r === 'profit' || r === 'loss' || r === 'unsold' ? r : 'all';
  });
  const [search, setSearch] = useState('');
  const [view, setView] = useState('cards');

  const setType = (type) => {
    const next = new URLSearchParams(params);
    if (!type || type === 'all') next.delete('type');
    else next.set('type', type);
    setParams(next, { replace: true });
  };
  const chooseChip = (key) => {
    setChip(key);
    const next = new URLSearchParams(params);
    if (key === 'profit' || key === 'loss' || key === 'unsold') next.set('result', key);
    else next.delete('result');
    setParams(next, { replace: true });
  };

  const load = () => {
    setLoading(true);
    setError('');
    getProjectsTrackingSummary()
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Unable to load projects.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const message = location.state?.toast;
    if (!message) return;
    setToast({ type: 'ok', message });
    navigate(location.pathname + location.search, { replace: true, state: {} });
  }, [location.state, location.pathname, location.search, navigate, setToast]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.projects || []).filter((row) => {
      if (!matchesChip(row, chip)) return false;
      if (category !== 'all' && (row.category || 'Building') !== category) return false;
      if (!q) return true;
      const hay = `${row.name || ''} ${row.code || ''} ${row.location || ''} ${row.sellerName || ''} ${row.landownerName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, chip, category, search]);

  const totals = data?.totals || {};
  const openProject = (id) => navigate(`/project-module/projects/${id}`);
  const payments = data?.upcomingPayments || [];

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Project' }, { label: 'Projects' }]}
        title="Projects"
        subtitle="Land we buy and buildings we put up. The numbers match Project P&L."
      >
        <button type="button" className={btnPrimary} onClick={() => navigate('/project-module/projects/new')}>
          <Plus className="size-4" />
          New project
        </button>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <KpiLink
          to="/project-module/project-financials"
          label="Total invested"
          value={loading ? '—' : money(totals.invested)}
          hint="Money already paid · matches P&L"
          icon={Scale}
          tone="forest"
          loading={loading}
          bar={<MiniBar value={Number(totals.invested) - Number(totals.unsoldInvestment || 0)} total={totals.invested} color={KPI_TONE.forest.bar} />}
        />
        <KpiLink
          to="/project-module/project-financials"
          label="Investor funding"
          value={loading ? '—' : money(totals.investorReceived ?? totals.investorFunding ?? totals.funds)}
          hint={loading ? '' : `Committed ${money(totals.investorCommitted ?? totals.investorReceived ?? totals.funds)}`}
          icon={Landmark}
          tone="lime"
          loading={loading}
          bar={<MiniBar value={totals.investorReceived ?? totals.funds} total={totals.investorCommitted ?? totals.investorReceived ?? totals.funds} color={KPI_TONE.lime.bar} />}
        />
        <KpiLink
          to="/sell"
          label="Sales received"
          value={loading ? '—' : money(totals.salesReceived)}
          hint={loading ? '' : `Sale price ${money(totals.salesValue)}`}
          icon={Wallet}
          tone="lime"
          loading={loading}
          bar={<MiniBar value={totals.salesReceived} total={totals.salesValue} color={KPI_TONE.lime.bar} />}
        />
        <KpiLink
          to="/inventory-module/installment-report?status=Upcoming"
          label="Upcoming collections"
          value={loading ? '—' : money(totals.upcomingCollections)}
          hint="Customers, next 30 days"
          icon={CalendarClock}
          tone="slate"
          loading={loading}
          bar={<MiniBar value={totals.upcomingCollections} total={Number(totals.upcomingCollections || 0) + Number(totals.overdueAmount || 0)} color={KPI_TONE.slate.bar} />}
        />
        <KpiLink
          to="/inventory-module/installment-report?status=Overdue"
          label="Overdue amount"
          value={loading ? '—' : money(totals.overdueAmount)}
          hint="Customer money past its date"
          icon={AlertTriangle}
          tone="amber"
          loading={loading}
          bar={<MiniBar value={totals.overdueAmount} total={Number(totals.upcomingCollections || 0) + Number(totals.overdueAmount || 0)} color={KPI_TONE.amber.bar} />}
        />
        <KpiLink
          label="Land sold / available"
          value={loading ? '—' : `${count(totals.landSold)} / ${count(totals.landAvailable)}`}
          hint={totals.landPartSold ? `${count(totals.landPartSold)} partly sold` : 'Whole land deals'}
          icon={Landmark}
          tone="slate"
          loading={loading}
          onClick={() => setType('Land')}
          ring={<MiniRing value={totals.landSold} total={Number(totals.landSold || 0) + Number(totals.landAvailable || 0)} color={KPI_TONE.forest.bar} />}
        />
        <KpiLink
          to="/inventory-module/flat"
          label="Flats sold / available"
          value={loading ? '—' : `${count(totals.flatsSold)} / ${count(totals.flatsAvailable)}`}
          hint={totals.flatsBooked ? `${count(totals.flatsBooked)} booked` : 'From flats & plots'}
          icon={Building2}
          tone="slate"
          loading={loading}
          ring={<MiniRing value={totals.flatsSold} total={Number(totals.flatsSold || 0) + Number(totals.flatsAvailable || 0) + Number(totals.flatsBooked || 0)} color={KPI_TONE.lime.bar} />}
        />
        <KpiLink
          label="Profit / loss"
          value={loading ? '—' : money(totals.realisedNet)}
          hint={loading ? '' : `Profit ${money(totals.profitAmount)} · loss ${money(totals.lossAmount)} · sold only`}
          icon={Number(totals.realisedNet) < 0 ? TrendingDown : TrendingUp}
          tone={Number(totals.realisedNet) < 0 ? 'rose' : 'forest'}
          loading={loading}
          onClick={() => chooseChip(Number(totals.realisedNet) < 0 ? 'loss' : 'profit')}
          bar={<MiniBar value={Math.abs(Number(totals.realisedNet) || 0)} total={Number(totals.profitAmount || 0) + Number(totals.lossAmount || 0)} color={Number(totals.realisedNet) < 0 ? KPI_TONE.rose.bar : KPI_TONE.forest.bar} />}
        />
        <KpiLink
          label="Unsold investment"
          value={loading ? '—' : money(totals.unsoldInvestment)}
          hint="Sell above this to make a profit"
          icon={Landmark}
          tone="amber"
          loading={loading}
          onClick={() => chooseChip('unsold')}
          bar={<MiniBar value={totals.unsoldInvestment} total={totals.invested} color={KPI_TONE.amber.bar} />}
        />
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Total invested is money already paid on land, materials, labour and other project costs, and it matches Project P&L. Investor funding is capital received from investors on each project. Profit and loss count only what is already sold: the sale price of that part, minus its share of the cost. Unsold land and unsold flats are not a loss. Unsold investment is the money still waiting for a sale — sell above it to make a profit. A part sale uses the land area, or an equal share of the cost per flat. A building on our own land includes that land’s cost once.
      </p>

      {payments.length > 0 && (
        <div className={`${cardClass} p-4`}>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <HandCoins className="size-4 text-petrol-700" />
            Payments still to make to sellers
          </div>
          <ul className="mt-3 divide-y divide-stone-100">
            {payments.map((p) => (
              <li key={`${p.installmentId}-${p.dueDate}`}>
                <button type="button" onClick={() => openProject(p.projectId)} className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm hover:text-petrol-800">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-800">{p.projectName}</span>
                    <span className="text-slate-500"> {p.code}{p.seller ? ` · ${p.seller}` : ''}</span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${p.overdue ? 'text-rose-700' : 'text-slate-700'}`}>
                    {fmtDate(p.dueDate)} · {money(p.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={`${cardClass} p-3 sm:p-4`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CHIPS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => chooseChip(c.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  chip === c.key ? 'bg-forest text-lime-200' : 'bg-stone-100 text-slate-600 hover:bg-stone-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setType(c.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    category === c.key ? 'bg-forest text-white' : 'text-slate-600 hover:bg-stone-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputClass} w-full pl-8`}
                placeholder="Search name, code or location"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
              <button type="button" aria-label="Card view" onClick={() => setView('cards')} className={`rounded-md p-1.5 ${view === 'cards' ? 'bg-forest text-lime-200' : 'text-slate-500 hover:bg-stone-50'}`}>
                <LayoutGrid className="size-4" />
              </button>
              <button type="button" aria-label="Table view" onClick={() => setView('table')} className={`rounded-md p-1.5 ${view === 'table' ? 'bg-forest text-lime-200' : 'text-slate-500 hover:bg-stone-50'}`}>
                <List className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={cardClass}><TableSkeleton rows={4} /></div>
      ) : !rows.length ? (
        <div className={cardClass}>
          <EmptyState
            icon={Building2}
            title={data?.projects?.length ? 'Nothing matches these filters' : 'No projects yet'}
            text={data?.projects?.length
              ? 'Clear the filters to see every land and building.'
              : 'Add a land you bought, or a building you are putting up.'}
            actionLabel={data?.projects?.length ? undefined : 'New project'}
            onAction={data?.projects?.length ? undefined : () => navigate('/project-module/projects/new')}
            resetLabel={data?.projects?.length ? 'Clear filters' : undefined}
            onReset={data?.projects?.length ? () => { chooseChip('all'); setType('all'); setSearch(''); } : undefined}
          />
        </div>
      ) : view === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <ProjectCard key={row.id} row={row} onOpen={openProject} onDelete={setPendingDelete} />
          ))}
        </div>
      ) : (
        <div className={`${cardClass} overflow-x-auto`}>
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Total invested</th>
                <th className="px-4 py-3 text-right">Investor funding</th>
                <th className="px-4 py-3 text-right">Sales received</th>
                <th className="px-4 py-3 text-right">Still owed / overdue</th>
                  <th className="px-4 py-3 text-right">Result</th>
                  <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} onClick={() => openProject(row.id)} className="cursor-pointer border-b border-stone-100 last:border-0 transition-colors duration-150 hover:bg-petrol-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.name}</p>
                    <p className="text-xs text-slate-500">
                      {[row.code, row.category === 'Land' ? row.areaLabel : row.linkedLand?.name, row.location].filter(Boolean).join(' · ')}
                    </p>
                  </td>
                  <td className="px-4 py-3"><CategoryPill category={row.category} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(row.invested)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(row.investorReceived ?? row.investorFunding ?? row.funds)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(row.collected)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {row.category === 'Land' ? money(row.stillOwed) : money(row.overdueAmount)}
                    {row.nextPayDate && row.category === 'Land' ? <p className="text-[11px] text-slate-500">{fmtDate(row.nextPayDate)}</p> : null}
                  </td>
                  <td className={`px-4 py-3 text-right text-xs ${resultCopy(row).tone}`}>{resultCopy(row).text}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end">
                      <ProjectRowActions row={row} onView={openProject} onDelete={setPendingDelete} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DeleteProjectModal
        project={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={(result) => {
          setPendingDelete(null);
          setToast({ type: 'ok', message: `${result?.name || 'Project'} deleted.` });
          load();
        }}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
