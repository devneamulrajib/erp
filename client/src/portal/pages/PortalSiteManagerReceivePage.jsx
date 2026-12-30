import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PortalLayout from '../components/PortalLayout';
import { getSiteManagerOrders } from '../api/portalSiteManager';

export default function PortalSiteManagerReceivePage() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getSiteManagerOrders().then(setRows).catch((err) => setError(err.response?.data?.message || 'Could not load orders'));
  }, []);

  return (
    <PortalLayout>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Receive goods</h1>
          <p className="text-sm text-slate-500 mt-1">Pick an open purchase order for your site.</p>
        </div>
        {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
        <div className="space-y-3">
          {rows.length === 0 && !error ? (
            <div className="bg-white border border-slate-200 rounded-2xl px-4 py-8 text-center text-sm text-slate-400">No open deliveries.</div>
          ) : rows.map((row) => (
            <Link key={row.id} to={`/portal/site-manager/receive/${row.id}`} className="block bg-white border border-slate-200 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">{row.code}</div>
                  <div className="text-sm text-slate-500 mt-1">{row.supplier}</div>
                  <div className="text-xs text-slate-400 mt-1">{row.project}{row.site ? ` · ${row.site}` : ''} · {row.date}</div>
                </div>
                <span className="text-xs rounded-full bg-amber-50 text-amber-800 px-2 py-1">{row.remainingLines} line{row.remainingLines === 1 ? '' : 's'} left</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </PortalLayout>
  );
}
