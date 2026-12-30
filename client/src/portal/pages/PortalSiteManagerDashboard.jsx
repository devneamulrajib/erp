import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageCheck, AlertTriangle, Clock3 } from 'lucide-react';
import PortalLayout from '../components/PortalLayout';
import { getSiteManagerDashboard } from '../api/portalSiteManager';
import { getPortalUser } from '../api/portalAuth';

function statusClass(status) {
  if (status === 'Approved' || status === 'Received') return 'bg-emerald-50 text-emerald-700';
  if (status === 'Short' || status === 'Rejected') return 'bg-rose-50 text-rose-700';
  if (status === 'Partial') return 'bg-amber-50 text-amber-800';
  return 'bg-slate-100 text-slate-600';
}

export default function PortalSiteManagerDashboard() {
  const user = getPortalUser();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getSiteManagerDashboard().then(setData).catch((err) => setError(err.response?.data?.message || 'Could not load dashboard'));
  }, []);

  return (
    <PortalLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Hello, {user?.name || 'Site Manager'}</h1>
          <p className="text-sm text-slate-500 mt-1">Receive goods for your assigned sites.</p>
        </div>

        {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}

        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <Clock3 size={18} className="text-amber-600 mb-2" />
            <div className="text-2xl font-semibold tabular-nums">{data?.pendingCount ?? '—'}</div>
            <div className="text-xs text-slate-500 mt-1">Pending deliveries</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <PackageCheck size={18} className="text-petrol-700 mb-2" />
            <div className="text-2xl font-semibold tabular-nums">{data?.recent?.length ?? '—'}</div>
            <div className="text-xs text-slate-500 mt-1">Recent receipts</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <AlertTriangle size={18} className="text-rose-600 mb-2" />
            <div className="text-2xl font-semibold tabular-nums">{data?.discrepancies?.length ?? '—'}</div>
            <div className="text-xs text-slate-500 mt-1">Discrepancies</div>
          </div>
        </div>

        <Link to="/portal/site-manager/receive" className="flex items-center justify-center h-12 rounded-xl bg-petrol-600 text-white font-medium">
          Receive goods
        </Link>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-800">Pending deliveries</div>
          {(data?.pending || []).length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-400">No open purchase orders for your sites.</p>
          ) : data.pending.map((row) => (
            <Link key={row.id} to={`/portal/site-manager/receive/${row.id}`} className="flex items-center justify-between px-4 py-4 border-b border-slate-50 last:border-0">
              <div>
                <div className="font-medium text-slate-800">{row.code}</div>
                <div className="text-xs text-slate-500">{row.supplier} · {row.project}{row.site ? ` · ${row.site}` : ''}</div>
              </div>
              <span className={`text-xs rounded-full px-2 py-1 ${statusClass(row.receiveStatus)}`}>{row.receiveStatus}</span>
            </Link>
          ))}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">Recently received</span>
            <Link to="/portal/site-manager/history" className="text-xs text-petrol-700">History</Link>
          </div>
          {(data?.recent || []).length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-400">No receipts yet.</p>
          ) : data.recent.map((row) => (
            <Link key={row.id} to={`/portal/site-manager/history/${row.id}`} className="flex items-center justify-between px-4 py-4 border-b border-slate-50 last:border-0">
              <div>
                <div className="font-medium text-slate-800">{row.code}</div>
                <div className="text-xs text-slate-500">{row.purchaseOrder?.code} · {row.receivedDate}</div>
              </div>
              <span className={`text-xs rounded-full px-2 py-1 ${statusClass(row.status)}`}>{row.status}</span>
            </Link>
          ))}
        </section>
      </div>
    </PortalLayout>
  );
}
