// Employee portal: missed lunch credits (office could not give lunch, e.g. ৳120 a day)
// and the monthly lunch charge. The employee claims the credit in cash or with salary.
import { useEffect, useState } from 'react';
import { Banknote, HandCoins, Loader2, Wallet } from 'lucide-react';
import { getLunchCredits, claimLunchCredits } from '../api/portalEmployee';

const bdt = (n) => `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const LABEL = {
  Open: ['Not claimed', 'bg-stone-100 text-slate-600'],
  Requested: ['Claimed', 'bg-amber-100 text-amber-800'],
  Paid: ['Paid in cash', 'bg-lime-200 text-forest'],
  Salary: ['Added to salary', 'bg-forest text-white'],
};

export default function LunchCreditsCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => getLunchCredits().then(setData).catch((err) => {
    // feature not set up yet on the server: hide quietly
    if (err?.response?.status === 503) setData(null);
    else setError(err?.response?.data?.message || 'Could not load missed lunches.');
  });
  useEffect(() => { load(); }, []);

  async function claim(method) {
    setBusy(method);
    setMsg('');
    setError('');
    try {
      const r = await claimLunchCredits(method);
      setMsg(`${bdt(r.amount)} claimed ${method === 'Cash' ? 'in cash' : 'with salary'}. Admin will pay it soon.`);
      load();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not claim.');
    } finally {
      setBusy('');
    }
  }

  if (!data) return error ? <p className="mt-5 text-sm text-rose-600">{error}</p> : null;
  const s = data.summary;
  const canClaim = s.open.count > 0 || s.requested.count > 0;

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime-200 text-forest"><HandCoins size={18} /></span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Missed lunch money</p>
            <p className="text-xs text-slate-500">
              If the office could not give you lunch, you get {bdt(data.amountPerMiss)} for that day.
              {data.monthlyFee > 0 ? ` Lunch charge: ${bdt(data.monthlyFee)} a month, cut from salary.` : ''}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Due to you</p>
          <p className="text-xl font-bold text-forest">{bdt(s.unpaid)}</p>
        </div>
      </div>

      {canClaim && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => claim('Cash')} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy === 'Cash' ? <Loader2 size={15} className="animate-spin" /> : <Banknote size={15} />} Take in cash
          </button>
          <button type="button" disabled={!!busy} onClick={() => claim('Salary')} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-60">
            {busy === 'Salary' ? <Loader2 size={15} className="animate-spin" /> : <Wallet size={15} />} Add to my salary
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-xs font-medium text-forest">{msg}</p>}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      {data.rows.length > 0 ? (
        <ul className="mt-4 divide-y divide-slate-100">
          {data.rows.slice(0, 30).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800">{fmt(r.date)}</p>
                <p className="truncate text-[11px] text-slate-400">
                  {r.reason || 'Lunch not given'}
                  {r.status === 'Requested' ? ` · asked ${r.claimMethod === 'Cash' ? 'cash' : 'with salary'}` : ''}
                  {r.status === 'Salary' && r.salaryMonth ? ` · ${MONTHS[r.salaryMonth - 1]} ${r.salaryYear} salary` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${LABEL[r.status]?.[1] || ''}`}>{LABEL[r.status]?.[0] || r.status}</span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">{bdt(r.amount)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-slate-400">No missed lunches. Good!</p>
      )}
    </section>
  );
}
