import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Phone, Search } from 'lucide-react';
import api from '../../api/axios';
import KpiLink from '../../components/KpiLink';
import {
  EmptyState, ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { CALL_METHODS, CALL_OUTCOMES, LEAD_STATUSES, PRIORITIES, ClientLink, errText } from './crmUi';

export default function CrmCallsPage() {
  const [params] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [outcome, setOutcome] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    clientId: params.get('client') || '',
    outcome: 'Answered',
    method: 'Call',
    direction: 'outgoing',
    leadStatus: 'Followup',
    notes: '',
    dueDate: '',
    priority: 'Medium',
  });

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/calls', { params: { q, outcome } })
      .then((res) => setRows(res.data || []))
      .catch((err) => setError(errText(err, 'Could not load calls.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [outcome]);
  useEffect(() => {
    api.get('/crm/clients', { params: { limit: 200 } }).then((res) => setClients(res.data.rows || [])).catch(() => {});
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/crm/calls', { ...form, clientId: Number(form.clientId) });
      setForm((f) => ({ ...f, notes: '', dueDate: '' }));
      load();
    } catch (err) {
      setError(errText(err, 'Could not save the call.'));
    } finally {
      setBusy(false);
    }
  }

  const answered = rows.filter((r) => r.outcome === 'Answered').length;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Calls' }]}
        title="Call log"
        subtitle="Record what was said. A due date also creates a follow-up."
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiLink to="/crm/calls" label="Calls shown" value={loading ? '—' : rows.length} icon={Phone} tone="forest" loading={loading} />
        <KpiLink to="/crm/calls" label="Answered" value={loading ? '—' : answered} icon={Phone} tone="lime" loading={loading} />
        <KpiLink to="/crm/follow-ups" label="Follow-ups" value="Open" hint="See what is still due" icon={Phone} tone="amber" />
      </div>
      <form onSubmit={save} className={`${cardClass} grid grid-cols-1 gap-3 p-4 sm:grid-cols-2`}>
        <h2 className="text-sm font-semibold text-slate-900 sm:col-span-2">1. Log a call</h2>
        <select className={inputClass} value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))} required>
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ''}</option>)}
        </select>
        <select className={inputClass} value={form.outcome} onChange={(e) => setForm((f) => ({ ...f, outcome: e.target.value }))}>
          {CALL_OUTCOMES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select className={inputClass} value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
          {CALL_METHODS.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select className={inputClass} value={form.leadStatus} onChange={(e) => setForm((f) => ({ ...f, leadStatus: e.target.value }))}>
          <option value="">Interest not set</option>
          {LEAD_STATUSES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select className={inputClass} value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value }))}>
          <option value="outgoing">Outgoing</option>
          <option value="incoming">Incoming</option>
        </select>
        <input className={inputClass} type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} aria-label="Follow-up date" />
        <select className={inputClass} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} aria-label="Priority">
          {PRIORITIES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <input className={inputClass} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="What was said" />
        <button className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Save call'}</button>
      </form>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); load(); }}>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, or note" />
        </div>
        <select className={`${inputClass} w-auto`} value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome">
          <option value="">All outcomes</option>
          {CALL_OUTCOMES.map((v) => <option key={v}>{v}</option>)}
        </select>
        <button className="h-10 rounded-lg border border-stone-200 bg-white px-3 text-sm font-semibold" type="submit">Search</button>
      </form>
      <section className={cardClass}>
        {loading ? <div className="h-32 animate-pulse" /> : !rows.length ? (
          <EmptyState title="No calls yet" text="Log the first call above." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ClientLink id={row.clientId} name={row.clientName} code={row.clientCode} />
                  <span className="text-xs text-slate-500">{row.outcome} · {row.method} · {row.leadStatus || '—'}</span>
                </div>
                {row.notes ? <p className="mt-1 text-slate-600">{row.notes}</p> : null}
                <p className="text-xs text-slate-400">{row.userName} · {row.createdAt ? new Date(row.createdAt).toLocaleString('en-GB') : ''}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
