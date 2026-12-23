// Sell — land sales and flat sales in one place. The flat pages are the existing ones.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import api from '../api/axios';
import {
  ErrorBanner,
  PageHeader,
  PageShell,
  TableSkeleton,
} from '../components/inventory/AdjustmentKit';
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

function Metric({ to, label, value, hint, loading }) {
  return (
    <Link
      to={to}
      className="block min-w-0 px-4 py-3.5 transition hover:bg-[#F8FAFC]"
    >
      <p className="text-[12px] text-[#94A3B8]">{label}</p>
      {loading ? (
        <span className="mt-1.5 block h-6 w-24 animate-pulse rounded bg-[#F1F5F9]" />
      ) : (
        <p className="mt-1 truncate text-[20px] font-semibold tabular-nums tracking-[-0.02em] text-[#0F172A]">{value}</p>
      )}
      {hint && !loading ? <p className="mt-0.5 truncate text-[12px] text-[#475569]">{hint}</p> : null}
    </Link>
  );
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
        <Link
          to="/inventory-module/flat-sale/add"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-[13px] font-medium text-[#0F172A] transition hover:bg-[#F8FAFC]"
        >
          <Plus className="size-4 text-[#94A3B8]" />
          Sell flat
        </Link>
        <Link
          to="/sell/land"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-3.5 text-[13px] font-semibold text-white transition hover:bg-[#0D5F59]"
        >
          <Plus className="size-4" />
          Sell land
        </Link>
      </PageHeader>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-x lg:grid-cols-5 lg:divide-y-0">
          <Metric to="/inventory-module/flat-sale" label="Sold value" value={loading ? '—' : money(data?.soldValue)} hint="Sale price, land and flats" loading={loading} />
          <Metric to="/accounts-module/receipt-list" label="Received" value={loading ? '—' : money(data?.received)} hint={loading ? '' : `Land ${money(data?.landReceived)} · flats ${money(data?.flatReceived)}`} loading={loading} />
          <Metric to="/inventory-module/installment-report?status=Due" label="Still due" value={loading ? '—' : money(data?.due)} hint="Sale price minus received" loading={loading} />
          <Metric to="/inventory-module/installment-report?status=Upcoming" label="Upcoming" value={loading ? '—' : money(data?.upcoming)} hint="Next 30 days" loading={loading} />
          <Metric to="/inventory-module/installment-report?status=Overdue" label="Overdue" value={loading ? '—' : money(data?.overdue)} hint="Past the date" loading={loading} />
        </div>
      </div>

      <AvailableInventory data={inventory} loading={inventoryLoading} onRefresh={load} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="text-[14px] font-semibold text-[#0F172A]">Recent sales</h2>
          {loading ? <TableSkeleton rows={4} /> : !(data?.recent || []).length ? (
            <p className="mt-3 text-[13px] text-[#475569]">No sales yet. Sell a land, or record a flat sale.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2E8F0]">
              {data.recent.map((row) => (
                <li key={`${row.kind}-${row.id}`}>
                  <Link to={row.href} className="flex items-center justify-between gap-3 py-2.5 text-[13px] hover:text-[#0F766E]">
                    <span className="min-w-0">
                      <span className="font-medium text-[#0F172A]">{row.kind} · {row.code || row.project}</span>
                      <span className="block truncate text-[12px] text-[#94A3B8]">{[row.name, row.project, fmtDate(row.date)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-[#0F172A]">{money(row.amount)}</span>
                      <span className="block text-[12px] text-[#94A3B8]">Received {money(row.received)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#0F172A]">Coming in</h2>
            <p className="text-[12px] text-[#475569]">
              <Link to="/inventory-module/flat-sale" className="hover:text-[#0F766E]">Flat sales</Link>
              <span className="px-1.5 text-[#CBD5E1]">·</span>
              <Link to="/inventory-module/installment-report" className="hover:text-[#0F766E]">Installments</Link>
              <span className="px-1.5 text-[#CBD5E1]">·</span>
              <Link to="/inventory-module/flat" className="hover:text-[#0F766E]">Flats & plots</Link>
              <span className="px-1.5 text-[#CBD5E1]">·</span>
              <Link to="/accounts-module/customer-accounts" className="hover:text-[#0F766E]">Customers</Link>
            </p>
          </div>
          {loading ? <TableSkeleton rows={3} /> : !(data?.upcomingRows || []).length ? (
            <p className="mt-4 text-[13px] text-[#475569]">Nothing dated in the next 30 days.</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E2E8F0]">
              {data.upcomingRows.map((row, i) => (
                <li key={`${row.code}-${row.date}-${i}`} className="flex items-center justify-between py-2.5 text-[13px]">
                  <span className="text-[#475569]">{row.kind} · {row.project || row.code}</span>
                  <span className="tabular-nums text-[#0F172A]">{fmtDate(row.date)} · {money(row.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageShell>
  );
}
