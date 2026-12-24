// client/src/pages/ProjectFinancials.jsx
// Project P&L (/project-module/project-financials): one page per project that
// pulls every project-linked record in the ERP together — funds in, cost to
// build (material, contractor, labour, field cash, other), revenue earned and
// collections — so profit or loss reads in one line. All figures come from
// GET /api/projects/:id/financials and /api/projects/financials/overview
// (server/utils/projectFinancials.js documents what is counted where).
// Light theme in the dashboard colours (forest / lime / cream, white cards).
// The "Detailed costing" tab (?view=costing) is ProjectCostingView.jsx.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  ChevronRight,
  Download,
  Hammer,
  Layers,
  PiggyBank,
  Plus,
  Printer,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../api/axios';
import Topbar from '../components/Topbar';
import { Skeleton } from '../components/dashboard/DashboardKit';
import { currentStaffUser } from '../components/dashboard/dashboardUtils';
import { canOpenLink } from '../config/permissions';
import ProjectCostingView from './ProjectCostingView';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const number = (v) => Number(v || 0).toLocaleString('en-BD');
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '\u2014');

const cardBase = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const inputClass =
  'h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm text-slate-700 outline-none transition-colors focus:border-forest/50';

const COST_COLORS = { material: '#0d5965', contractor: '#1a8291', labour: '#f29a0f', site: '#f59e0b', other: '#838c9a' };
const REVENUE_COLORS = { flatSales: '#0d5965', sales: '#1a8291', invoices: '#f29a0f', receipts: '#fddb91' };

const KIND_FILTERS = [
  { key: 'all', label: 'All records' },
  { key: 'cost', label: 'Money spent' },
  { key: 'revenue', label: 'Money earned' },
  { key: 'fund', label: 'Money put in' },
];

const COST_HINTS = {
  material: 'Purchases and supplier bills saved on this project',
  contractor: 'Contractor bills and contractor / service spending on this project',
  labour: 'Labour bills and site labour spending on this project',
  site: 'Paid fund requisitions and field cash recorded on this project',
  other: 'Other expenses and payments recorded on this project',
};
const REVENUE_HINTS = {
  flatSales: 'Flat and land sale records',
  sales: 'Item sales',
  invoices: 'Client bills and invoices',
  receipts: 'Money received that is not already on a sale or bill',
};

const PNL_INTRO = 'This is the full money record of the project: what was spent, and what was earned from flats and land. Profit and loss count only what is already sold. Money still in unsold land or flats is not a loss.';

export default function ProjectFinancials() {
  const navigate = useNavigate();
  const canGo = (path) => canOpenLink(currentStaffUser(), path);
  const [params, setParams] = useSearchParams();
  const projectId = params.get('project') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const view = params.get('view') === 'costing' ? 'costing' : 'overview';

  const [projects, setProjects] = useState([]);
  const [overview, setOverview] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [kind, setKind] = useState('all');
  const [source, setSource] = useState('');

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    api.get('/projects').then((r) => setProjects(Array.isArray(r.data) ? r.data : [])).catch(() => setProjects([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const query = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
    const req = projectId
      ? api.get(`/projects/${projectId}/financials`, { params: query })
      : api.get('/projects/financials/overview', { params: query });
    req
      .then((r) => {
        if (cancelled) return;
        if (projectId) setData(r.data);
        else setOverview(r.data);
      })
      .catch((e) => {
        if (!cancelled) setError(e.response?.data?.message || 'Unable to load project financials.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, from, to, reloadKey]);

  useEffect(() => {
    setKind('all');
    setSource('');
  }, [projectId]);

  const projectOptions = useMemo(() => {
    const list = projects.map((p) => ({
      id: String(p.id ?? p._id ?? p.value),
      name: p.name ?? p.label,
      category: p.category === 'Land' ? 'Land' : 'Building',
    }));
    (overview?.projects || []).forEach((p) => {
      if (!list.some((x) => x.id === String(p.id))) {
        list.push({ id: String(p.id), name: p.name, category: p.category === 'Land' ? 'Land' : 'Building' });
      }
    });
    return list.filter((p) => p.id && p.id !== 'undefined');
  }, [projects, overview]);

  const transactions = useMemo(() => {
    const list = data?.transactions || [];
    return list.filter((t) => (kind === 'all' || t.kind === kind) && (!source || t.source === source));
  }, [data, kind, source]);
  const sources = useMemo(() => [...new Set((data?.transactions || []).map((t) => t.source))].sort(), [data]);

  const showProject = Boolean(projectId && data && String(data.project?.id) === String(projectId));

  function exportCsv() {
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let rows;
    let name;
    if (showProject) {
      rows = [
        ['Project', data.project.name],
        ['Period', from || to ? `${from || 'start'} to ${to || 'today'}` : 'All time'],
        ['Funds added', data.funds.total],
        ['Total invested', data.cost.total],
        ...Object.entries(data.labels.cost).map(([k, l]) => [`  ${l}`, data.cost[k]]),
        ['Revenue earned', data.revenue.total],
        ...Object.entries(data.labels.revenue).map(([k, l]) => [`  ${l}`, data.revenue[k]]),
        ['Sales received', data.revenue.collected],
        ['Profit / loss', data.dealResult?.realised ?? ''],
        ['Margin %', data.margin ?? ''],
        [],
        ['Date', 'Type', 'Source', 'Reference', 'Description', 'Category', 'Amount', 'Paid / collected'],
        ...(data.transactions || []).map((t) => [
          t.date ? t.date.slice(0, 10) : '', t.kind, t.source, t.ref, t.description, t.categoryLabel, t.amount, t.settled,
        ]),
      ];
      name = `project-pnl-${data.project.code || data.project.id}`;
    } else if (overview) {
      rows = [
        ['Project', 'Funds added', 'Total invested', 'Paid out', 'Revenue earned', 'Sales received', 'Profit / loss', 'Margin %'],
        ...overview.projects.map((p) => [p.name, p.funds, p.cost, p.costPaid, p.revenue, p.collected, p.realised ?? 'Not sold', p.margin ?? '']),
        ['Total', overview.totals.funds, overview.totals.cost, overview.totals.costPaid, overview.totals.revenue, overview.totals.collected, overview.totals.realisedNet ?? 0, ''],
      ];
      name = 'projects-pnl-overview';
    } else return;
    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const ready = projectId ? showProject : Boolean(overview);

  return (
    <div className="min-h-screen w-full bg-cream text-left text-slate-800 print:bg-white">
      <div className="print:hidden">
        <Topbar />
      </div>
      <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 pb-10 pt-6 sm:px-6 lg:px-8 print:max-w-none print:px-0 print:pt-0">
        {/* ===== HEADER ===== */}
        <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-slate-500 print:hidden">
              <button type="button" onClick={() => navigate('/project-module/projects')} className="hover:text-forest">Project</button>
              <ChevronRight className="size-3.5 text-slate-300" />
              <button type="button" onClick={() => setParam('project', '')} className={projectId ? 'hover:text-forest' : 'font-medium text-slate-700'}>
                Project P&amp;L
              </button>
              {showProject && (
                <>
                  <ChevronRight className="size-3.5 text-slate-300" />
                  <span className="font-medium text-slate-700">{data.project.name}</span>
                </>
              )}
            </nav>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900">
              {showProject ? data.project.name : 'Project P&L'}
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">{PNL_INTRO}</p>
            <p className="mt-1 text-sm text-slate-500">
              {showProject
                ? [data.project.category || 'Building', data.project.code, data.project.location, data.project.status].filter(Boolean).join(' \u00b7 ')
                : 'Building and land projects together'}
              {(from || to) && ` \u00b7 ${from || 'start'} \u2192 ${to || 'today'}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select value={projectId} onChange={(e) => setParam('project', e.target.value)} className={`${inputClass} min-w-[200px]`} aria-label="Project">
              <option value="">All projects</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.category ? ` · ${p.category}` : ''}</option>
              ))}
            </select>
            <input type="date" value={from} onChange={(e) => setParam('from', e.target.value)} className={inputClass} aria-label="From date" />
            <input type="date" value={to} onChange={(e) => setParam('to', e.target.value)} className={inputClass} aria-label="To date" />
            {(from || to) && (
              <button
                type="button"
                className={btnOutline}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete('from');
                  next.delete('to');
                  setParams(next, { replace: true });
                }}
              >
                Clear dates
              </button>
            )}
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={`${btnOutline} w-9 px-0`} aria-label="Refresh" title="Refresh">
              <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {!(showProject && view === 'costing') && (
              <button type="button" onClick={exportCsv} className={btnOutline} disabled={!ready}>
                <Download className="size-4" /> Export
              </button>
            )}
            <button type="button" onClick={() => window.print()} className={btnOutline} disabled={!ready}>
              <Printer className="size-4" /> Print
            </button>
          </div>
        </header>

        {error ? (
          <div className={`${cardBase} flex flex-col items-center px-6 py-14 text-center`}>
            <AlertTriangle className="size-8 text-rose-500" />
            <p className="mt-3 text-sm font-medium text-slate-800">{error}</p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={`${btnOutline} mt-4`}>
              <RefreshCw className="size-4" /> Try again
            </button>
          </div>
        ) : !ready ? (
          <LoadingState />
        ) : showProject ? (
          <>
            <div role="tablist" aria-label="Project P&L view" className="inline-flex rounded-xl border border-stone-200 bg-white p-1 print:hidden">
              {[
                ['overview', 'P&L overview'],
                ['costing', 'Detailed costing'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setParam('view', key === 'costing' ? 'costing' : '')}
                  className={`h-8 rounded-lg px-4 text-sm font-medium transition-colors ${
                    view === key ? 'bg-forest text-white shadow-sm' : 'text-slate-600 hover:bg-stone-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {view === 'costing' ? (
              <ProjectCostingView projectId={projectId} from={from} to={to} reloadKey={reloadKey} canGo={canGo} navigate={navigate} />
            ) : (
          <ProjectView
            data={data}
            canGo={canGo}
            navigate={navigate}
            kind={kind}
            setKind={setKind}
            source={source}
            setSource={setSource}
            sources={sources}
            transactions={transactions}
          />
            )}
          </>
        ) : (
          <OverviewView overview={overview} canGo={canGo} navigate={navigate} openProject={(id) => setParam('project', String(id))} />
        )}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* All projects                                                         */
/* ------------------------------------------------------------------ */
function OverviewView({ overview, canGo, navigate, openProject }) {
  const t = overview.totals;
  if (!overview.projects.length) {
    return (
      <div className={`${cardBase} p-6`}>
        <EmptyBlock
          icon={Building2}
          title="No projects yet"
          text="Create a project, then link purchases, bills and sales to it to see its P&L"
          actionLabel={canGo('/project-module/projects') ? 'Create project' : ''}
          onAction={() => navigate('/project-module/projects')}
        />
      </div>
    );
  }
  return (
    <>
      <SummaryLine cost={t.cost} revenue={t.revenue} profit={t.realisedNet || 0} label="All projects" caption={`Sold deals only · ${(t.realisedNet || 0) < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(t.realisedNet || 0))}`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Funds added" value={money(t.funds)} sub="Investor capital and share money" icon={PiggyBank} tile="bg-lime-100 text-forest" />
        <Kpi label="Total invested" value={money(t.cost)} sub={`${money(t.costPaid)} paid out`} icon={Hammer} tile="bg-orange-50 text-orange-600" />
        <Kpi label="Revenue earned" value={money(t.revenue)} sub={`${money(t.collected)} collected`} icon={ArrowUpRight} tile="bg-lime-100 text-forest" />
        <Kpi
          label="Profit / loss"
          value={money(t.realisedNet || 0)}
          sub={`Sold deals only · unsold ${money(t.unsoldInvestment || 0)} is not a loss`}
          icon={Scale}
          tile="bg-forest text-lime-200"
          negative={t.profit < 0}
        />
      </div>

      <Card title="Projects" subtitle="Click a project for its full breakdown" bodyClassName="overflow-x-auto px-0 pb-2">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-y border-stone-100 bg-stone-50/60 text-left text-xs font-medium text-slate-500">
              <th className="px-6 py-2.5">Project</th>
              <th className="px-3 py-2.5 text-right">Funds added</th>
              <th className="px-3 py-2.5 text-right">Total invested</th>
              <th className="px-3 py-2.5 text-right">Revenue earned</th>
              <th className="px-3 py-2.5 text-right">Sales received</th>
              <th className="px-3 py-2.5 text-right">Profit / loss</th>
              <th className="px-6 py-2.5 text-right">Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {overview.projects.map((p) => (
              <tr key={p.id} onClick={() => openProject(p.id)} className="cursor-pointer transition-colors hover:bg-stone-50">
                <td className="px-6 py-3">
                  <p className="font-medium text-slate-900">{p.name}</p>
                  <p className="text-xs text-slate-400">{[p.category || 'Building', p.code, p.location].filter(Boolean).join(' \u00b7 ')}</p>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{money(p.funds)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{money(p.cost)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{money(p.revenue)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-slate-500">{money(p.collected)}</td>
                <td className={`px-3 py-3 text-right font-semibold tabular-nums ${p.outcome === 'sold-loss' || p.partialTone === 'loss' ? 'text-rose-600' : 'text-forest'}`}>{p.realised == null ? 'Not sold' : money(p.realised)}</td>
                <td className="px-6 py-3 text-right tabular-nums text-slate-500">{p.margin == null ? '\u2014' : `${p.margin}%`}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-stone-200 text-sm font-semibold text-slate-900">
              <td className="px-6 py-3">Total</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.funds)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.cost)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.revenue)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.collected)}</td>
              <td className={`px-3 py-3 text-right tabular-nums ${(t.realisedNet || 0) < 0 ? 'text-rose-600' : 'text-forest'}`}>{money(t.realisedNet || 0)}</td>
              <td className="px-6 py-3" />
            </tr>
          </tfoot>
        </table>
      </Card>

      {overview.unlinked?.length > 0 && (
        <Card title="Records linked to a deleted project" subtitle="They point at a project id that no longer exists, so no project counts them">
          <div className="divide-y divide-stone-100">
            {overview.unlinked.map((u) => (
              <div key={u.source} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0">
                <span className="flex flex-wrap items-center gap-2 text-slate-600">
                  <AlertTriangle className="size-4 text-amber-500" />
                  {u.source} &middot; {number(u.count)} record{u.count === 1 ? '' : 's'}
                  <span className="text-xs text-slate-400">(project #{u.projectIds.join(', #')})</span>
                </span>
                <span className="font-medium tabular-nums text-slate-900">{money(u.amount)}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">Re-assign them to the right project from their own pages to include them.</p>
        </Card>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* One project                                                          */
/* ------------------------------------------------------------------ */
function ProjectView({ data, canGo, navigate, kind, setKind, source, setSource, sources, transactions }) {
  const { cost, revenue, funds, labels, units, progress } = data;
  const go = (path) => canGo(path) && navigate(path);
  const nc = data.notCounted || {};
  const notCountedRows = [
    ['Open purchase orders', nc.openPurchaseOrders, 'ordered, but not a cost until the bill is saved'],
    ['Material usage', nc.materialUsage, 'already counted inside purchases, so not added again'],
    ['Journal entries', nc.journalVouchers, 'bookkeeping adjustments, kept out of the total'],
    ['Client work orders', nc.clientWorkOrders, 'agreed work; it counts as income when a bill is saved'],
    ['Contractor work orders', nc.contractorWorkOrders, 'agreed work; it counts as a cost when a bill is saved'],
    ['Agreements', nc.agreements, 'payment schedules only'],
  ].filter(([, v]) => v && v.count > 0);
  const revenueCta = units.total
    ? { label: canGo('/inventory-module/flat-sale/add') ? 'Record sale' : '', to: '/inventory-module/flat-sale/add' }
    : { label: canGo('/inventory-module/flat') ? 'Add flat or land' : '', to: '/inventory-module/flat' };

  return (
    <>
      <SummaryLine
        cost={cost.total}
        revenue={revenue.total}
        profit={data.dealResult?.realised == null ? 0 : data.dealResult.realised}
        label={data.project.name}
        caption={data.dealResult?.realised == null
          ? `Not sold · sell above ${money(data.dealResult?.breakEven ?? cost.total)} to make a profit`
          : `${Number(data.dealResult.realised) < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(data.dealResult.realised))} · sold share only`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Funds added"
          value={money(funds.total)}
          sub={`${money(funds.investors)} investors \u00b7 ${money(funds.shares)} shares`}
          icon={PiggyBank}
          tile="bg-lime-100 text-forest"
        />
        <Kpi
          label="Total invested"
          value={money(cost.total)}
          sub={`${money(cost.paid)} paid \u00b7 ${money(cost.payable)} payable`}
          icon={Hammer}
          tile="bg-orange-50 text-orange-600"
        />
        <Kpi
          label="Revenue earned"
          value={money(revenue.total)}
          sub={`${money(revenue.collected)} sales received \u00b7 ${money(revenue.due)} due`}
          icon={ArrowUpRight}
          tile="bg-lime-100 text-forest"
        />
        <Kpi
          label={data.dealResult?.realised == null ? 'Not sold yet' : 'Profit / loss'}
          value={data.dealResult?.realised == null ? money(data.dealResult?.breakEven ?? cost.total) : money(data.dealResult.realised)}
          sub={data.dealResult?.realised == null ? 'Sell above this to make a profit' : (data.margin == null ? 'Sold share of the cost' : `${data.margin}% margin on all revenue`)}
          icon={Scale}
          tile="bg-forest text-lime-200"
          negative={Number(data.dealResult?.realised) < 0}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7" title="Cost breakdown" subtitle={`Total invested \u00b7 ${money(cost.total)}`}>
          {cost.total > 0 ? (
            <Breakdown values={cost} labels={labels.cost} hints={labels.costHint || COST_HINTS} colors={COST_COLORS} total={cost.total} />
          ) : (
            <EmptyBlock
              icon={Hammer}
              title="No costs recorded"
              text="Purchases, supplier, contractor and labour bills for this project will add up here"
              actionLabel={canGo('/inventory-module/purchase') ? 'Add purchase' : ''}
              onAction={() => go('/inventory-module/purchase')}
            />
          )}
          {data.project.budget > 0 && (
            <div className="mt-6 rounded-xl border border-stone-200/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate-600">Budget used</span>
                <span className="font-medium tabular-nums text-slate-900">
                  {money(cost.total)} of {money(data.project.budget)} &middot; {data.budgetUsedPct}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100">
                <div
                  className={`h-full rounded-full ${data.budgetUsedPct >= 90 ? 'bg-rose-500' : 'bg-forest'}`}
                  style={{ width: `${Math.min(100, data.budgetUsedPct || 0)}%` }}
                />
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5" title="Progress" subtitle="Tasks, schedule and cash">
          <div className="flex items-center gap-5">
            <Ring value={progress.percent} />
            <div className="min-w-0 space-y-1 text-sm">
              <p className="text-slate-600">
                {progress.tasks > 0
                  ? `${number(progress.tasksDone)} of ${number(progress.tasks)} tasks completed`
                  : progress.projectTasks > 0
                    ? `${number(progress.projectTasksDone)} of ${number(progress.projectTasks)} tasks completed`
                    : 'No tasks linked to this project yet'}
              </p>
              <p className="text-slate-500">
                Start {fmtDate(data.project.startDate)} &middot; End {data.project.endDate ? fmtDate(data.project.endDate) : 'not set'}
              </p>
              {data.project.projectManager && <p className="text-slate-500">Manager: {data.project.projectManager}</p>}
            </div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <MiniStat label="Cash position" value={money(data.cashPosition)} hint={'Funds + collected \u2212 paid'} negative={data.cashPosition < 0} />
            <MiniStat label="Payable" value={money(cost.payable)} hint="Billed, not yet paid" />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title="Flat and land sales"
          subtitle={`Money earned from sales \u00b7 ${money(revenue.total)}`}
          action={canGo('/inventory-module/flat-sale') && <TextLink onClick={() => go('/inventory-module/flat-sale')}>Flat sales</TextLink>}
        >
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              ['Units', units.total],
              ['Available', units.available],
              ['Booked', units.booked],
              ['Sold', units.sold],
            ].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-stone-50 px-2 py-3">
                <p className="text-lg font-semibold tabular-nums text-slate-900">{number(v)}</p>
                <p className="text-xs text-slate-500">{l}</p>
              </div>
            ))}
          </div>
          {units.total > 0 && <p className="mt-3 text-xs text-slate-500">Value of flats and plots not yet sold {money(units.unsoldValue)}</p>}
          <p className="mt-3 text-xs leading-relaxed text-slate-500">These amounts come from the sale and bill records, not from account names.</p>
          <div className="mt-5">
            {revenue.total > 0 ? (
              <Breakdown values={revenue} labels={labels.revenue} hints={labels.revenueHint || REVENUE_HINTS} colors={REVENUE_COLORS} total={revenue.total} />
            ) : (
              <EmptyBlock
                icon={ArrowUpRight}
                title="No revenue yet"
                text={units.total ? 'Record a flat or land sale to start earning' : 'Add units to this project, then record their sales'}
                actionLabel={revenueCta.label}
                onAction={() => go(revenueCta.to)}
              />
            )}
          </div>
          {revenue.total > 0 && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <MiniStat label="Sales received" value={money(revenue.collected)} />
              <MiniStat label="Due from buyers" value={money(revenue.due)} />
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7" title="Spent and earned by month" subtitle="Teal is money spent to build. Amber is money earned.">
          <TrendChart months={data.monthly || []} />
        </Card>
      </div>

      <Card
        title="Full record"
        subtitle={`${number(data.transactionCount)} saved record${data.transactionCount === 1 ? '' : 's'}. Each row is one purchase, bill, sale or payment.`}
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="inline-flex rounded-lg bg-stone-100 p-0.5">
              {KIND_FILTERS.map((k) => (
                <button
                  key={k.key}
                  type="button"
                  onClick={() => setKind(k.key)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    kind === k.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <select value={source} onChange={(e) => setSource(e.target.value)} className={`${inputClass} h-8 text-xs`} aria-label="Record type">
              <option value="">Every record type</option>
              {sources.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        }
        bodyClassName="overflow-x-auto px-0 pb-2"
      >
        {transactions.length === 0 ? (
          <div className="px-6 pb-4">
            <EmptyBlock icon={Layers} title="No transactions" text="Nothing matches this filter or period" />
          </div>
        ) : (
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-y border-stone-100 bg-stone-50/60 text-left text-xs font-medium text-slate-500">
                <th className="px-6 py-2.5">Date</th>
                <th className="px-3 py-2.5">Record</th>
                <th className="px-3 py-2.5">What it was</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-6 py-2.5 text-right">Already paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {transactions.map((t) => (
                <tr key={t.key} className="hover:bg-stone-50/60">
                  <td className="whitespace-nowrap px-6 py-2.5 text-slate-500">{fmtDate(t.date)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                        t.kind === 'cost' ? 'bg-orange-50 text-orange-700' : t.kind === 'revenue' ? 'bg-lime-100 text-forest' : 'bg-stone-100 text-slate-600'
                      }`}
                    >
                      {t.comesFrom || t.source}
                    </span>
                    <span className="mt-1 block">
                      {t.link && canGo(t.link) ? (
                        <button type="button" onClick={() => navigate(t.link)} className="font-medium text-forest hover:underline">
                          {t.ref}
                        </button>
                      ) : (
                        <span className="font-medium text-slate-700">{t.ref}</span>
                      )}
                    </span>
                  </td>
                  <td className="max-w-[360px] px-3 py-2.5 text-slate-600">
                    <p className="truncate" title={t.description}>{t.description || t.categoryLabel}</p>
                    {t.categoryLabel && <p className="mt-0.5 text-xs text-slate-400">{t.categoryLabel}</p>}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums ${t.kind === 'cost' ? 'text-slate-900' : 'text-forest'}`}>
                    {t.kind === 'cost' ? '\u2212' : '+'}
                    {money(t.amount)}
                  </td>
                  <td className="whitespace-nowrap px-6 py-2.5 text-right tabular-nums text-slate-500">{money(t.settled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {notCountedRows.length > 0 && (
        <Card title="Linked but not counted" subtitle="Shown for reference so nothing is counted twice">
          <div className="divide-y divide-stone-100">
            {notCountedRows.map(([label, v, hint]) => (
              <div key={label} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0">
                <span className="min-w-0">
                  <span className="text-slate-700">{label}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {number(v.count)} &middot; {hint}
                  </span>
                </span>
                {v.amount != null && <span className="shrink-0 tabular-nums text-slate-500">{money(v.amount)}</span>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                               */
/* ------------------------------------------------------------------ */
function SummaryLine({ cost, revenue, profit, label, caption }) {
  const loss = profit < 0;
  return (
    <section className={`${cardBase} flex flex-col gap-2 px-6 py-5 md:flex-row md:items-center md:justify-between`}>
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-slate-600 sm:text-lg">
        <span>
          Total invested <strong className="font-semibold tabular-nums text-slate-900">{money(cost)}</strong>
        </span>
        <span className="text-stone-300">&bull;</span>
        <span>
          Earned <strong className="font-semibold tabular-nums text-slate-900">{money(revenue)}</strong>
        </span>
        <span className="text-stone-300">&bull;</span>
        {caption ? (
          <span>{caption}</span>
        ) : (
          <span>
            {loss ? 'Loss' : 'Profit'}{' '}
            <strong className={`font-semibold tabular-nums ${loss ? 'text-rose-600' : 'text-forest'}`}>{money(Math.abs(profit))}</strong>
          </span>
        )}
      </p>
    </section>
  );
}

function Breakdown({ values, labels, hints = {}, colors, total }) {
  const entries = Object.keys(labels).map((k) => [k, Number(values[k]) || 0]);
  return (
    <div>
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-stone-100">
        {entries.map(([k, v]) =>
          v > 0 ? (
            <span key={k} className="h-full" style={{ width: `${(v / total) * 100}%`, backgroundColor: colors[k] }} title={`${labels[k]}: ${money(v)}`} />
          ) : null
        )}
      </div>
      <div className="mt-4 space-y-2.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-3 text-sm">
            <span className={`flex min-w-0 items-start gap-2 ${v ? 'text-slate-600' : 'text-slate-400'}`}>
              <span className="mt-1.5 size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colors[k] }} />
              <span className="min-w-0">
                <span className="block truncate">{labels[k]}</span>
                {hints[k] && <span className="block text-xs leading-snug text-slate-400">{hints[k]}</span>}
              </span>
            </span>
            <span className="shrink-0 tabular-nums">
              <span className={`font-medium ${v ? 'text-slate-900' : 'text-slate-400'}`}>{money(v)}</span>
              <span className="ml-2 inline-block w-10 text-right text-xs text-slate-400">{total ? Math.round((v / total) * 100) : 0}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function compact(v) {
  const n = Math.abs(Number(v) || 0);
  if (n >= 1e7) return `\u09f3${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `\u09f3${(n / 1e5).toFixed(2)} L`;
  if (n >= 1e3) return `\u09f3${(n / 1e3).toFixed(1)}K`;
  return `\u09f3${Math.round(n)}`;
}

function TrendChart({ months }) {
  const values = months.flatMap((m) => [m.cost, m.revenue]);
  if (!months.length || !values.some((v) => v > 0)) {
    return <EmptyBlock icon={Layers} title="No monthly activity" text="Spent and earned amounts will show here by month" />;
  }
  const step = Math.max(1, Math.ceil(months.length / 8));
  return (
    <div>
      <p className="mb-3 text-sm leading-relaxed text-slate-600">
        Each pair of bars is one month. Teal is money spent to build. Amber is money earned from sales and bills. They are not added together.
      </p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#e2e5ea" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5F6979' }} axisLine={false} tickLine={false} interval={step - 1} />
            <YAxis tick={{ fontSize: 11, fill: '#5F6979' }} axisLine={false} tickLine={false} tickFormatter={compact} width={64} />
            <Tooltip formatter={(v, name) => [money(v), name === 'cost' ? 'Spent to build' : 'Earned']} labelStyle={{ color: '#151A22' }} />
            <Legend formatter={(value) => (value === 'cost' ? 'Spent to build' : 'Earned')} />
            <Bar dataKey="cost" fill="#0F6E7C" radius={[4, 4, 0, 0]} maxBarSize={16} />
            <Bar dataKey="revenue" fill="#F9AF2E" radius={[4, 4, 0, 0]} maxBarSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Ring({ value }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  const c = 2 * Math.PI * 30;
  return (
    <span className="relative flex size-20 shrink-0 items-center justify-center">
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90">
        <circle cx="36" cy="36" r="30" fill="none" stroke="#f6f7f9" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r="30"
          fill="none"
          stroke="#0d5965"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
        />
      </svg>
      <span className="relative text-sm font-semibold tabular-nums text-slate-800">{value == null ? '\u2014' : `${pct}%`}</span>
    </span>
  );
}

function Card({ title, subtitle, action, children, className = '', bodyClassName = 'px-6 pb-6' }) {
  return (
    <section className={`${cardBase} flex flex-col break-inside-avoid ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pb-4 pt-5">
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

function Kpi({ label, value, sub, icon: Icon, tile, negative = false }) {
  return (
    <div className={`${cardBase} p-5`}>
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tile}`}>
          <Icon className="size-4" />
        </span>
      </div>
      <p className={`mt-3 truncate text-2xl font-semibold tabular-nums tracking-tight ${negative ? 'text-rose-600' : 'text-slate-900'}`}>{value}</p>
      <p className="mt-1 truncate text-xs text-slate-500">{sub}</p>
    </div>
  );
}

function MiniStat({ label, value, hint, negative = false }) {
  return (
    <div className="rounded-xl border border-stone-200/80 px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-0.5 text-base font-semibold tabular-nums ${negative ? 'text-rose-600' : 'text-slate-900'}`}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function TextLink({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-forest transition-colors hover:text-forest-900 print:hidden"
    >
      {children} <ChevronRight className="size-3.5" />
    </button>
  );
}

function EmptyBlock({ icon: Icon, title, text, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 px-4 py-8 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg bg-stone-100 text-slate-400">
        <Icon className="size-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-slate-700">{title}</p>
      {text && <p className="mt-0.5 max-w-[280px] text-xs text-slate-400">{text}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-forest transition-colors hover:bg-stone-50 print:hidden"
        >
          <Plus className="size-3.5" /> {actionLabel}
        </button>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading project financials">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Skeleton className="h-72 rounded-2xl lg:col-span-7" />
        <Skeleton className="h-72 rounded-2xl lg:col-span-5" />
      </div>
    </div>
  );
}
