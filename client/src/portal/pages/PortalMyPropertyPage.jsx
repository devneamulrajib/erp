import { useEffect, useState } from 'react';
import { Building2, Landmark } from 'lucide-react';
import PortalLayout from '../components/PortalLayout';
import { getPortalProperties } from '../api/portalProperties';

const money = (v) => `৳${Number(v || 0).toLocaleString()}`;

function StatusPill({ status }) {
  return (
    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
      {status || '—'}
    </span>
  );
}

export default function PortalMyPropertyPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getPortalProperties()
      .then(setData)
      .catch((err) => setError(err.response?.data?.message || 'Could not load your property records.'))
      .finally(() => setLoading(false));
  }, []);

  const flats = data?.flats || [];
  const lands = data?.lands || [];

  return (
    <PortalLayout>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">My Flat / Installments / Dues</h1>
        <p className="text-sm text-slate-500 mt-0.5">Your booked units, payment schedule, and remaining dues</p>
      </div>

      {loading && <p className="text-sm text-slate-400">Loading your property records…</p>}
      {error && <div className="mb-4 rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</div>}

      {data && (
        <>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-white p-4 shadow-lg shadow-black/10">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Properties</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{data.totals?.count || 0}</p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-lg shadow-black/10">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Paid</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{money(data.totals?.paid)}</p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-lg shadow-black/10">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Due</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">{money(data.totals?.due)}</p>
            </div>
          </div>

          {!flats.length && !lands.length && (
            <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-lg shadow-black/10">
              No flat or land sales are linked to this customer account yet.
            </div>
          )}

          {flats.map((sale) => (
            <div key={`flat-${sale.id}`} className="mb-5 rounded-2xl bg-white p-5 shadow-lg shadow-black/10">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                    <Building2 size={18} /> {sale.unit || sale.code}
                  </p>
                  <p className="text-sm text-slate-500">{sale.projectName || 'Project'} · {sale.code}</p>
                </div>
                <StatusPill status={sale.status} />
              </div>
              <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                <div><p className="text-slate-400">Total</p><p className="font-semibold">{money(sale.grandTotal)}</p></div>
                <div><p className="text-slate-400">Paid</p><p className="font-semibold text-emerald-700">{money(sale.paid)}</p></div>
                <div><p className="text-slate-400">Due</p><p className="font-semibold text-amber-700">{money(sale.due)}</p></div>
              </div>
              <div className="space-y-2 md:hidden">
                {(sale.installments || []).map((row) => (
                  <div key={row.id} className="rounded-xl border border-slate-100 px-3 py-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-slate-800">{row.type}</span>
                      <span className="text-slate-500">{row.date || '—'}</span>
                    </div>
                    <div className="mt-1 grid grid-cols-3 gap-2 text-xs">
                      <span>Amount {money(row.amount)}</span>
                      <span className="text-emerald-700">Paid {money(row.recovered)}</span>
                      <span className="text-amber-700">Due {money(row.due)}</span>
                    </div>
                  </div>
                ))}
                {!(sale.installments || []).length && <p className="text-sm text-slate-400">No installment schedule on this sale.</p>}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-400">
                      <th className="py-2 pr-3">Installment</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Paid</th>
                      <th className="py-2">Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sale.installments || []).map((row) => (
                      <tr key={row.id} className="border-t border-slate-100">
                        <td className="py-2 pr-3">{row.type}</td>
                        <td className="py-2 pr-3">{row.date || '—'}</td>
                        <td className="py-2 pr-3">{money(row.amount)}</td>
                        <td className="py-2 pr-3">{money(row.recovered)}</td>
                        <td className="py-2">{money(row.due)}</td>
                      </tr>
                    ))}
                    {!(sale.installments || []).length && (
                      <tr><td colSpan={5} className="py-3 text-slate-400">No installment schedule on this sale.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {lands.map((sale) => (
            <div key={`land-${sale.id}`} className="mb-5 rounded-2xl bg-white p-5 shadow-lg shadow-black/10">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                    <Landmark size={18} /> {sale.unit || sale.code}
                  </p>
                  <p className="text-sm text-slate-500">{sale.projectName || 'Land project'} · {sale.code}</p>
                </div>
                <StatusPill status={sale.status} />
              </div>
              <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                <div><p className="text-slate-400">Sale price</p><p className="font-semibold">{money(sale.salePrice)}</p></div>
                <div><p className="text-slate-400">Received</p><p className="font-semibold text-emerald-700">{money(sale.paid)}</p></div>
                <div><p className="text-slate-400">Due</p><p className="font-semibold text-amber-700">{money(sale.due)}</p></div>
              </div>
              <ul className="space-y-2 text-sm">
                {(sale.receipts || []).map((r) => (
                  <li key={r.id} className="flex justify-between border-t border-slate-100 pt-2">
                    <span>{r.date || 'Receipt'} {r.note ? `· ${r.note}` : ''}</span>
                    <span className="font-medium">{money(r.amount)}</span>
                  </li>
                ))}
                {!(sale.receipts || []).length && <li className="text-slate-400">No collections recorded yet.</li>}
              </ul>
            </div>
          ))}
        </>
      )}
    </PortalLayout>
  );
}
