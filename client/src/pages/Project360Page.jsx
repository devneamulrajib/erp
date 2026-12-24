// Project 360 — one page per project with tabs for everything that belongs to it.
// Money on Overview comes from GET /api/projects/:id/overview, which spreads
// projectFinancials so totals always match Project P&L.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Download,
  FileText,
  Landmark,
  Package,
  Pencil,
  Plus,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadProjectCloseoutReport, getProjectOverview } from '../api/project';
import {
  EmptyState,
  ErrorBanner,
  KpiCard,
  PageHeader,
  PageShell,
  TableSkeleton,
  btnOutline,
  btnPrimary,
  cardClass,
  inputClass,
  shortDate,
} from '../components/inventory/AdjustmentKit';
import DeleteProjectModal from '../components/DeleteProjectModal';
import ProjectCloseoutModal from '../components/ProjectCloseoutModal';
import ProjectMilestoneModal from '../components/ProjectMilestoneModal';
import ProjectCostingView from './ProjectCostingView';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'costing', label: 'Costing' },
  { key: 'units', label: 'Units & Sales' },
  { key: 'materials', label: 'Materials' },
  { key: 'requisitions', label: 'Requisitions' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'parties', label: 'Parties & Agreements' },
  { key: 'funding', label: 'Investors & Funding' },
  { key: 'documents', label: 'Documents' },
];

const STATUS_PILL = {
  Active: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Complete: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Completed: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'Work finished': 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'Selling finished': 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  'On Proposed': 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  Inactive: 'bg-stone-100 text-slate-600 ring-1 ring-stone-200',
  Available: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Booked: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  Sold: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Pending: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  Paid: 'bg-forest-50 text-forest ring-1 ring-forest/20',
  Partial: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  Cancelled: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  Rejected: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
};

const COST_BREAKDOWN = [
  { key: 'material', label: 'Material', color: '#0d5965' },
  { key: 'contractor', label: 'Contractor & services', color: '#1a8291' },
  { key: 'labour', label: 'Labour', color: '#f29a0f' },
  { key: 'site', label: 'Field cash', color: '#f59e0b' },
  { key: 'other', label: 'Other expenses', color: '#838c9a' },
];

function Pill({ status }) {
  const label = status || '—';
  const cls = STATUS_PILL[label] || 'bg-stone-100 text-slate-700 ring-1 ring-stone-200';
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{label}</span>;
}

function fmtDate(v) {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return shortDate(v) || '—';
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function ActionLink({ to, children }) {
  if (!to) return null;
  return (
    <Link to={to} className={`${btnOutline} h-8 text-xs`}>
      <Plus className="size-3.5" />
      {children}
    </Link>
  );
}

function MiniTable({ columns, rows, empty, emptyAction }) {
  if (!rows?.length) {
    return (
      <div className={cardClass}>
        <EmptyState icon={FileText} title={empty.title} text={empty.text} actionLabel={empty.actionLabel} onAction={emptyAction} />
      </div>
    );
  }
  return (
    <>
      <div className={`${cardClass} hidden overflow-x-auto md:block`}>
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id ?? i} className="border-b border-stone-100 last:border-0">
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2.5 ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.className || ''}`}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {rows.map((row, i) => (
          <div key={row.id ?? i} className={`${cardClass} p-4`}>
            {columns.map((c) => (
              <div key={c.key} className="flex items-start justify-between gap-3 py-1 text-sm">
                <span className="text-slate-400">{c.label}</span>
                <span className={`text-right ${c.align === 'right' ? 'tabular-nums' : ''} text-slate-800`}>{c.render ? c.render(row) : row[c.key]}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function TabActions({ children }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2">{children}</div>;
}

export default function Project360Page() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview';
  const from = params.get('from') || '';
  const to = params.get('to') || '';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [closeoutOpen, setCloseoutOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloading, setDownloading] = useState('');
  const [milestoneKind, setMilestoneKind] = useState('');

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    getProjectOverview(id, { ...(from ? { from } : {}), ...(to ? { to } : {}) })
      .then((res) => { if (!cancelled) setData(res.data); })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        setError(err.response?.status === 404 ? 'Project not found.' : (err.response?.data?.message || 'Unable to load this project.'));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, from, to, reloadKey]);

  const project = data?.project || {};
  const links = data?.links || {};
  const cost = data?.cost || {};
  const revenue = data?.revenue || {};

  const costRows = useMemo(() => {
    const c = data?.cost || {};
    const total = Number(c.total) || 0;
    return COST_BREAKDOWN.map((row) => ({
      ...row,
      amount: Number(c[row.key]) || 0,
      pct: total ? Math.round(((Number(c[row.key]) || 0) / total) * 1000) / 10 : 0,
    }));
  }, [data]);

  const monthly = data?.monthly || [];

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Project', to: '/project-module/projects' },
          { label: 'Projects', to: '/project-module/projects' },
          { label: project.name || 'Project' },
        ]}
        title={loading && !project.name ? 'Project' : (project.name || 'Project')}
        subtitle={[project.category === 'Land' ? 'Land' : (project.name ? 'Building' : ''), project.code, project.location].filter(Boolean).join(' · ')}
      >
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          From
          <input type="date" className={`${inputClass} w-auto`} value={from} onChange={(e) => setParam('from', e.target.value)} aria-label="From date" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          To
          <input type="date" className={`${inputClass} w-auto`} value={to} onChange={(e) => setParam('to', e.target.value)} aria-label="To date" />
        </label>
        {links.edit && (
          <Link to={links.edit} className={btnOutline}>
            <Pencil className="size-4" />
            Edit
          </Link>
        )}
        {links.pnl && (
          <Link to={links.pnl} className={btnPrimary}>
            <Scale className="size-4" />
            Project P&L
          </Link>
        )}
        {project.id && !/complete/i.test(project.status || '') && (
          project.workFinishedAt ? (
            <button type="button" className={btnOutline} onClick={() => setMilestoneKind('reopen-work')}>
              Reopen work
            </button>
          ) : (
            <button type="button" className={btnOutline} onClick={() => setMilestoneKind('work')}>
              Mark work finished
            </button>
          )
        )}
        {project.id && !/complete/i.test(project.status || '') && (
          project.sellingFinishedAt ? (
            <button type="button" className={btnOutline} onClick={() => setMilestoneKind('reopen-selling')}>
              Reopen selling
            </button>
          ) : (
            <button type="button" className={btnOutline} onClick={() => setMilestoneKind('selling')}>
              Mark selling finished
            </button>
          )
        )}
        {project.id && (
          <button
            type="button"
            className={project.workFinishedAt && project.sellingFinishedAt ? btnPrimary : btnOutline}
            onClick={() => setCloseoutOpen(true)}
          >
            Close project
          </button>
        )}
        {project.id && (
          <div className="relative">
            <button type="button" className={btnOutline} onClick={() => setDownloadOpen((v) => !v)}>
              <Download className="size-4" />
              Download report
            </button>
            {downloadOpen && (
              <div className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-stone-200 bg-white py-1 shadow-xs">
                {['pdf', 'xlsx'].map((format) => (
                  <button
                    key={format}
                    type="button"
                    className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-stone-50"
                    disabled={!!downloading}
                    onClick={async () => {
                      setDownloading(format);
                      setDownloadOpen(false);
                      try {
                        const res = await downloadProjectCloseoutReport(id, format, {
                          ...(from ? { from } : {}),
                          ...(to ? { to } : {}),
                        });
                        const blob = new Blob([res.data], {
                          type: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `${(project.name || 'project').replace(/[^\w-]+/g, '-')}-closeout.${format}`;
                        a.click();
                        URL.revokeObjectURL(url);
                      } catch (err) {
                        setError(err.response?.data?.message || 'Could not download the project report.');
                      } finally {
                        setDownloading('');
                      }
                    }}
                  >
                    {downloading === format ? 'Preparing…' : (format === 'pdf' ? 'PDF report' : 'Excel workbook')}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {project.id && (
          <button
            type="button"
            className={`${btnOutline} text-rose-700 hover:bg-rose-50`}
            onClick={() => setPendingDelete(true)}
          >
            <Trash2 className="size-4" />
            Delete project
          </button>
        )}
      </PageHeader>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={error === 'Project not found.' ? undefined : () => setReloadKey((k) => k + 1)}
        />
      )}

      {project.status && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
            project.category === 'Land' ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-[#EDF7F8] text-[#0F6E7C] ring-1 ring-[#D3ECEF]'
          }`}>
            {project.category === 'Land' ? 'Land' : 'Building'}
          </span>
          <Pill status={project.status} />
          {project.workFinishedAt && <Pill status="Work finished" />}
          {project.sellingFinishedAt && <Pill status="Selling finished" />}
          {project.workFinishedAt && (
            <span className="text-xs text-slate-500">Work finished {fmtDate(project.workFinishedAt)}</span>
          )}
          {project.sellingFinishedAt && (
            <span className="text-xs text-slate-500">Selling finished {fmtDate(project.sellingFinishedAt)}</span>
          )}
          {project.budget != null && (
            <span className="text-xs text-slate-500">Budget {money(project.budget)} · {Number(data?.budgetUsedPct || 0).toLocaleString('en-BD', { maximumFractionDigits: 1 })}% used</span>
          )}
        </div>
      )}

      {project.workFinishedAt && project.sellingFinishedAt && !/complete/i.test(project.status || '') && (
        <div className={`${cardClass} flex flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <div>
            <p className="text-sm font-semibold text-slate-800">Work and selling are finished</p>
            <p className="mt-0.5 text-sm text-slate-500">Settle investors, then close the project.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnOutline} onClick={() => { setParam('tab', 'funding'); setCloseoutOpen(true); }}>
              Settle investors
            </button>
            <button type="button" className={btnPrimary} onClick={() => setCloseoutOpen(true)}>
              Close project
            </button>
          </div>
        </div>
      )}

      {/complete/i.test(project.status || '') && (
        <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-slate-600">
          This project is Completed{project.closedAt ? ` · closed ${fmtDate(project.closedAt)}` : ''}. New costs can still be recorded; check with accounts before adding them.
        </div>
      )}

      {data?.deal?.project && (
        <div className={`${cardClass} grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-4`}>
          {data.deal.project.category === 'Land' ? (
            <>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Area</p><p className="font-medium">{data.deal.project.areaLabel || '—'}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Bought for</p><p className="font-medium tabular-nums">{money(data.deal.project.purchasePrice)}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Paid / still owed</p><p className="font-medium tabular-nums">{money(data.deal.project.paidToSeller)} / {money(data.deal.project.stillOwed)}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Next payment</p><p className="font-medium">{data.deal.project.nextPayDate || '—'}</p></div>
            </>
          ) : (
            <>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Land</p><p className="font-medium">{data.deal.linkedLand ? data.deal.linkedLand.name : (data.deal.project.landSource === 'customer_land' ? `Customer’s land${data.deal.project.landownerName ? ` · ${data.deal.project.landownerName}` : ''}` : '—')}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Floors</p><p className="font-medium">{data.deal.project.floors || '—'}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Parking</p><p className="font-medium">{data.deal.project.parkingNote || '—'}{data.deal.project.parkingSpaces ? ` · ${data.deal.project.parkingSpaces}` : ''}</p></div>
              <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Flats planned</p><p className="font-medium">{data.deal.project.totalUnits || '—'}</p></div>
            </>
          )}
        </div>
      )}

      {(data?.attention || []).length > 0 && (
        <div className="flex flex-wrap items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Needs attention</p>
            <p className="mt-0.5 text-rose-700">{data.attention.map((a) => a.label).join(' · ')}</p>
          </div>
        </div>
      )}

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex min-w-full gap-1 rounded-xl border border-stone-200 bg-white p-1 sm:min-w-0">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setParam('tab', t.key === 'overview' ? '' : t.key)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                tab === t.key ? 'bg-forest text-lime-200' : 'text-slate-600 hover:bg-stone-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className={cardClass}><TableSkeleton rows={8} /></div>
      ) : !data ? null : (
        <>
          {tab === 'overview' && (
            <section className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <KpiCard label="Total invested" value={money(cost.total)} hint={`Paid ${money(cost.paid)} · payable ${money(cost.payable)}`} icon={Scale} />
                <KpiCard
                  label="Investor funding"
                  value={money(data.funding?.received ?? data.funds?.investors)}
                  hint={`Committed ${money(data.funding?.committed)} · due ${money(data.funding?.due)}`}
                  icon={Landmark}
                  tone="lime"
                />
                <KpiCard label="Sale price" value={money(revenue.total)} hint={`Sales received ${money(revenue.collected)} · due ${money(revenue.due)}`} icon={Wallet} tone="lime" />
                <KpiCard
                  label={data.dealResult?.outcome === 'unsold' || data.dealResult?.outcome === 'partial' ? 'To break even' : 'Profit / loss'}
                  value={data.dealResult?.outcome === 'sold-loss'
                    ? money(data.dealResult.lossAmount)
                    : data.dealResult?.outcome === 'sold-profit'
                      ? money(data.dealResult.profitAmount)
                      : money(data.dealResult?.breakEven ?? data.profit)}
                  hint={data.dealResult?.outcome === 'unsold'
                    ? 'Sell above this to make a profit. Unsold cost is not a loss.'
                    : data.dealResult?.outcome === 'partial'
                      ? 'Still to sell, after the sale price so far'
                      : 'Only the sold share of the cost'}
                  icon={Building2}
                  tone={data.dealResult?.outcome === 'sold-loss' ? 'amber' : 'forest'}
                />
                <KpiCard
                  label="Collections & dues"
                  value={money(revenue.collected)}
                  hint={`${data.overdueInstallments || 0} overdue · ${data.pendingRequisitions || 0} pending req.`}
                  icon={AlertTriangle}
                  tone="amber"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                <div className={`${cardClass} p-5 lg:col-span-3`}>
                  <h2 className="text-sm font-semibold text-slate-800">Cost vs revenue</h2>
                  <p className="mt-0.5 text-xs text-slate-400">Monthly totals that add up to the figures on Project P&L.</p>
                  {monthly.length ? (
                    <div className="mt-4 h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="#e2e5ea" strokeDasharray="3 3" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5f6979' }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#5f6979' }} axisLine={false} tickLine={false} tickFormatter={(v) => Number(v).toLocaleString('en-BD')} />
                          <Tooltip
                            formatter={(v, name) => [money(v), name === 'cost' ? 'Cost' : 'Revenue']}
                            contentStyle={{ borderRadius: 12, borderColor: '#e2e5ea' }}
                          />
                          <Area type="monotone" dataKey="cost" name="cost" stroke="#0d5965" fill="#0d5965" fillOpacity={0.18} strokeWidth={2} />
                          <Area type="monotone" dataKey="revenue" name="revenue" stroke="#f29a0f" fill="#f29a0f" fillOpacity={0.25} strokeWidth={2} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="mt-8 text-sm text-slate-500">No monthly activity in this period.</p>
                  )}
                </div>
                <div className={`${cardClass} p-5 lg:col-span-2`}>
                  <h2 className="text-sm font-semibold text-slate-800">Cost breakdown</h2>
                  <p className="mt-0.5 text-xs text-slate-400">Adds up to {money(cost.total)}.</p>
                  <ul className="mt-4 space-y-3">
                    {costRows.map((row) => (
                      <li key={row.key}>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-slate-600">{row.label}</span>
                          <span className="tabular-nums font-medium text-slate-800">{money(row.amount)}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-stone-100">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, row.pct)}%`, background: row.color }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className={`${cardClass} p-5`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-slate-800">Investors on this project</h2>
                  <button type="button" onClick={() => setParam('tab', 'funding')} className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline">
                    Open Investors & Funding <ArrowUpRight className="size-3.5" />
                  </button>
                </div>
                {!(data.funding?.investors || []).length ? (
                  <p className="mt-6 text-sm text-slate-500">No investor capital is recorded on this project yet.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-stone-100">
                    {(data.funding.investors || []).map((row) => (
                      <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800">{row.investorName || 'Investor'}</p>
                          <p className="text-xs text-slate-500">
                            {[row.investmentCode, row.typeLabel || row.type, row.returnRate, row.status, fmtDate(row.investmentDate)].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <p className="font-medium text-slate-800">{money(row.received)}</p>
                          <p className="text-xs text-slate-500">Committed {money(row.committed)} · due {money(row.due)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className={`${cardClass} p-5`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-slate-800">Recent activity</h2>
                  <Link to={links.pnl} className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline">
                    Open Project P&L <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
                {!(data.activity || []).length ? (
                  <p className="mt-6 text-sm text-slate-500">Nothing has been posted to this project yet.</p>
                ) : (
                  <ol className="mt-4 space-y-3">
                    {data.activity.map((item, i) => (
                      <li key={`${item.date}-${item.title}-${i}`} className="flex gap-3">
                        <span className={`mt-1 size-2 shrink-0 rounded-full ${item.tone === 'amber' ? 'bg-amber-500' : 'bg-forest'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-medium text-slate-800">{item.title}</p>
                            <p className="text-xs tabular-nums text-slate-400">{fmtDate(item.date)}</p>
                          </div>
                          {item.text && <p className="text-xs text-slate-500">{item.text}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>
          )}

          {tab === 'costing' && (
            <section>
              <TabActions>
                <ActionLink to={links.addPurchase}>Add purchase</ActionLink>
                <ActionLink to={links.addExpense}>Add expense</ActionLink>
                <Link to={links.costing} className={`${btnOutline} h-8 text-xs`}>Open full costing</Link>
              </TabActions>
              <ProjectCostingView projectId={id} from={from} to={to} reloadKey={reloadKey} canGo={() => true} navigate={navigate} />
            </section>
          )}

          {tab === 'units' && (
            <section className="space-y-6">
              <TabActions>
                <ActionLink to={links.addUnit}>Add unit</ActionLink>
                <ActionLink to={links.addSale}>New sale</ActionLink>
                <Link to={links.installments} className={`${btnOutline} h-8 text-xs`}>Installment report</Link>
              </TabActions>
              <p className="text-sm leading-relaxed text-slate-600">Flats and land plots on this project, and the sales recorded against them. A sale is what the buyer agreed to pay.</p>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiCard label="Units available" value={Number(data.units?.available || 0)} icon={Landmark} tone="lime" />
                <KpiCard label="Sold / booked" value={`${Number(data.units?.sold || 0)} / ${Number(data.units?.booked || 0)}`} icon={Building2} />
                <KpiCard label="Sale value" value={money(data.sales?.total)} hint={`Collected ${money(data.sales?.collected)}`} icon={Wallet} />
                <KpiCard label="Overdue installments" value={Number(data.overdueInstallments || 0)} hint={money(data.overdueAmount)} icon={AlertTriangle} tone="amber" />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Units</h2>
                <MiniTable
                  columns={[
                    { key: 'unit', label: 'Unit', render: (r) => r.unit || r.code || '—' },
                    { key: 'status', label: 'Status', render: (r) => <Pill status={r.status} /> },
                    { key: 'size', label: 'Size', align: 'right', render: (r) => r.size || '—' },
                    { key: 'price', label: 'Price', align: 'right', render: (r) => money(r.price) },
                  ]}
                  rows={data.unitsList || []}
                  empty={{ title: 'No units on this project yet', text: 'Add a flat or land plot to start selling.', actionLabel: 'Add unit' }}
                  emptyAction={() => links.addUnit && navigate(links.addUnit)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Sales</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Sale', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'customer', label: 'Customer', render: (r) => r.customer || '—' },
                    { key: 'status', label: 'Status', render: (r) => <Pill status={r.status} /> },
                    { key: 'total', label: 'Total', align: 'right', render: (r) => money(r.total) },
                    { key: 'paid', label: 'Collected', align: 'right', render: (r) => money(r.paid) },
                    { key: 'due', label: 'Due', align: 'right', render: (r) => money(r.due) },
                  ]}
                  rows={data.sales?.rows || []}
                  empty={{ title: 'No sales yet', text: 'Record a flat or land sale to see collections here.', actionLabel: 'New sale' }}
                  emptyAction={() => links.addSale && navigate(links.addSale)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Overdue installments</h2>
                <MiniTable
                  columns={[
                    { key: 'saleCode', label: 'Sale', render: (r) => r.saleCode || '—' },
                    { key: 'customer', label: 'Customer', render: (r) => r.customer || '—' },
                    { key: 'date', label: 'Due date', render: (r) => fmtDate(r.date) },
                    { key: 'type', label: 'Type', render: (r) => r.type || 'Installment' },
                    { key: 'due', label: 'Due', align: 'right', render: (r) => money(r.due) },
                  ]}
                  rows={data.sales?.overdue || []}
                  empty={{ title: 'No overdue installments', text: 'Upcoming instalments will appear here when a payment is late.' }}
                />
              </div>
            </section>
          )}

          {tab === 'materials' && (
            <section className="space-y-6">
              <TabActions>
                <ActionLink to={links.addPurchase}>Add purchase</ActionLink>
                <ActionLink to={links.addUsage}>Record usage</ActionLink>
                <ActionLink to={links.addTransfer}>Stock transfer</ActionLink>
              </TabActions>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <KpiCard label="Purchased (in P&L)" value={money(data.materials?.purchasedValue)} hint="Material cost on Project P&L" icon={Package} />
                <KpiCard label="Used on project" value={money(data.materials?.usedValue)} hint="Material usage (not a second cost)" icon={Package} tone="lime" />
                <KpiCard label="Transfers" value={Number((data.materials?.transfers || []).length)} hint="In and out of this project" icon={Package} tone="slate" />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Purchases</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Purchase', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'total', label: 'Total', align: 'right', render: (r) => money(r.total) },
                    { key: 'paid', label: 'Paid', align: 'right', render: (r) => money(r.paid) },
                    { key: 'due', label: 'Due', align: 'right', render: (r) => money(r.due) },
                  ]}
                  rows={data.materials?.purchases || []}
                  empty={{ title: 'No purchases yet', text: 'Buy materials for this project to see them here and on Project P&L.', actionLabel: 'Add purchase' }}
                  emptyAction={() => links.addPurchase && navigate(links.addPurchase)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Usage</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Usage', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'work', label: 'Work', render: (r) => r.work || '—' },
                    { key: 'total', label: 'Value', align: 'right', render: (r) => money(r.total) },
                  ]}
                  rows={data.materials?.usages || []}
                  empty={{ title: 'No material usage yet', text: 'Record materials used on site to keep stock moving.', actionLabel: 'Record usage' }}
                  emptyAction={() => links.addUsage && navigate(links.addUsage)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Stock transfers</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Transfer', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'direction', label: 'Direction', render: (r) => (r.direction === 'in' ? 'Transferred in' : 'Transferred out') },
                  ]}
                  rows={data.materials?.transfers || []}
                  empty={{ title: 'No stock transfers', text: 'Move stock between projects when you need to shift materials.' }}
                />
              </div>
            </section>
          )}

          {tab === 'requisitions' && (
            <section className="space-y-6">
              <TabActions>
                <ActionLink to={links.addFundReq}>Fund requisition</ActionLink>
                <ActionLink to={links.addMaterialReq}>Material requisition</ActionLink>
                <ActionLink to={links.addServiceReq}>Service requisition</ActionLink>
              </TabActions>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Fund requisitions</h2>
                <MiniTable
                  columns={[
                    { key: 'reference', label: 'Reference', render: (r) => r.reference || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'purpose', label: 'Purpose', render: (r) => r.purpose || r.category || '—' },
                    { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount) },
                    { key: 'paid', label: 'Paid', align: 'right', render: (r) => money(r.paid) },
                    { key: 'status', label: 'Status', render: (r) => <Pill status={r.status} /> },
                  ]}
                  rows={data.requisitions?.fund || []}
                  empty={{ title: 'No fund requisitions', text: 'Request project funds when a payment needs approval.', actionLabel: 'Fund requisition' }}
                  emptyAction={() => links.addFundReq && navigate(links.addFundReq)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Material requisitions</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Code', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'work', label: 'Work', render: (r) => r.work || '—' },
                    { key: 'total', label: 'Total', align: 'right', render: (r) => money(r.total) },
                    { key: 'status', label: 'Status', render: (r) => <Pill status={r.status} /> },
                  ]}
                  rows={data.requisitions?.material || []}
                  empty={{ title: 'No material requisitions', text: 'Request materials for this project from the warehouse or a supplier.' }}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Service / work requisitions</h2>
                <MiniTable
                  columns={[
                    { key: 'code', label: 'Code', render: (r) => r.code || '—' },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'work', label: 'Work', render: (r) => r.work || '—' },
                    { key: 'status', label: 'Status', render: (r) => r.status || '—' },
                  ]}
                  rows={data.requisitions?.service || []}
                  empty={{ title: 'No service requisitions', text: 'Request contractor or service work for this project.' }}
                />
              </div>
            </section>
          )}

          {tab === 'expenses' && (
            <section className="space-y-4">
              <TabActions>
                <ActionLink to={links.addExpense}>Add expense</ActionLink>
                <Link to={links.pnl} className={`${btnOutline} h-8 text-xs`}>See on Project P&L</Link>
              </TabActions>
              <p className="text-sm leading-relaxed text-slate-600">Other money spent on this project. The name is what it was for. If a payment names an account, that is shown as “paid from”, not as a debit or credit line.</p>
              <MiniTable
                columns={[
                  { key: 'reference', label: 'Reference', render: (r) => r.reference || '—' },
                  { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                  { key: 'source', label: 'Record', render: (r) => r.source },
                  { key: 'head', label: 'What it was for', render: (r) => (
                    <span>
                      <span className="block">{r.head || '—'}</span>
                      {r.paidFrom ? <span className="block text-xs text-slate-400">Paid from {r.paidFrom}</span> : null}
                    </span>
                  ) },
                  { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount) },
                  { key: 'status', label: 'Status', render: (r) => r.status || '—' },
                ]}
                rows={data.expenses || []}
                empty={{ title: 'No expenses yet', text: 'Project expenses and payment vouchers booked to this project will show here.', actionLabel: 'Add expense' }}
                emptyAction={() => links.addExpense && navigate(links.addExpense)}
              />
            </section>
          )}

          {tab === 'parties' && (
            <section className="space-y-6">
              <TabActions>
                <ActionLink to={links.addAgreement}>New agreement</ActionLink>
                <Link to={links.partyList} className={`${btnOutline} h-8 text-xs`}>Party list</Link>
              </TabActions>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Agreements</h2>
                <MiniTable
                  columns={[
                    { key: 'title', label: 'Agreement', render: (r) => (r.href ? <Link to={r.href} className="font-medium text-forest hover:underline">{r.title || r.reference || 'Agreement'}</Link> : (r.title || r.reference || 'Agreement')) },
                    { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                    { key: 'reference', label: 'Reference', render: (r) => r.reference || '—' },
                    { key: 'parties', label: 'Parties', render: (r) => (r.parties || []).map((p) => p.name).filter(Boolean).join(', ') || '—' },
                  ]}
                  rows={data.agreements || []}
                  empty={{ title: 'No agreements for this project', text: 'Agreements are linked by the project name on the agreement form.', actionLabel: 'New agreement' }}
                  emptyAction={() => links.addAgreement && navigate(links.addAgreement)}
                />
              </div>
              <div>
                <h2 className="mb-3 text-sm font-semibold text-slate-800">Parties on bills</h2>
                <MiniTable
                  columns={[
                    { key: 'name', label: 'Name', render: (r) => r.name || '—' },
                    { key: 'type', label: 'Type', render: (r) => r.type || '—' },
                    { key: 'phone', label: 'Phone', render: (r) => r.phone || '—' },
                    { key: 'source', label: 'Source', render: (r) => r.source || '—' },
                  ]}
                  rows={data.parties || []}
                  empty={{ title: 'No bill parties yet', text: 'Contractors and labour parties appear here once their bills are booked to this project.' }}
                />
              </div>
            </section>
          )}

          {tab === 'funding' && (
            <section className="space-y-6">
              <p className="text-sm leading-relaxed text-slate-600">Investor cash on this project. Committed is the agreed amount. Received is money actually collected. Payouts are completed returns and profit distributions. Net funding is received minus payouts, matching Project P&L.</p>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiCard label="Committed" value={money(data.funding?.committed)} hint="Agreed investor capital" icon={Landmark} />
                <KpiCard label="Received" value={money(data.funding?.received)} hint="Cash collected from investors" icon={Wallet} tone="lime" />
                <KpiCard label="Still due" value={money(data.funding?.due)} hint="Committed minus received" icon={AlertTriangle} tone="amber" />
                <KpiCard label="Net funding" value={money(data.funding?.net)} hint="Received minus payouts" icon={Building2} tone="forest" />
              </div>
              <div className={`${cardClass} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-800">Settle investors</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Pay remaining principal and profit share from a listed Bank or Cash account, then mark the project Completed.
                    </p>
                  </div>
                  <button type="button" className={btnPrimary} onClick={() => setCloseoutOpen(true)}>
                    Settle investors
                  </button>
                </div>
              </div>
              <MiniTable
                columns={[
                  { key: 'investorName', label: 'Investor', render: (r) => r.investorName || '—' },
                  { key: 'investmentCode', label: 'Investment', render: (r) => r.investmentCode || '—' },
                  { key: 'investmentDate', label: 'Date', render: (r) => fmtDate(r.investmentDate) },
                  { key: 'typeLabel', label: 'Return', render: (r) => [r.typeLabel || r.type, r.returnRate].filter(Boolean).join(' · ') || '—' },
                  { key: 'status', label: 'Status', render: (r) => <Pill status={r.status} /> },
                  { key: 'committed', label: 'Committed', align: 'right', render: (r) => money(r.committed) },
                  { key: 'received', label: 'Received', align: 'right', render: (r) => money(r.received) },
                  { key: 'due', label: 'Due', align: 'right', render: (r) => money(r.due) },
                  { key: 'paymentMethod', label: 'Paid by', render: (r) => [r.paymentMethod, r.paymentAccount].filter(Boolean).join(' · ') || '—' },
                  { key: 'paidOut', label: 'Payouts', align: 'right', render: (r) => money(r.paidOut) },
                  { key: 'net', label: 'Net', align: 'right', render: (r) => money(r.net) },
                ]}
                rows={data.funding?.investors || []}
                empty={{ title: 'No investors on this project', text: 'Record an investment against this project to see committed and received cash here.' }}
              />
            </section>
          )}

          {tab === 'documents' && (
            <section>
              <p className="mb-4 text-sm text-slate-500">These are files already attached to this project, its purchases, sales, usage and expenses. There is no separate document library yet.</p>
              <MiniTable
                columns={[
                  { key: 'kind', label: 'Type', render: (r) => r.kind },
                  { key: 'title', label: 'Title', render: (r) => r.title || '—' },
                  { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
                  { key: 'url', label: 'File', render: (r) => (r.url === 'stored' ? 'Saved on the project' : (r.href ? <Link to={r.href} className="text-forest hover:underline">Open related record</Link> : 'Attached')) },
                ]}
                rows={data.documents || []}
                empty={{ title: 'No attachments yet', text: 'When you add a photo or file on a purchase, sale, expense or the project itself, it will be listed here.' }}
              />
            </section>
          )}
        </>
      )}

      <ProjectMilestoneModal
        projectId={id}
        kind={milestoneKind}
        open={!!milestoneKind}
        onClose={() => setMilestoneKind('')}
        onChanged={() => setReloadKey((k) => k + 1)}
      />

      <ProjectCloseoutModal
        projectId={id}
        open={closeoutOpen}
        onClose={() => setCloseoutOpen(false)}
        onChanged={() => setReloadKey((k) => k + 1)}
      />

      <DeleteProjectModal
        project={pendingDelete ? { id: Number(id), name: project.name, code: project.code } : null}
        onClose={() => setPendingDelete(false)}
        onDeleted={(result) => {
          setPendingDelete(false);
          navigate('/project-module/projects', {
            state: { toast: `${result?.name || project.name || 'Project'} deleted.` },
          });
        }}
      />
    </PageShell>
  );
}
