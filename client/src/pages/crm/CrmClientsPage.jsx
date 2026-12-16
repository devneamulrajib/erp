import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import api from '../../api/axios';
import {
  EmptyState, ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { SOURCES, STATUSES, TYPES, PRIORITIES, StatusPill, errText, money } from './crmUi';

export default function CrmClientsPage() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState(params.get('q') || '');
  const [busyId, setBusyId] = useState(null);

  const status = params.get('status') || '';
  const source = params.get('source') || '';
  const type = params.get('type') || '';
  const priority = params.get('priority') || '';
  const assigned = params.get('assigned') || '';

  const load = () => {
    setLoading(true);
    setError('');
    api.get('/crm/clients', { params: { q, status, source, type, priority, assigned, limit: 200 } })
      .then((res) => {
        setRows(res.data.rows || []);
        setTotal(res.data.total || 0);
      })
      .catch((err) => setError(errText(err, 'Could not load clients.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [status, source, type, priority, assigned]);

  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  async function remove(row) {
    if (!window.confirm(`Delete ${row.name}? This does not delete the accounting customer.`)) return;
    setBusyId(row.id);
    try {
      await api.delete(`/crm/clients/${row.id}`);
      load();
    } catch (err) {
      setError(errText(err, 'Could not delete that client.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Clients' }]}
        title="Clients"
        subtitle="Search, filter, and open a person in the pipeline."
      >
        <Link to="/crm/clients/new" className={btnPrimary}><Plus className="size-4" /> Add client</Link>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); load(); }}>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, email, code, or tag" />
        </div>
        <select className={`${inputClass} w-auto`} value={status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Stage">
          <option value="">All stages</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className={`${inputClass} w-auto`} value={source} onChange={(e) => setFilter('source', e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {SOURCES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className={`${inputClass} w-auto`} value={type} onChange={(e) => setFilter('type', e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {TYPES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className={`${inputClass} w-auto`} value={priority} onChange={(e) => setFilter('priority', e.target.value)} aria-label="Priority">
          <option value="">Any priority</option>
          {PRIORITIES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className={`${inputClass} w-auto`} value={assigned} onChange={(e) => setFilter('assigned', e.target.value)} aria-label="Assignment">
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="none">Unassigned</option>
        </select>
        <button type="submit" className="h-10 rounded-lg border border-stone-200 bg-white px-3 text-sm font-semibold text-slate-700">Search</button>
      </form>

      <section className={cardClass}>
        {loading ? <div className="h-40 animate-pulse" /> : !rows.length ? (
          <EmptyState title="No clients match" text="Add a client, or clear the filters." actionLabel="Add client" onAction={() => { window.location.href = '/crm/clients/new'; }} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-stone-100 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">Stage</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Budget</th>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-stone-50 last:border-0">
                    <td className="px-4 py-3">
                      <Link to={`/crm/clients/${row.id}`} className="font-semibold text-slate-900 hover:text-petrol-800">{row.name}</Link>
                      <p className="text-xs text-slate-400">{[row.code, row.phone, row.type].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                    <td className="px-4 py-3 text-slate-600">{row.source || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{money(row.budgetMin)} – {money(row.budgetMax)}</td>
                    <td className="px-4 py-3 text-slate-600">{row.assignedUserName || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/crm/clients/${row.id}/edit`} className="mr-3 text-xs font-semibold text-petrol-700">Edit</Link>
                      <button type="button" className="text-xs font-semibold text-rose-600 disabled:opacity-50" disabled={busyId === row.id} onClick={() => remove(row)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && rows.length > 0 && <p className="border-t border-stone-100 px-4 py-2 text-xs text-slate-400">{total} client{total === 1 ? '' : 's'}</p>}
      </section>
    </PageShell>
  );
}
