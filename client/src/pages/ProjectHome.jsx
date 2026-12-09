// Projects home — one place to scan every project's budget, spend, collections
// and what needs attention. Figures come from GET /api/projects/tracking/summary
// (which reuses Project P&L totals).
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  LayoutGrid,
  List,
  Plus,
  Search,
  Scale,
  Wallet,
  Landmark,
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

const CATEGORIES = [
  { key: 'all', label: 'All types' },
  { key: 'Building', label: 'Building' },
  { key: 'Land', label: 'Land' },
];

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

function StatusPill({ status }) {
  const label = status || 'Active';
  const cls = STATUS_PILL[label] || 'bg-stone-100 text-slate-700 ring-1 ring-stone-200';
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{label}</span>
  );
}

function ProgressBar({ pct, over }) {
  const value = Number(pct) || 0;
  const width = Math.min(100, Math.max(0, value));
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
        <div
          className={`h-full rounded-full ${over ? 'bg-rose-500' : 'bg-forest'}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className={`mt-1 text-[11px] tabular-nums ${over ? 'text-rose-600' : 'text-slate-400'}`}>
        {value.toLocaleString('en-BD', { maximumFractionDigits: 1 })}% of budget used
      </p>
    </div>
  );
}

function matchesChip(row, chip) {
  const status = String(row.status || '');
  if (chip === 'all') return true;
  if (chip === 'active') return status === 'Active';
  if (chip === 'complete') return status === 'Complete' || status === 'Completed';
  if (chip === 'attention') return (row.attention || []).length > 0;
  if (chip === 'overBudget') return (row.attention || []).some((a) => a.key === 'overBudget');
  if (chip === 'overdue') return (row.attention || []).some((a) => a.key === 'overdue') || row.overdueInstallments > 0;
  return true;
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
      const hay = `${row.name || ''} ${row.code || ''} ${row.location || ''} ${row.status || ''} ${row.category || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, chip, category, search]);

  const totals = data?.totals || {};
  const openProject = (id) => navigate(`/project-module/projects/${id}`);

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Project' }, { label: 'Projects' }]}
        title="Projects"
        subtitle="Building projects and land (জমিজমা) in one list. Open a project for its cost, sales and full money record."
      >
        <button type="button" className={btnPrimary} onClick={() => navigate('/project-module/projects/new')}>
          <Plus className="size-4" />
          New project
        </button>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard label="Cost to build" value={loading ? '—' : money(totals.cost)} hint="Matches Project P&L" icon={Scale} tone="forest" loading={loading} />
        <KpiCard label="Collected" value={loading ? '—' : money(totals.collected)} hint={`Revenue ${loading ? '—' : money(totals.revenue)}`} icon={Wallet} tone="lime" loading={loading} />
        <KpiCard
          label="Overdue installments"
          value={loading ? '—' : Number(totals.overdueInstallments || 0).toLocaleString('en-BD')}
          hint={totals.overdueAmount ? money(totals.overdueAmount) : 'Nothing overdue'}
          icon={AlertTriangle}
          tone="amber"
          loading={loading}
        />
        <KpiCard
          label="Needs attention"
          value={loading ? '—' : Number(totals.needsAttention || 0).toLocaleString('en-BD')}
          hint="Overdue, over budget or pending approvals"
          icon={AlertTriangle}
          tone="amber"
          loading={loading}
        />
        <KpiCard
          label="Units sold / available"
          value={loading ? '—' : `${Number(totals.unitsSold || 0).toLocaleString('en-BD')} / ${Number(totals.unitsAvailable || 0).toLocaleString('en-BD')}`}
          hint={`Pending requisitions ${Number(totals.pendingRequisitions || 0).toLocaleString('en-BD')}`}
          icon={Landmark}
          tone="slate"
          loading={loading}
        />
      </div>

      <div className={`${cardClass} p-3 sm:p-4`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CHIPS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setChip(c.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  chip === c.key
                    ? 'bg-forest text-lime-200'
                    : 'bg-stone-100 text-slate-600 hover:bg-stone-200'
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
              <button
                type="button"
                aria-label="Card view"
                onClick={() => setView('cards')}
                className={`rounded-md p-1.5 ${view === 'cards' ? 'bg-forest text-lime-200' : 'text-slate-500 hover:bg-stone-50'}`}
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Table view"
                onClick={() => setView('table')}
                className={`rounded-md p-1.5 ${view === 'table' ? 'bg-forest text-lime-200' : 'text-slate-500 hover:bg-stone-50'}`}
              >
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
            title={data?.projects?.length ? 'No projects match these filters' : 'No projects yet'}
            text={data?.projects?.length
              ? 'Try another chip or clear the search to see every project.'
              : 'Add a project to start tracking budget, spend, sales and requisitions in one place.'}
            actionLabel={data?.projects?.length ? undefined : 'New project'}
            onAction={data?.projects?.length ? undefined : () => navigate('/project-module/projects/new')}
            resetLabel={data?.projects?.length ? 'Clear filters' : undefined}
            onReset={data?.projects?.length ? () => { setChip('all'); setCategory('all'); setSearch(''); } : undefined}
          />
        </div>
      ) : view === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => openProject(row.id)}
              className={`${cardClass} p-5 text-left transition-shadow hover:shadow-[0_8px_24px_rgba(15,61,51,0.08)]`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-slate-900">{row.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {row.code}
                    {row.location ? ` · ${row.location}` : ''}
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
              <div className="mt-4">
                <ProgressBar pct={row.budgetUsedPct} over={(row.attention || []).some((a) => a.key === 'overBudget')} />
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Budget / spent</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-slate-800">{money(row.budget)} / {money(row.cost)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Revenue / collected</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-slate-800">{money(row.revenue)} / {money(row.collected)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Due installments</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-slate-800">
                    {money(row.installmentDue)}
                    {row.overdueInstallments ? ` · ${row.overdueInstallments} overdue` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Units sold / available</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-slate-800">
                    {Number(row.units?.sold || 0)} / {Number(row.units?.available || 0)}
                    {row.pendingRequisitions ? ` · ${row.pendingRequisitions} pending req.` : ''}
                  </dd>
                </div>
              </dl>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className={`${cardClass} hidden overflow-x-auto md:block`}>
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Budget / spent</th>
                  <th className="px-4 py-3 text-right">Revenue / collected</th>
                  <th className="px-4 py-3 text-right">Due installments</th>
                  <th className="px-4 py-3 text-right">Units</th>
                  <th className="px-4 py-3 text-right">Pending req.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => openProject(row.id)}
                    className="cursor-pointer border-b border-stone-100 last:border-0 hover:bg-stone-50/80"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.name}</p>
                      <p className="text-xs text-slate-500">{row.code}{row.location ? ` · ${row.location}` : ''}</p>
                      {(row.attention || []).length > 0 && (
                        <p className="mt-1 text-[11px] text-rose-600">{row.attention.map((a) => a.label).join(' · ')}</p>
                      )}
                      <div className="mt-2 max-w-[180px]">
                        <ProgressBar pct={row.budgetUsedPct} over={(row.attention || []).some((a) => a.key === 'overBudget')} />
                      </div>
                    </td>
                    <td className="px-4 py-3"><CategoryPill category={row.category} /></td>
                    <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(row.budget)}<br /><span className="text-slate-500">{money(row.cost)}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(row.revenue)}<br /><span className="text-slate-500">{money(row.collected)}</span></td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {money(row.installmentDue)}
                      {row.overdueInstallments ? <p className="text-[11px] text-rose-600">{row.overdueInstallments} overdue</p> : null}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{Number(row.units?.sold || 0)} / {Number(row.units?.available || 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{Number(row.pendingRequisitions || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {rows.map((row) => (
              <button key={row.id} type="button" onClick={() => openProject(row.id)} className={`${cardClass} p-4 text-left`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{row.name}</p>
                    <p className="text-xs text-slate-500">{row.code}</p>
                  </div>
                  <StatusPill status={row.status} />
                </div>
                <div className="mt-3"><ProgressBar pct={row.budgetUsedPct} over={(row.attention || []).some((a) => a.key === 'overBudget')} /></div>
                <p className="mt-3 text-sm tabular-nums text-slate-700">Spent {money(row.cost)} of {money(row.budget)}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}
