// Shared layout for the module dashboards (Project, Inventory, Accounts, HRM, CRM).
// The company overview does not use this.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RefreshCw } from 'lucide-react';
import api from '../../api/axios';
import Topbar from '../Topbar';
import { formatCount, formatTaka } from './dashboardUtils';
import { canOpenLink, readStoredUser } from '../../config/permissions';
import { EmptyState, ErrorState, Skeleton } from './DashboardKit';
import { SummaryCard, WCard, ghostButton } from '../workspace/workspaceKit';

export const PIE_COLORS = ['#0d5965', '#f29a0f', '#1a8291', '#b15e0b', '#72bcc6', '#0b6a4c', '#be123c', '#5f6979'];

const RANGES = [
  ['today', 'Today'],
  ['weekly', 'Week'],
  ['monthly', 'Month'],
  ['yearly', 'Year'],
  ['all', 'All'],
];

export function useBoard(path, range) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback((quiet) => {
    const id = ++seq.current;
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError('');
    api.get(path, { params: range ? { range } : undefined })
      .then((r) => {
        if (id !== seq.current) return;
        setData(r.data || null);
      })
      .catch((e) => {
        if (id !== seq.current) return;
        setData(null);
        setError(e.response?.data?.message || 'Could not load this dashboard.');
      })
      .finally(() => {
        if (id !== seq.current) return;
        setLoading(false);
        setRefreshing(false);
      });
  }, [path, range]);

  useEffect(() => { load(false); }, [load]);
  return { data, error, loading, refreshing, reload: () => load(true) };
}

export function DashFrame({ nav, title, description, actions, children }) {
  return (
    <div className="min-h-screen w-full bg-cream text-left">
      <Topbar />
      <main className="mx-auto w-full max-w-[1400px] space-y-5 px-4 py-5 sm:px-6">
        {nav}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[26px]">{title}</h1>
            {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  );
}

export function RangeTabs({ value, onChange }) {
  return (
    <div className="inline-flex rounded-full bg-stone-200/70 p-1" role="tablist" aria-label="Date range">
      {RANGES.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
            value === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function RefreshButton({ refreshing, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={refreshing} className={ghostButton}>
      <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
      {refreshing ? 'Refreshing' : 'Refresh'}
    </button>
  );
}

export function KpiRow({ children, cols = 5 }) {
  const span = cols === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-5';
  return <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${span}`}>{children}</div>;
}

export function Kpi({ to, ...props }) {
  const dest = to && canOpenLink(readStoredUser(), to) ? to : undefined;
  return <SummaryCard {...props} to={dest} />;
}

export function Panel(props) {
  return <WCard {...props} />;
}

export function KpiSkeleton({ count = 5 }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => <Skeleton key={i} className="h-[108px]" />)}
    </div>
  );
}

function compact(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${(n / 1000).toFixed(0)}k`;
  return String(Math.round(n));
}

function MoneyTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-slate-700">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="tabular-nums" style={{ color: p.color || p.fill }}>
          {p.name}: {formatTaka(p.value)}
        </p>
      ))}
    </div>
  );
}

const tick = { fontSize: 11, fill: '#5f6979' };

export function MoneyBars({ data, bars, height = 260 }) {
  const empty = !data?.length || data.every((row) => bars.every((b) => !Number(row[b.key])));
  if (empty) return <EmptyState title="Nothing in this period" description="Try a wider range, such as This year or All." />;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e2e5ea" vertical={false} />
          <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis tick={tick} axisLine={false} tickLine={false} width={44} tickFormatter={compact} />
          <Tooltip content={<MoneyTip />} />
          {bars.map((b) => (
            <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.color} radius={[3, 3, 0, 0]} maxBarSize={26} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CountBars({ data, dataKey, name, color = '#0d5965', height = 240 }) {
  const empty = !data?.length || data.every((row) => !Number(row[dataKey]));
  if (empty) return <EmptyState title="Nothing to chart yet" />;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e2e5ea" vertical={false} />
          <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} />
          <YAxis tick={tick} axisLine={false} tickLine={false} width={32} allowDecimals={false} />
          <Tooltip formatter={(v) => [formatCount(v), name]} />
          <Bar dataKey={dataKey} name={name} fill={color} radius={[3, 3, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MixPie({ data, format = formatTaka }) {
  if (!data?.length) return <EmptyState title="No breakdown yet" description="This fills in once there is something to split." />;
  return (
    <div className="h-[260px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={56} outerRadius={82} paddingAngle={2} stroke="none">
            {data.map((d, i) => <Cell key={d.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v, n) => [format(v), n]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DataTable({ columns, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead>
          <tr className="border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {columns.map((c) => (
              <th key={c.key} className={`px-5 py-2.5 font-semibold ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id || i} className="border-b border-stone-50 last:border-0">
              {columns.map((c) => (
                <td key={c.key} className={`px-5 py-2.5 align-middle text-slate-700 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TextLink({ to, children }) {
  if (!canOpenLink(readStoredUser(), to)) return null;
  return (
    <Link to={to} className="text-xs font-semibold text-forest hover:underline">
      {children}
    </Link>
  );
}

export { ErrorState, formatCount, formatTaka };
