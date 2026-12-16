import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Phone, Plus, Trophy, UserPlus, Users } from 'lucide-react';
import api from '../../api/axios';
import KpiLink, { MiniBar, KPI_TONE } from '../../components/KpiLink';
import {
  ErrorBanner, PageHeader, PageShell, cardClass,
} from '../../components/inventory/AdjustmentKit';
import { errText, StatusPill } from './crmUi';

const COLORS = ['#0d5965', '#d97706', '#0284c7', '#0b6a4c', '#e11d48', '#64748b'];

export default function CrmHome() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/summary')
      .then((res) => setData(res.data))
      .catch((err) => setError(errText(err, 'Could not load the CRM.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);
  const total = data?.total || 0;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM' }]}
        title="CRM"
        subtitle="Clients, follow-ups that are due, and how new people arrived."
      >
        <Link to="/crm/clients/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white hover:bg-forest-900">
          <Plus className="size-4" /> Add client
        </Link>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiLink to="/crm/clients" label="Open clients" value={loading ? '—' : data?.open ?? 0} hint={loading ? '' : `${total} in total`} icon={Users} tone="forest" loading={loading} bar={<MiniBar value={data?.open} total={total} color={KPI_TONE.forest.bar} />} />
        <KpiLink to="/crm/clients" label="New this month" value={loading ? '—' : data?.newThisMonth ?? 0} hint="Asia/Dhaka" icon={UserPlus} tone="lime" loading={loading} />
        <KpiLink to="/crm/clients?status=Booking%20Completed" label="Booked" value={loading ? '—' : data?.won ?? 0} hint={loading ? '' : `${data?.converted || 0} linked to a customer`} icon={Trophy} tone="slate" loading={loading} />
        <KpiLink to="/crm/follow-ups?due=overdue" label="Follow-ups due" value={loading ? '—' : data?.followUpsDue ?? 0} hint="Due today or earlier" icon={Phone} tone="amber" loading={loading} bar={<MiniBar value={data?.followUpsDue} total={Math.max(data?.followUpsDue || 0, 1)} color={KPI_TONE.amber.bar} />} />
        <KpiLink to="/crm/clients?assigned=none" label="Unassigned" value={loading ? '—' : data?.unassigned ?? 0} hint="Nobody has claimed them" icon={Users} tone="rose" loading={loading} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <section className={`${cardClass} p-4 xl:col-span-3`}>
          <h2 className="text-sm font-semibold text-slate-900">New clients</h2>
          <p className="text-xs text-slate-400">Last six months</p>
          <div className="mt-3 h-56">
            {loading ? <div className="h-full animate-pulse rounded-xl bg-stone-100" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.trend || []}>
                  <CartesianGrid stroke="#e7e5e4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} width={28} />
                  <Tooltip />
                  <Bar dataKey="clients" name="Clients" fill="#0d5965" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className={`${cardClass} p-4 xl:col-span-2`}>
          <h2 className="text-sm font-semibold text-slate-900">By stage</h2>
          <div className="mt-3 h-56">
            {loading ? <div className="h-full animate-pulse rounded-xl bg-stone-100" /> : !(data?.byStatus || []).some((r) => r.value) ? (
              <p className="text-sm text-slate-500">No clients yet. Add one to start the pipeline.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.byStatus.filter((r) => r.value)} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72}>
                    {data.byStatus.filter((r) => r.value).map((row, i) => <Cell key={row.name} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={`${cardClass} p-4`}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Follow-ups due</h2>
            <Link to="/crm/follow-ups" className="text-xs font-semibold text-petrol-700">All follow-ups</Link>
          </div>
          {!loading && !(data?.followUps || []).length ? <p className="text-sm text-slate-500">Nothing is due.</p> : (
            <ul className="divide-y divide-stone-100">
              {(data?.followUps || []).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link to={`/crm/clients/${row.clientId}`} className="font-medium text-slate-900 hover:text-petrol-800">{row.name}</Link>
                  <span className="text-slate-500">{row.date}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={`${cardClass} p-4`}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent clients</h2>
            <Link to="/crm/clients" className="text-xs font-semibold text-petrol-700">All clients</Link>
          </div>
          {!loading && !(data?.recent || []).length ? <p className="text-sm text-slate-500">No clients yet.</p> : (
            <ul className="divide-y divide-stone-100">
              {(data?.recent || []).map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link to={`/crm/clients/${row.id}`} className="font-medium text-slate-900 hover:text-petrol-800">{row.name}</Link>
                  <StatusPill status={row.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageShell>
  );
}
