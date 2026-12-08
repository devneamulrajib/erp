// HRM > Lunch > Lunch bill: allocate the monthly lunch charge (e.g. ৳1,000) to employees
// for a month, leave some out, and add missed-lunch money to the same salary.
// "Allocated" becomes a pending due that is cut when that month's salary is paid
// (same flow as bills and advances in Pay Slips > Dues).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban, CheckCircle2, ChevronLeft, ChevronRight, Loader2, RotateCcw, Search, Utensils, Wallet, HandCoins, Clock3,
} from 'lucide-react';
import {
  KpiCard, inputClass, btnPrimary, btnOutline, ErrorBanner, EmptyState, StepCard,
} from '../../components/inventory/AdjustmentKit';
import {
  getLunchBill, allocateLunchBill, excludeLunchBill, resetLunchBill, addMissedLunchToSalary,
} from '../../api/employeeServices';

const TZ = 'Asia/Dhaka';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const bdt = (n) => `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const nowYM = () => {
  const s = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  return { year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)) };
};
const shift = ({ year, month }, d) => {
  const k = year * 12 + (month - 1) + d;
  return { year: Math.floor(k / 12), month: (k % 12) + 1 };
};

const STATUS = {
  auto: { label: 'Not allocated', hint: 'Cut automatically from salary', cls: 'bg-stone-100 text-slate-600' },
  allocated: { label: 'Allocated', hint: 'Will be cut from salary', cls: 'bg-amber-100 text-amber-800' },
  charged: { label: 'Charged', hint: 'Cut from paid salary', cls: 'bg-forest text-white' },
  excluded: { label: 'No charge', hint: 'Left out this month', cls: 'bg-rose-50 text-rose-600' },
};
const CHIPS = [['', 'All'], ['auto', 'Not allocated'], ['allocated', 'Allocated'], ['charged', 'Charged'], ['excluded', 'No charge']];

export default function LunchBillPanel({ setToast, onChanged }) {
  const [ym, setYm] = useState(nowYM());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState([]);
  const [amounts, setAmounts] = useState({}); // employeeId -> typed amount
  const [q, setQ] = useState('');
  const [chip, setChip] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getLunchBill(ym.year, ym.month)
      .then((d) => { setData(d); setPicked([]); setAmounts({}); })
      .catch((err) => setError(errMsg(err, 'Could not load the lunch bill.')))
      .finally(() => setLoading(false));
  }, [ym]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => (data?.rows || []).filter((r) => (!chip || r.status === chip)
    && (!q || `${r.name} ${r.code || ''} ${r.department || ''}`.toLowerCase().includes(q.toLowerCase()))), [data, q, chip]);
  const editable = rows.filter((r) => r.status !== 'charged');
  const sel = editable.filter((r) => picked.includes(r.id));
  const amountOf = (r) => (amounts[r.id] !== undefined ? amounts[r.id] : String(r.status === 'excluded' ? data.monthlyFee : r.amount));
  const s = data?.summary;
  const label = `${MONTHS[ym.month - 1]} ${ym.year}`;

  async function run(key, fn, okMsg) {
    setBusy(key);
    try {
      const r = await fn();
      setToast({ type: 'ok', message: okMsg(r) });
      load();
      onChanged?.();
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not save.') });
    } finally {
      setBusy('');
    }
  }

  const allocate = () => {
    const items = sel.map((r) => ({ employeeId: r.id, amount: Number(amountOf(r)) }));
    if (items.some((i) => !(i.amount > 0))) { setToast({ type: 'err', message: 'Every amount must be more than 0.' }); return; }
    run('alloc', () => allocateLunchBill(ym.year, ym.month, items),
      (r) => `Lunch bill for ${label} allocated to ${r.created + r.updated} employee${r.created + r.updated === 1 ? '' : 's'}.${r.skipped ? ` ${r.skipped} already charged.` : ''}`);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Allocate the monthly lunch bill to employees. It is cut from their salary when that month&apos;s salary is paid.
        </p>
        <div className="flex items-center gap-1">
          <button type="button" className={btnOutline} onClick={() => setYm((v) => shift(v, -1))} aria-label="Previous month"><ChevronLeft className="size-4" /></button>
          <input type="month" value={`${ym.year}-${String(ym.month).padStart(2, '0')}`} onChange={(e) => { if (e.target.value) setYm({ year: Number(e.target.value.slice(0, 4)), month: Number(e.target.value.slice(5, 7)) }); }} className={`${inputClass} w-44`} aria-label="Month" />
          <button type="button" className={btnOutline} onClick={() => setYm((v) => shift(v, 1))} aria-label="Next month"><ChevronRight className="size-4" /></button>
          <button type="button" className={btnOutline} onClick={() => setYm(nowYM())}>This month</button>
        </div>
      </div>

      {data && !(data.monthlyFee > 0) && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The monthly lunch charge is off. You can still type an amount for each employee below and allocate it, or set the charge in the <b>Charges &amp; settings</b> tab.
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label={`Lunch bill · ${MONTHS[ym.month - 1].slice(0, 3)}`} value={s ? bdt(s.allocated.amount + s.charged.amount + s.auto.amount) : '—'} hint={data ? `${bdt(data.monthlyFee)} per employee` : ''} icon={Utensils} tone="forest" loading={loading && !data} />
        <KpiCard label="Allocated, not cut yet" value={s ? bdt(s.allocated.amount) : '—'} hint={s ? `${s.allocated.count} employees` : ''} icon={Clock3} tone="amber" loading={loading && !data} />
        <KpiCard label="Cut from salary" value={s ? bdt(s.charged.amount) : '—'} hint={s ? `${s.charged.count} employees` : ''} icon={CheckCircle2} tone="lime" loading={loading && !data} />
        <KpiCard label="Missed lunch unpaid" value={s ? bdt(s.missed.amount) : '—'} hint={s ? `${s.missed.count} missed lunches` : ''} icon={HandCoins} tone="slate" loading={loading && !data} />
      </div>

      <StepCard step={1} title={`Employees · ${label}`} hint="Tick who should be charged, check the amount, then allocate. Employees you leave out can be marked as no charge.">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee" className={`${inputClass} pl-9`} />
          </div>
          <button type="button" className={btnOutline} onClick={() => { setQ(''); setChip(''); }}><RotateCcw className="size-4" /> Reset</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CHIPS.map(([v, l]) => (
            <button key={v || 'all'} type="button" onClick={() => setChip(v)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${chip === v ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600 hover:bg-stone-200'}`}>{l}</button>
          ))}
        </div>

        <ErrorBanner message={error} onRetry={load} />

        {editable.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-[#0f3d33]" checked={sel.length === editable.length}
                onChange={(e) => setPicked(e.target.checked ? editable.map((r) => r.id) : [])} />
              {sel.length ? `${sel.length} selected · ${bdt(sel.reduce((t, r) => t + (Number(amountOf(r)) || 0), 0))}` : 'Select all'}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={!!busy || !sel.length} className={btnOutline}
                onClick={() => run('reset', () => resetLunchBill(ym.year, ym.month, sel.map((r) => r.id)), (r) => `${r.reset} set back to automatic.`)}>Back to automatic</button>
              <button type="button" disabled={!!busy || !sel.length} className={btnOutline}
                onClick={() => run('excl', () => excludeLunchBill(ym.year, ym.month, sel.map((r) => r.id)), (r) => `${r.excluded} employee${r.excluded === 1 ? '' : 's'} left out of the ${label} lunch bill.`)}>
                <Ban className="size-4" /> No charge
              </button>
              <button type="button" disabled={!!busy || !sel.length} className={btnPrimary} onClick={allocate}>
                {busy === 'alloc' ? <Loader2 className="size-4 animate-spin" /> : <Utensils className="size-4" />} Allocate lunch bill
              </button>
            </div>
          </div>
        )}

        {loading && !data && <div className="mt-4 h-40 animate-pulse rounded-xl bg-stone-100" />}
        {data && !rows.length && <EmptyState icon={Utensils} title="No employees found" text="Try another filter." />}

        {rows.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="w-8 py-2" />
                  <th className="py-2">Employee</th>
                  <th className="py-2 pr-6 text-right">Lunch charge</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Missed lunch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((r) => (
                  <tr key={r.id} className="align-middle">
                    <td className="py-2.5">
                      {r.status !== 'charged' && <input type="checkbox" className="size-4 accent-[#0f3d33]" checked={picked.includes(r.id)} onChange={() => setPicked((x) => (x.includes(r.id) ? x.filter((i) => i !== r.id) : [...x, r.id]))} />}
                    </td>
                    <td className="py-2.5">
                      <p className="font-semibold text-slate-800">{r.name}</p>
                      <p className="text-[11px] text-slate-400">{[r.code, r.department].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="py-2.5 pr-6 text-right">
                      {r.status === 'charged' ? <span className="font-semibold tabular-nums text-slate-900">{bdt(r.amount)}</span> : (
                        <div className="ml-auto w-28">
                          <input type="number" min="0" value={amountOf(r)} onChange={(e) => setAmounts((a) => ({ ...a, [r.id]: e.target.value }))}
                            className={`${inputClass} h-9 text-right tabular-nums`} aria-label={`Lunch charge for ${r.name}`} />
                        </div>
                      )}
                    </td>
                    <td className="py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                      <p className="mt-1 text-[11px] text-slate-400">{STATUS[r.status].hint}</p>
                    </td>
                    <td className="py-2.5 text-right">
                      {r.missed.count > 0 ? <span className="font-semibold tabular-nums text-amber-700">{bdt(r.missed.amount)} <span className="text-[11px] font-normal text-slate-400">({r.missed.count})</span></span> : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StepCard>

      <StepCard step={2} title="Missed lunch money (optional)" hint={`If the office could not give lunch, add that money to ${label} salary for the ticked employees. Cash payments are done in the Missed lunch tab.`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">{sel.length ? `${sel.length} employee${sel.length === 1 ? '' : 's'} ticked · ${bdt(sel.reduce((t, r) => t + r.missed.amount, 0))} unpaid` : 'Tick employees in the list above first.'}</p>
          <button type="button" className={btnOutline} disabled={!!busy || !sel.some((r) => r.missed.count > 0)}
            onClick={() => run('missed', () => addMissedLunchToSalary(ym.year, ym.month, sel.filter((r) => r.missed.count > 0).map((r) => r.id)), (r) => `${bdt(r.amount)} added to ${label} salary.`)}>
            {busy === 'missed' ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />} Add missed lunch to salary
          </button>
        </div>
      </StepCard>
    </section>
  );
}
