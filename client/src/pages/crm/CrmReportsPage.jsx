import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Phone, UserCheck, Users } from 'lucide-react';
import api from '../../api/axios';
import KpiLink, { MiniBar, KPI_TONE } from '../../components/KpiLink';
import {
  ErrorBanner, PageHeader, PageShell, cardClass,
} from '../../components/inventory/AdjustmentKit';
import { errText } from './crmUi';

export default function CrmReportsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/reports')
      .then((res) => setData(res.data))
      .catch((err) => setError(errText(err, 'Could not load the report.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);
  const total = data?.total || 0;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Reports' }]}
        title="CRM reports"
        subtitle="Where clients came from, who owns them, and what is still open."
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiLink to="/crm/clients" label="Clients" value={loading ? '—' : total} icon={Users} tone="forest" loading={loading} />
        <KpiLink to="/crm/clients" label="Converted" value={loading ? '—' : data?.converted ?? 0} hint="Linked to a customer" icon={UserCheck} tone="lime" loading={loading} bar={<MiniBar value={data?.converted} total={total} color={KPI_TONE.lime.bar} />} />
        <KpiLink to="/crm/calls" label="Calls this month" value={loading ? '—' : data?.callsThisMonth ?? 0} icon={Phone} tone="slate" loading={loading} />
        <KpiLink to="/crm/follow-ups?due=overdue" label="Follow-ups due" value={loading ? '—' : data?.followUpsDue ?? 0} icon={BarChart3} tone="amber" loading={loading} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Chart title="By source" data={data?.bySource} loading={loading} />
        <Chart title="By stage" data={data?.byStatus} loading={loading} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Table title="By staff" rows={data?.byAssignee} loading={loading} />
        <Table title="By type" rows={data?.byType} loading={loading} />
      </div>
      <p className="text-sm text-slate-500">
        Upcoming visits: {loading ? '—' : data?.visitsUpcoming ?? 0}. The older lead board is still available from Dashboards.
      </p>
    </PageShell>
  );
}

function Chart({ title, data, loading }) {
  return (
    <section className={`${cardClass} p-4`}>
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 h-56">
        {loading ? <div className="h-full animate-pulse rounded-xl bg-stone-100" /> : !(data || []).length ? (
          <p className="text-sm text-slate-500">Nothing to chart yet.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ left: 16 }}>
              <CartesianGrid stroke="#e7e5e4" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: '#64748b' }} />
              <Tooltip />
              <Bar dataKey="value" name="Clients" fill="#0d5965" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

function Table({ title, rows, loading }) {
  return (
    <section className={`${cardClass} p-4`}>
      <h2 className="mb-2 text-sm font-semibold text-slate-900">{title}</h2>
      {loading ? <div className="h-24 animate-pulse rounded-xl bg-stone-100" /> : !(rows || []).length ? (
        <p className="text-sm text-slate-500">No rows yet.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {rows.map((row) => (
            <li key={row.name} className="flex justify-between py-2">
              <span>{row.name}</span>
              <span className="font-semibold tabular-nums">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
