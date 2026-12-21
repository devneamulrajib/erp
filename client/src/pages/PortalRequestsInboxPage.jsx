import { useEffect, useState } from 'react';
import { Inbox, RefreshCw } from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import { getOfficePortalRequests, updateOfficePortalRequest } from '../api/portalRequestsAdmin';

const STATUSES = ['Pending', 'In Progress', 'Resolved'];

export default function PortalRequestsInboxPage() {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const rows = await getOfficePortalRequests({ status });
      setItems(rows || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load portal requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [status]);

  async function changeStatus(item, next) {
    setSavingId(item.id);
    try {
      const updated = await updateOfficePortalRequest(item.id, { status: next });
      setItems((prev) => prev.map((row) => (row.id === item.id ? updated : row)));
    } catch (err) {
      window.alert(err.response?.data?.message || 'Could not update this request.');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-[1200px] px-4 py-5 sm:px-6 lg:px-8">
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'Portal Requests' }]} />
        <div className="mt-3 mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
              <Inbox size={22} /> Portal Requests
            </h1>
            <p className="mt-1 text-sm text-slate-500">Customer portal requests waiting for the office.</p>
          </div>
          <div className="flex items-center gap-2">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-full border border-stone-200 bg-white px-4 text-sm">
              <option value="all">All</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="button" onClick={load} className="inline-flex h-10 items-center gap-2 rounded-full border border-stone-200 bg-white px-4 text-sm font-semibold">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        {error && <div className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {loading && <p className="text-sm text-slate-500">Loading requests…</p>}

        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{item.code} · {item.accountType || 'customer'}</p>
                  <h2 className="text-lg font-semibold text-slate-900">{item.subject}</h2>
                  <p className="mt-1 text-sm text-slate-600">{item.details}</p>
                  <p className="mt-2 text-xs text-slate-400">
                    {item.customer?.name || `Customer #${item.customerId}`} · {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                  </p>
                </div>
                <select
                  value={item.officeStatus || item.status}
                  disabled={savingId === item.id}
                  onChange={(e) => changeStatus(item, e.target.value)}
                  className="h-10 rounded-full border border-stone-200 bg-white px-4 text-sm"
                >
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          ))}
          {!loading && !items.length && (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-slate-500">
              No portal requests in this view.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
