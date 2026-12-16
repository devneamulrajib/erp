import { useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import api from '../../api/axios';
import KpiLink from '../../components/KpiLink';
import {
  EmptyState, ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { ClientLink, errText } from './crmUi';

export default function CrmTransfersPage() {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ clientId: '', toUserId: '', reason: '' });

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/transfers')
      .then((res) => setRows(res.data || []))
      .catch((err) => setError(errText(err, 'Could not load transfers.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);
  useEffect(() => {
    api.get('/crm/clients', { params: { limit: 200 } }).then((res) => setClients(res.data.rows || [])).catch(() => {});
    api.get('/crm/staff').then((res) => setStaff(res.data || [])).catch(() => {});
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/crm/transfers', { clientId: Number(form.clientId), toUserId: Number(form.toUserId), reason: form.reason });
      setForm({ clientId: '', toUserId: '', reason: '' });
      load();
    } catch (err) {
      setError(errText(err, 'Could not request the transfer.'));
    } finally {
      setBusy(false);
    }
  }

  async function decide(row, decision) {
    try {
      await api.post(`/crm/transfers/${row.id}/decide`, { decision });
      load();
    } catch (err) {
      setError(errText(err, 'Could not decide that transfer.'));
    }
  }

  const pending = rows.filter((r) => r.status === 'pending').length;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Transfers' }]}
        title="Transfers"
        subtitle="Ask a manager to move a client to another person."
      />
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiLink to="/crm/transfers" label="Requests" value={loading ? '—' : rows.length} icon={ArrowLeftRight} tone="forest" loading={loading} />
        <KpiLink to="/crm/transfers" label="Waiting" value={loading ? '—' : pending} hint="Not decided yet" icon={ArrowLeftRight} tone="amber" loading={loading} />
        <KpiLink to="/crm/clients?assigned=me" label="My clients" value="Open" icon={ArrowLeftRight} tone="slate" />
      </div>
      <form onSubmit={save} className={`${cardClass} grid grid-cols-1 gap-3 p-4 sm:grid-cols-2`}>
        <h2 className="text-sm font-semibold sm:col-span-2">1. Request a transfer</h2>
        <select className={inputClass} required value={form.clientId} onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}>
          <option value="">Client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className={inputClass} required value={form.toUserId} onChange={(e) => setForm((f) => ({ ...f, toUserId: e.target.value }))}>
          <option value="">Give to</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input className={`${inputClass} sm:col-span-2`} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Why" />
        <button className={btnPrimary} disabled={busy}>{busy ? 'Sending…' : 'Request transfer'}</button>
      </form>
      <section className={cardClass}>
        {loading ? <div className="h-32 animate-pulse" /> : !rows.length ? (
          <EmptyState title="No transfers" text="Request one when a client should move to someone else." />
        ) : (
          <ul className="divide-y divide-stone-100">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <ClientLink id={row.clientId} name={row.clientName} code={row.clientCode} />
                  <p className="text-xs text-slate-400">{row.fromUserName || 'Someone'} → {row.toUserName} · {row.status}</p>
                  {row.reason ? <p className="text-slate-600">{row.reason}</p> : null}
                </div>
                {row.status === 'pending' && (
                  <div className="flex gap-2">
                    <button type="button" className="text-xs font-semibold text-emerald-700" onClick={() => decide(row, 'approved')}>Approve</button>
                    <button type="button" className="text-xs font-semibold text-rose-600" onClick={() => decide(row, 'rejected')}>Reject</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
