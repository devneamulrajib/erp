// Sell — land sales and flat sales in one place. The flat pages are the existing ones.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, HandCoins, Landmark, Plus, Wallet } from 'lucide-react';
import api from '../api/axios';
import {
  ErrorBanner,
  PageHeader,
  PageShell,
  TableSkeleton,
  btnOutline,
  btnPrimary,
  cardClass,
} from '../components/inventory/AdjustmentKit';
import KpiLink, { MiniBar, KPI_TONE } from '../components/KpiLink';
import AvailableInventory from '../components/sell/AvailableInventory';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

function fmtDate(v) {
  const s = String(v || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '—';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

export default function SellHome() {
  const [data, setData] = useState(null);
  const [inventory, setInventory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setInventoryLoading(true);
    setError('');
    Promise.all([
      api.get('/sell/summary').then((res) => setData(res.data)),
      api.get('/sell/available').then((res) => setInventory(res.data)),
    ])
      .catch((err) => setError(err.response?.data?.message || 'Could not load sales.'))
      .finally(() => {
        setLoading(false);
        setInventoryLoading(false);
      });
  };

  useEffect(() => { load(); }, []);

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Sell' }]}
        title="Sell"
        subtitle="Available land and flats, plus sales already recorded."
      >
        <Link to="/inventory-module/flat-sale/add" className={btnOutline}>
          <Plus className="size-4" />
          Sell flat
        </Link>
        <Link to="/sell/land" className={btnPrimary}>
          <Plus className="size-4" />
          Sell land
        </Link>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KpiLink to="/inventory-module/flat-sale" label="Sold value" value={loading ? '—' : money(data?.soldValue)} hint="Sale price, land and flats" icon={HandCoins} tone="forest" loading={loading} bar={<MiniBar value={data?.received} total={data?.soldValue} color={KPI_TONE.forest.bar} />} />
        <KpiLink to="/accounts-module/receipt-list" label="Received" value={loading ? '—' : money(data?.received)} hint={loading ? '' : `Land ${money(data?.landReceived)} · flats ${money(data?.flatReceived)}`} icon={Wallet} tone="lime" loading={loading} bar={<MiniBar value={data?.received} total={data?.soldValue} color={KPI_TONE.lime.bar} />} />
        <KpiLink to="/inventory-module/installment-report?status=Due" label="Still due" value={loading ? '—' : money(data?.due)} hint="Sale price minus received" icon={Landmark} tone="slate" loading={loading} bar={<MiniBar value={data?.due} total={data?.soldValue} color={KPI_TONE.slate.bar} />} />
        <KpiLink to="/inventory-module/installment-report?status=Upcoming" label="Upcoming" value={loading ? '—' : money(data?.upcoming)} hint="Next 30 days" icon={CalendarClock} tone="slate" loading={loading} bar={<MiniBar value={data?.upcoming} total={Number(data?.upcoming || 0) + Number(data?.overdue || 0)} color={KPI_TONE.slate.bar} />} />
        <KpiLink to="/inventory-module/installment-report?status=Overdue" label="Overdue" value={loading ? '—' : money(data?.overdue)} hint="Past the date" icon={CalendarClock} tone="amber" loading={loading} bar={<MiniBar value={data?.overdue} total={Number(data?.upcoming || 0) + Number(data?.overdue || 0)} color={KPI_TONE.amber.bar} />} />
      </div>

      <AvailableInventory data={inventory} loading={inventoryLoading} onRefresh={load} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={`${cardClass} p-5`}>
          <h2 className="text-sm font-semibold text-slate-900">Recent sales</h2>
          {loading ? <TableSkeleton rows={4} /> : !(data?.recent || []).length ? (
            <p className="mt-3 text-sm text-slate-500">No sales yet. Sell a land, or record a flat sale.</p>
          ) : (
            <ul className="mt-3 divide-y divide-stone-100">
              {data.recent.map((row) => (
                <li key={`${row.kind}-${row.id}`}>
                  <Link to={row.href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-petrol-800">
                    <span className="min-w-0">
                      <span className="font-medium text-slate-800">{row.kind} · {row.code || row.project}</span>
                      <span className="block truncate text-xs text-slate-500">{[row.name, row.project, fmtDate(row.date)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-slate-800">{money(row.amount)}</span>
                      <span className="block text-xs text-slate-500">Received {money(row.received)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${cardClass} p-5`}>
          <h2 className="text-sm font-semibold text-slate-900">Coming in</h2>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <Link to="/inventory-module/flat-sale" className="rounded-full bg-stone-100 px-3 py-1 text-slate-700 hover:bg-stone-200">Flat & unit sales</Link>
            <Link to="/inventory-module/installment-report" className="rounded-full bg-stone-100 px-3 py-1 text-slate-700 hover:bg-stone-200">Installments</Link>
            <Link to="/inventory-module/flat" className="rounded-full bg-stone-100 px-3 py-1 text-slate-700 hover:bg-stone-200">Flats & plots</Link>
            <Link to="/accounts-module/customer-accounts" className="rounded-full bg-stone-100 px-3 py-1 text-slate-700 hover:bg-stone-200">Customers</Link>
          </div>
          {loading ? <TableSkeleton rows={3} /> : !(data?.upcomingRows || []).length ? (
            <p className="mt-4 text-sm text-slate-500">Nothing dated in the next 30 days.</p>
          ) : (
            <ul className="mt-4 divide-y divide-stone-100">
              {data.upcomingRows.map((row, i) => (
                <li key={`${row.code}-${row.date}-${i}`} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-700">{row.kind} · {row.project || row.code}</span>
                  <span className="tabular-nums text-slate-800">{fmtDate(row.date)} · {money(row.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageShell>
  );
}
