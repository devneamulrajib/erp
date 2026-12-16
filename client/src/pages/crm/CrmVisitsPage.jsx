import { useEffect, useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import api from '../../api/axios';
import KpiLink from '../../components/KpiLink';
import {
  EmptyState, ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { ClientLink, errText } from './crmUi';

export default function CrmVisitsPage() {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: '', visitDate: '', visitTime: '', location: '', notes: '' });

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/visits', { params: status ? { status } : {} })
      .then((res) => setRows(res.data || []))
      .catch((err) => setError(errText(err, 'Could not load visits.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [status]);
  useEffect(() => {
    api.get('/crm/clients', { params: { limit: 200 } }).then((res) => setClients(res.data.rows || [])).catch(() => {});
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/crm/visits', { ...form, clientId: Number(form.clientId) });
      setForm({ clientId: '', visitDate: '', visitTime: '', location: '', notes: '' });
      setOpen(false);
      load();
    } catch (err) {
      setError(errText(err, 'Could not save the visit.'));
    } finally {
      setBusy(false);
    }
  }

  const upcoming = rows.filter((r) => r.status === 'upcoming').length;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Visits' }]}
        title="Visits"
        subtitle="Site visits booked with a client."
      >
        <button type="button" className={btnPrimary} onClick={() => setOpen((v) => !v)}><Plus className="size-4" /> Schedule visit</button>
      </PageHeader>
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiLink to="/crm/visits" label="In this list" value={loading ? '—' : rows.length} icon={MapPin} tone="forest" loading={loading} />
        <KpiLink to="/crm/visits" label="Upcoming" value={loading ? '—' : upcoming} icon={MapPin} tone="slate" loading={loading} />
        <KpiLink to="/crm/reports" label="Reports" value="Open" hint="Visits and sources" icon={MapPin} tone="lime" />
      </div>
      <div className="flex gap-2 text-sm">
        {[['', 'All'], ['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(([key, label]) => (
          <button key={label} type="button" onClick={() => setStatus(key)} className={`rounded-full px-3 py-1 ${status === key ? 'bg-forest text-white' : 'bg-white text-slate-600 ring-1 ring-stone-200'}`}>{label}</button>
        ))}
      </div>
      {open && (
        <form onSubmit={save} className={`${cardClass} grid grid-cols-1 gap-3 p-4 sm:grid-cols-2`}>
          <h2 className="text-sm font-semibold sm:col-span-2">1. New visit</h2>
          <select className={inputClass} required value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}>
            <option value="">Choose a client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className={inputClass} type="date" required value={form.visitDate} onChange={(e) => setForm((f) => ({ ...f, visitDate: e.target.value }))} />
          <input className={inputClass} value={form.visitTime} onChange={(e) => setForm((f) => ({ ...f, visitTime: e.target.value }))} placeholder="Time, e.g. 11:00" />
          <input className={inputClass} value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} placeholder="Where" />
          <input className={`${inputClass} sm:col-span-2`} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="What to show" />
          <button className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Save visit'}</button>
        </form>
      )}
      <section className={cardClass}>
        {loading ? <div className="h-32 animate-pulse" /> : !rows.length ? (
          <EmptyState title="No visits" text="Schedule one when a client wants to see a site." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <ClientLink id={row.clientId} name={row.clientName} />
                  <p className="text-xs text-slate-400">{row.visitDate}{row.visitTime ? ` · ${row.visitTime}` : ''} · {row.location || 'Location not set'} · {row.status}</p>
                </div>
                <div className="flex gap-2">
                  {row.status !== 'completed' && <button type="button" className="text-xs font-semibold text-emerald-700" onClick={async () => { await api.put(`/crm/visits/${row.id}`, { status: 'completed' }); load(); }}>Done</button>}
                  {row.status === 'upcoming' && <button type="button" className="text-xs font-semibold text-slate-500" onClick={async () => { await api.put(`/crm/visits/${row.id}`, { status: 'cancelled' }); load(); }}>Cancel</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
