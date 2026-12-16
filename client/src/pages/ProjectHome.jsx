// Projects — land deals and buildings in one list.
// Money figures come from GET /api/projects/tracking/summary, which uses Project P&L.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  HandCoins,
  Landmark,
  LayoutGrid,
  List,
  Plus,
  Scale,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getProjectsTrackingSummary } from '../api/project';
import {
  EmptyState,
  ErrorBanner,
  KpiCard,
  PageHeader,
  PageShell,
  TableSkeleton,
  btnPrimary,
  cardClass,
  inputClass,
} from '../components/inventory/AdjustmentKit';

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
];

const STATUS_PILL = {
  Active: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Complete: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Completed: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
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
  if (chip === 'active') return status === 'Active';
  if (chip === 'complete') return status === 'Complete' || status === 'Completed';
  if (chip === 'attention') return (row.attention || []).length > 0;
  if (chip === 'overBudget') return (row.attention || []).some((a) => a.key === 'overBudget');
  if (chip === 'overdue') {
    return Number(row.overdueAmount) > 0 || (row.attention || []).some((a) => a.key === 'overdue' || a.key === 'sellerOverdue');
  }
  return true;
}

function Fact({ label, value, warn }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className={`mt-0.5 font-medium tabular-nums ${warn ? 'text-rose-700' : 'text-slate-800'}`}>{value}</dd>
    </div>
  );
}

function ProjectCard({ row, onOpen }) {
  const land = row.category === 'Land';
  const payLate = row.nextPayDate && row.stillOwed > 0 && row.nextPayDate < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  return (
    <button
      type="button"
      onClick={() => onOpen(row.id)}
      className={`${cardClass} p-5 text-left transition-shadow hover:shadow-[0_8px_24px_rgba(15,61,51,0.08)]`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-slate-900">{row.name}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {[row.code, land ? row.areaLabel : null, row.location].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <CategoryPill category={row.category} />
          <StatusPill status={row.status} />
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
          <Fact label="Sales received" value={`${money(row.collected)}`} />
          <Fact
            label="Flats sold / available"
            value={`${count(row.units?.sold)} / ${count(row.units?.available)}`}
          />
          <Fact
            label={row.result < 0 ? 'Loss' : 'Profit'}
            value={money(Math.abs(row.result || 0))}
            warn={row.result < 0}
          />
        </dl>
      )}

      {land && (
        <p className={`mt-3 text-xs ${row.result < 0 ? 'text-rose-700' : 'text-slate-500'}`}>
          {row.costInBuilding
            ? `This land’s cost is included in ${row.countedInBuilding?.name || 'the building'}. Company total counts it once.`
            : row.result < 0
              ? `Loss ${money(Math.abs(row.result))} · sale price minus total invested`
              : `Profit ${money(row.result || 0)} · sale price minus total invested`}
        </p>
      )}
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
    </button>
  );
}

export default function ProjectHome() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chip, setChip] = useState('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('cards');

  const load = () => {
    setLoading(true);
    setError('');
    getProjectsTrackingSummary()
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Unable to load projects.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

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

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Total invested" value={loading ? '—' : money(totals.invested)} hint="Money already paid · matches P&L" icon={Scale} tone="forest" loading={loading} />
        <KpiCard label="Sales received" value={loading ? '—' : money(totals.salesReceived)} hint={loading ? '' : `Sale price ${money(totals.salesValue)}`} icon={Wallet} tone="lime" loading={loading} />
        <KpiCard label="Upcoming collections" value={loading ? '—' : money(totals.upcomingCollections)} hint="Customers, next 30 days" icon={CalendarClock} tone="slate" loading={loading} />
        <KpiCard label="Overdue amount" value={loading ? '—' : money(totals.overdueAmount)} hint="Customer money past its date" icon={AlertTriangle} tone="amber" loading={loading} />
        <KpiCard
          label="Land sold / available"
          value={loading ? '—' : `${count(totals.landSold)} / ${count(totals.landAvailable)}`}
          hint={totals.landPartSold ? `${count(totals.landPartSold)} partly sold, still counted as available` : 'Whole land deals'}
          icon={Landmark}
          tone="slate"
          loading={loading}
        />
        <KpiCard
          label="Flats sold / available"
          value={loading ? '—' : `${count(totals.flatsSold)} / ${count(totals.flatsAvailable)}`}
          hint={totals.flatsBooked ? `${count(totals.flatsBooked)} booked` : 'From flats & plots'}
          icon={Building2}
          tone="slate"
          loading={loading}
        />
        <KpiCard label="Profit" value={loading ? '—' : money(totals.profitAmount)} hint="Sale price above total invested" icon={TrendingUp} tone="forest" loading={loading} />
        <KpiCard label="Loss" value={loading ? '—' : money(totals.lossAmount)} hint="Total invested above the sale price" icon={TrendingDown} tone="rose" loading={loading} />
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Total invested is money already paid, and it matches Project P&L. Sales received is cash from buyers. Profit is the sale price minus total invested; loss is the shortfall when the cost is higher. A building on our own land shows that land’s cost, and the total above counts it once.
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
                onClick={() => setChip(c.key)}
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
                  onClick={() => setCategory(c.key)}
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
            onReset={data?.projects?.length ? () => { setChip('all'); setCategory('all'); setSearch(''); } : undefined}
          />
        </div>
      ) : view === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => <ProjectCard key={row.id} row={row} onOpen={openProject} />)}
        </div>
      ) : (
        <div className={`${cardClass} overflow-x-auto`}>
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Total invested</th>
                <th className="px-4 py-3 text-right">Sales received</th>
                <th className="px-4 py-3 text-right">Still owed / overdue</th>
                <th className="px-4 py-3 text-right">Profit / loss</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} onClick={() => openProject(row.id)} className="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50/80">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.name}</p>
                    <p className="text-xs text-slate-500">
                      {[row.code, row.category === 'Land' ? row.areaLabel : row.linkedLand?.name, row.location].filter(Boolean).join(' · ')}
                    </p>
                  </td>
                  <td className="px-4 py-3"><CategoryPill category={row.category} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(row.invested)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(row.collected)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {row.category === 'Land' ? money(row.stillOwed) : money(row.overdueAmount)}
                    {row.nextPayDate && row.category === 'Land' ? <p className="text-[11px] text-slate-500">{fmtDate(row.nextPayDate)}</p> : null}
                  </td>
                  <td className={`px-4 py-3 text-right tabular-nums ${row.result < 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                    {row.result < 0 ? `Loss ${money(Math.abs(row.result))}` : money(row.result || 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
