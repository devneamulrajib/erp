import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../../api/axios';
import {
  ErrorBanner, PageHeader, PageShell, btnOutline, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { PRIORITIES, StatusPill, errText, money } from './crmUi';

export default function CrmClientProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [follow, setFollow] = useState({ dueDate: '', priority: 'Medium', notes: '' });
  const [nid, setNid] = useState('');
  const [assignee, setAssignee] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    api.get(`/crm/clients/${id}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(errText(err, 'Could not open this client.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [id]);
  useEffect(() => {
    api.get('/crm/staff').then((res) => setStaff(res.data || [])).catch(() => setStaff([]));
  }, []);

  async function act(label, fn) {
    setBusy(label);
    setError('');
    try {
      await fn();
      if (label !== 'delete') load();
    } catch (err) {
      setError(errText(err, 'That did not work.'));
    } finally {
      setBusy('');
    }
  }

  const client = data?.client;

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Clients', to: '/crm/clients' }, { label: client?.name || 'Client' }]}
        title={client?.name || 'Client'}
        subtitle={client ? `${client.code || 'No code'} · ${client.type} · ${client.source}` : 'Profile, notes, and what happens next.'}
      >
        {client && (
          <>
            <Link to={`/crm/clients/${id}/edit`} className={btnOutline}>Edit</Link>
            <Link to={`/crm/calls?client=${id}`} className={btnPrimary}>Log a call</Link>
          </>
        )}
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}
      {loading && !client ? <div className="h-40 animate-pulse rounded-2xl bg-stone-100" /> : client && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className={`${cardClass} space-y-3 p-4 lg:col-span-1`}>
            <StatusPill status={client.status} />
            <dl className="space-y-2 text-sm">
              <Row label="Phone" value={client.phone} />
              <Row label="Email" value={client.email} />
              <Row label="Company" value={client.company} />
              <Row label="Location" value={client.location} />
              <Row label="Budget" value={`${money(client.budgetMin)} – ${money(client.budgetMax)}`} />
              <Row label="Owner" value={client.assignedUserName || 'Unassigned'} />
              <Row label="Tags" value={client.tags} />
              <Row label="Land" value={client.reqLand} />
              <Row label="Flat" value={client.reqFlat} />
              <Row label="Facing" value={client.reqFacing} />
            </dl>
            {client.customer ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                Customer {client.customer.code} · {client.customer.name}
              </p>
            ) : (
              <form className="space-y-2" onSubmit={(e) => {
                e.preventDefault();
                act('convert', () => api.post(`/crm/clients/${id}/convert`, { nid }));
              }}>
                <p className="text-xs text-slate-500">Turn this client into an accounting customer. Phone is required.</p>
                <input className={inputClass} value={nid} onChange={(e) => setNid(e.target.value)} placeholder="NID, optional" />
                <button className={btnPrimary} disabled={!!busy} type="submit">{busy === 'convert' ? 'Converting…' : 'Convert to customer'}</button>
              </form>
            )}
            {!client.assignedUserId && (
              <button type="button" className={btnOutline} disabled={!!busy} onClick={() => act('claim', () => api.post(`/crm/clients/${id}/claim`))}>
                Claim this client
              </button>
            )}
            {staff.length > 0 && (
              <form className="flex gap-2" onSubmit={(e) => {
                e.preventDefault();
                act('assign', () => api.post(`/crm/clients/${id}/assign`, { userId: Number(assignee) }));
              }}>
                <select className={inputClass} value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assign to">
                  <option value="">Assign to…</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button className={btnOutline} type="submit" disabled={!assignee || !!busy}>Assign</button>
              </form>
            )}
            <button type="button" className="text-xs font-semibold text-rose-600" onClick={() => {
              if (!window.confirm('Delete this client?')) return;
              act('delete', async () => {
                await api.delete(`/crm/clients/${id}`);
                navigate('/crm/clients');
              });
            }}>Delete client</button>
            {(data.landSales || []).length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase text-slate-400">Land sales</p>
                {data.landSales.map((s) => <p key={s.id} className="text-sm"><Link className="text-petrol-700" to={`/sell/land?sale=${s.id}`}>{s.code}</Link> · {s.buyerName}</p>)}
              </div>
            )}
            {(data.flatSales || []).length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase text-slate-400">Flat sales</p>
                {data.flatSales.map((s) => <p key={s.id} className="text-sm">{s.code} · {s.status}</p>)}
              </div>
            )}
          </section>

          <div className="space-y-4 lg:col-span-2">
            <section className={`${cardClass} space-y-3 p-4`}>
              <h2 className="text-sm font-semibold text-slate-900">Add a note</h2>
              <form className="flex gap-2" onSubmit={(e) => {
                e.preventDefault();
                act('note', async () => {
                  await api.post(`/crm/clients/${id}/notes`, { body: note });
                  setNote('');
                });
              }}>
                <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened?" />
                <button className={btnPrimary} type="submit" disabled={!!busy}>Save</button>
              </form>
            </section>
            <section className={`${cardClass} space-y-3 p-4`}>
              <h2 className="text-sm font-semibold text-slate-900">Schedule a follow-up</h2>
              <form className="grid grid-cols-1 gap-2 sm:grid-cols-4" onSubmit={(e) => {
                e.preventDefault();
                act('follow', async () => {
                  await api.post('/crm/follow-ups', { clientId: Number(id), ...follow });
                  setFollow({ dueDate: '', priority: 'Medium', notes: '' });
                });
              }}>
                <input className={inputClass} type="date" value={follow.dueDate} onChange={(e) => setFollow((f) => ({ ...f, dueDate: e.target.value }))} required />
                <select className={inputClass} value={follow.priority} onChange={(e) => setFollow((f) => ({ ...f, priority: e.target.value }))}>
                  {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
                </select>
                <input className={`${inputClass} sm:col-span-2`} value={follow.notes} onChange={(e) => setFollow((f) => ({ ...f, notes: e.target.value }))} placeholder="What to cover" />
                <button className={`${btnOutline} sm:col-span-4`} type="submit" disabled={!!busy}>Add follow-up</button>
              </form>
              <ul className="divide-y divide-stone-100 text-sm">
                {(data.followUps || []).map((f) => (
                  <li key={f.id} className="flex justify-between py-2">
                    <span>{f.dueDate} · {f.priority}</span>
                    <span className="text-slate-500">{f.status}</span>
                  </li>
                ))}
                {!data.followUps?.length && <li className="py-2 text-slate-500">No follow-ups yet.</li>}
              </ul>
            </section>
            <section className={`${cardClass} p-4`}>
              <h2 className="text-sm font-semibold text-slate-900">Activity</h2>
              <ul className="mt-2 divide-y divide-stone-100">
                {(data.activities || []).map((a) => (
                  <li key={a.id} className="py-2 text-sm">
                    <p className="text-slate-800">{a.body}</p>
                    <p className="text-xs text-slate-400">{a.kind} · {a.userName || 'System'} · {a.createdAt ? new Date(a.createdAt).toLocaleString('en-GB') : ''}</p>
                  </li>
                ))}
                {!data.activities?.length && <li className="py-2 text-sm text-slate-500">No activity yet.</li>}
              </ul>
            </section>
          </div>
        </div>
      )}
    </PageShell>
  );
}

function Row({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-right text-slate-800">{value}</dd>
    </div>
  );
}
