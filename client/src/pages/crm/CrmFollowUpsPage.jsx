import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../../api/axios';
import KpiLink from '../../components/KpiLink';
import {
  EmptyState, ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { PRIORITIES, ClientLink, errText } from './crmUi';

export default function CrmFollowUpsPage() {
  const [params, setParams] = useSearchParams();
  const due = params.get('due') || '';
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ clientId: '', dueDate: '', priority: 'Medium', notes: '' });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/follow-ups', { params: due ? { due } : {} })
      .then((res) => setRows(res.data || []))
      .catch((err) => setError(errText(err, 'Could not load follow-ups.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [due]);
  useEffect(() => {
    api.get('/crm/clients', { params: { limit: 200 } }).then((res) => setClients(res.data.rows || [])).catch(() => {});
  }, []);

  const counts = {
    all: rows.length,
    overdue: rows.filter((r) => r.status === 'pending' && r.dueDate < today()).length,
    today: rows.filter((r) => r.dueDate === today()).length,
    done: rows.filter((r) => r.status === 'completed').length,
  };

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/crm/follow-ups', { ...form, clientId: Number(form.clientId) });
      setForm({ clientId: '', dueDate: '', priority: 'Medium', notes: '' });
      setOpen(false);
      load();
    } catch (err) {
      setError(errText(err, 'Could not save the follow-up.'));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(row, status) {
    try {
      await api.put(`/crm/follow-ups/${row.id}`, { status });
      load();
    } catch (err) {
      setError(errText(err, 'Could not update that follow-up.'));
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Follow-ups' }]}
        title="Follow-ups"
        subtitle="Calls and visits you still need to make. Overdue ones stay at the top of the due list."
      >
        <button type="button" className={btnPrimary} onClick={() => setOpen((v) => !v)}><Plus className="size-4" /> Add follow-up</button>
      </PageHeader>
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiLink to="/crm/follow-ups" label="In this list" value={loading ? '—' : rows.length} icon={Plus} tone="forest" loading={loading} />
        <KpiLink to="/crm/follow-ups?due=overdue" label="Overdue" value={loading || due ? '—' : counts.overdue} hint="Open the overdue filter" icon={Plus} tone="amber" loading={loading} />
        <KpiLink to="/crm/follow-ups?due=today" label="Today" value={loading || due ? '—' : counts.today} icon={Plus} tone="slate" loading={loading} />
        <KpiLink to="/crm/clients" label="Clients" value={clients.length || '—'} icon={Plus} tone="lime" />
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[['', 'All'], ['overdue', 'Overdue'], ['today', 'Today'], ['upcoming', 'Upcoming']].map(([key, label]) => (
          <button key={label} type="button" onClick={() => setParams(key ? { due: key } : {})} className={`rounded-full px-3 py-1 ${due === key ? 'bg-forest text-white' : 'bg-white text-slate-600 ring-1 ring-stone-200'}`}>{label}</button>
        ))}
      </div>
      {open && (
        <form onSubmit={save} className={`${cardClass} grid grid-cols-1 gap-3 p-4 sm:grid-cols-2`}>
          <h2 className="text-sm font-semibold text-slate-900 sm:col-span-2">1. New follow-up</h2>
          <select className={inputClass} value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))} required>
            <option value="">Choose a client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className={inputClass} type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} required />
          <select className={inputClass} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
          <input className={inputClass} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="What to cover" />
          <button className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Save follow-up'}</button>
        </form>
      )}
      <section className={cardClass}>
        {loading ? <div className="h-32 animate-pulse" /> : !rows.length ? (
          <EmptyState title="No follow-ups here" text="Add one with a due date, or switch the filter." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <ClientLink id={row.clientId} name={row.clientName} code={row.clientCode} />
                  <p className="text-xs text-slate-400">{row.dueDate} · {row.priority} · {row.clientPhone || 'No phone'} · {row.status}</p>
                  {row.notes ? <p className="text-slate-600">{row.notes}</p> : null}
                </div>
                <div className="flex gap-2">
                  {row.status !== 'completed' && <button type="button" className="text-xs font-semibold text-emerald-700" onClick={() => setStatus(row, 'completed')}>Done</button>}
                  {row.status === 'pending' && <button type="button" className="text-xs font-semibold text-amber-700" onClick={() => setStatus(row, 'missed')}>Missed</button>}
                  <button type="button" className="text-xs font-semibold text-rose-600" onClick={async () => { await api.delete(`/crm/follow-ups/${row.id}`); load(); }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-slate-400">Lead follow-ups from the older list are still at <Link className="text-petrol-700" to="/crm-module/call-center/follow-up">Lead follow-ups</Link>.</p>
    </PageShell>
  );
}

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
}
