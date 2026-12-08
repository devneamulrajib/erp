// HRM > Lunch > Missed lunch: when the office could not give lunch, mark the
// employees for that day (৳120 each by default). The employee claims it in cash
// or with salary from the portal / app; admin pays it here (or from the admin app).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote, CheckCircle2, Clock3, HandCoins, Loader2, RotateCcw, Search, UserX, Wallet, XCircle,
} from 'lucide-react';
import {
  KpiCard, cardClass, inputClass, btnPrimary, btnOutline, ErrorBanner, EmptyState, ConfirmDialog, StepCard,
} from '../../components/inventory/AdjustmentKit';
import {
  getLunchHeadcount, getLunchCredits, issueLunchCredits, settleLunchCredits, declineLunchCredit, cancelLunchCredit,
} from '../../api/employeeServices';

const TZ = 'Asia/Dhaka';
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const bdt = (n) => `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const dayLabel = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const STATUS = {
  Open: { label: 'Not claimed', cls: 'bg-stone-100 text-slate-600' },
  Requested: { label: 'Claimed', cls: 'bg-amber-100 text-amber-800' },
  Paid: { label: 'Paid in cash', cls: 'bg-lime-200 text-forest' },
  Salary: { label: 'Added to salary', cls: 'bg-forest text-white' },
  Cancelled: { label: 'Cancelled', cls: 'bg-rose-50 text-rose-600' },
};
const CHIPS = [
  ['Requested', 'Claimed'],
  ['unpaid', 'All unpaid'],
  ['Open', 'Not claimed'],
  ['Paid', 'Paid in cash'],
  ['Salary', 'Added to salary'],
  ['', 'All'],
];

function IssueCard({ defaultAmount, onIssued, setToast }) {
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState(String(defaultAmount || 120));
  const [people, setPeople] = useState(null);
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setAmount(String(defaultAmount || 120)); }, [defaultAmount]);
  useEffect(() => {
    let cancelled = false;
    setPeople(null);
    setPicked([]);
    getLunchHeadcount(date)
      .then((d) => { if (!cancelled) setPeople(d.rows || []); })
      .catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [date]);

  const shown = (people || []).filter((p) => !q || `${p.name} ${p.code || ''} ${p.department || ''}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function submit() {
    if (!picked.length) { setError('Tick the employees who did not get lunch.'); return; }
    if (!(Number(amount) > 0)) { setError('Amount must be more than 0.'); return; }
    setSaving(true);
    setError('');
    try {
      const r = await issueLunchCredits({ date, employeeIds: picked, reason, amount: Number(amount) });
      setToast({ type: 'ok', message: `${r.created} missed lunch${r.created === 1 ? '' : 'es'} added${r.skipped ? `, ${r.skipped} already marked` : ''}.` });
      setPicked([]);
      setReason('');
      onIssued();
    } catch (err) {
      setError(errMsg(err, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <StepCard step={1} title="Mark a missed lunch" hint="Office could not give lunch? Tick who missed it. Each one gets a credit they can claim in cash or with salary.">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Date</label>
          <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Amount per person (৳)</label>
          <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Reason (optional)</label>
          <input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Cook absent" className={inputClass} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee" className={`${inputClass} pl-9`} />
        </div>
        <button type="button" className={btnOutline} onClick={() => setPicked((people || []).filter((p) => p.attending).map((p) => p.id))}>Tick everyone eating</button>
        {picked.length > 0 && <button type="button" className={btnOutline} onClick={() => setPicked([])}>Clear</button>}
      </div>
      <div className="mt-3 max-h-72 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200">
        {people === null && <p className="px-4 py-3 text-sm text-slate-400">Loading employees…</p>}
        {people && !shown.length && <p className="px-4 py-3 text-sm text-slate-400">No employees found.</p>}
        {shown.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-stone-50">
            <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} className="size-4 accent-[#0d5965]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-800">{p.name}</span>
              <span className="block text-[11px] text-slate-400">{[p.code, p.department].filter(Boolean).join(' · ')}</span>
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.attending ? 'bg-lime-200 text-forest' : 'bg-stone-100 text-slate-500'}`}>{p.attending ? 'Eating' : 'Not eating'}</span>
          </label>
        ))}
      </div>
      {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
        <p className="text-sm text-slate-600">{picked.length} selected · <b className="font-semibold text-slate-900">{bdt(picked.length * (Number(amount) || 0))}</b></p>
        <button type="button" onClick={submit} disabled={saving} className={btnPrimary}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <UserX className="size-4" />} Mark missed lunch
        </button>
      </div>
    </StepCard>
  );
}

export default function MissedLunchPanel({ defaultAmount, setToast, onChanged }) {
  const now = todayISO();
  const [status, setStatus] = useState('Requested');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState([]);
  const [salaryMonth, setSalaryMonth] = useState(now.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'cancel' | 'decline', row }

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getLunchCredits(status ? { status } : {})
      .then((d) => { setData(d); setSelected([]); })
      .catch((err) => setError(errMsg(err, 'Could not load missed lunches.')))
      .finally(() => setLoading(false));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => (data?.rows || []).filter((r) => !q || `${r.employee?.name || ''} ${r.employee?.code || ''}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const payable = rows.filter((r) => r.status === 'Open' || r.status === 'Requested');
  const sel = payable.filter((r) => selected.includes(r.id));
  const s = data?.summary;

  async function settle(ids, method) {
    if (!ids.length) return;
    const [y, m] = salaryMonth.split('-').map(Number);
    setBusy(true);
    try {
      const r = await settleLunchCredits({ ids, method, ...(method === 'Salary' ? { year: y, month: m } : {}) });
      setToast({ type: 'ok', message: method === 'Cash' ? `${bdt(r.amount)} marked as paid in cash.` : `${bdt(r.amount)} added to ${MONTHS[m - 1]} ${y} salary.` });
      load();
      onChanged?.();
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not save.') });
    } finally {
      setBusy(false);
    }
  }

  async function runConfirm() {
    const { kind, row } = confirm;
    setBusy(true);
    try {
      if (kind === 'cancel') await cancelLunchCredit(row.id);
      else await declineLunchCredit(row.id);
      setToast({ type: 'ok', message: kind === 'cancel' ? 'Missed lunch cancelled.' : 'Claim sent back to the employee.' });
      setConfirm(null);
      load();
      onChanged?.();
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not save.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Waiting for you" value={s ? bdt(s.requested.amount) : '—'} hint={s ? `${s.requested.count} claimed` : ''} icon={Clock3} tone="amber" loading={loading && !data} />
        <KpiCard label="Not claimed yet" value={s ? bdt(s.open.amount) : '—'} hint={s ? `${s.open.count} missed lunches` : ''} icon={HandCoins} tone="slate" loading={loading && !data} />
        <KpiCard label="Paid in cash" value={s ? bdt(s.paid.amount) : '—'} hint={s ? `${s.paid.count} total` : ''} icon={Banknote} tone="lime" loading={loading && !data} />
        <KpiCard label="Added to salary" value={s ? bdt(s.salary.amount) : '—'} hint={s ? `${s.salary.count} total` : ''} icon={Wallet} tone="forest" loading={loading && !data} />
      </div>

      <IssueCard defaultAmount={defaultAmount} setToast={setToast} onIssued={() => { load(); onChanged?.(); }} />

      <div className={`${cardClass} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Missed lunches</p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee" className={`${inputClass} w-52 pl-9`} />
            </div>
            <button type="button" className={btnOutline} onClick={() => { setStatus('Requested'); setQ(''); }}><RotateCcw className="size-4" /> Reset</button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CHIPS.map(([v, label]) => (
            <button key={v || 'all'} type="button" onClick={() => setStatus(v)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${status === v ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600 hover:bg-stone-200'}`}>
              {label}
            </button>
          ))}
        </div>

        <ErrorBanner message={error} onRetry={load} />

        {payable.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-[#0d5965]"
                checked={sel.length === payable.length}
                onChange={(e) => setSelected(e.target.checked ? payable.map((r) => r.id) : [])} />
              {sel.length ? `${sel.length} selected · ${bdt(sel.reduce((t, r) => t + r.amount, 0))}` : 'Select all unpaid'}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input type="month" value={salaryMonth} onChange={(e) => setSalaryMonth(e.target.value)} className={`${inputClass} w-40`} aria-label="Salary month" />
              <button type="button" disabled={busy || !sel.length} onClick={() => settle(sel.map((r) => r.id), 'Salary')} className={btnOutline}><Wallet className="size-4" /> Add to salary</button>
              <button type="button" disabled={busy || !sel.length} onClick={() => settle(sel.map((r) => r.id), 'Cash')} className={btnPrimary}><Banknote className="size-4" /> Paid in cash</button>
            </div>
          </div>
        )}

        {loading && !data && <div className="mt-4 h-32 animate-pulse rounded-xl bg-stone-100" />}
        {data && !rows.length && (
          <EmptyState icon={CheckCircle2} title="Nothing here" text={status === 'Requested' ? 'No employee is waiting for a missed lunch payment.' : 'No missed lunches match this filter.'} />
        )}

        {rows.length > 0 && (
          <>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="w-8 py-2" />
                    <th className="py-2">Date</th>
                    <th className="py-2">Employee</th>
                    <th className="py-2">Reason</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {rows.map((r) => {
                    const open = r.status === 'Open' || r.status === 'Requested';
                    return (
                      <tr key={r.id} className="align-middle">
                        <td className="py-2.5">{open && <input type="checkbox" className="size-4 accent-[#0d5965]" checked={selected.includes(r.id)} onChange={() => setSelected((x) => (x.includes(r.id) ? x.filter((i) => i !== r.id) : [...x, r.id]))} />}</td>
                        <td className="py-2.5 text-slate-700">{dayLabel(r.date)}</td>
                        <td className="py-2.5"><p className="font-semibold text-slate-800">{r.employee?.name || `#${r.employeeId}`}</p><p className="text-[11px] text-slate-400">{r.employee?.code || ''}</p></td>
                        <td className="max-w-[200px] truncate py-2.5 text-slate-500">{r.reason || '—'}</td>
                        <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900">{bdt(r.amount)}</td>
                        <td className="py-2.5">
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[r.status]?.cls || ''}`}>{STATUS[r.status]?.label || r.status}</span>
                          {r.status === 'Requested' && <p className="mt-1 text-[11px] text-amber-700">Wants {r.claimMethod === 'Cash' ? 'cash' : 'with salary'}</p>}
                          {r.status === 'Salary' && r.salaryMonth && <p className="mt-1 text-[11px] text-slate-400">{MONTHS[r.salaryMonth - 1]} {r.salaryYear} salary</p>}
                        </td>
                        <td className="py-2.5 text-right">
                          {open && (
                            <div className="flex justify-end gap-1">
                              <button type="button" disabled={busy} onClick={() => settle([r.id], r.claimMethod === 'Salary' ? 'Salary' : 'Cash')} className="h-8 rounded-lg bg-forest px-2.5 text-xs font-semibold text-white disabled:opacity-50">
                                {r.claimMethod === 'Salary' ? 'Add to salary' : 'Paid in cash'}
                              </button>
                              {r.status === 'Requested' && <button type="button" onClick={() => setConfirm({ kind: 'decline', row: r })} className="h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-stone-50">Decline</button>}
                              <button type="button" onClick={() => setConfirm({ kind: 'cancel', row: r })} className="h-8 rounded-lg px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Cancel"><XCircle className="size-4" /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 space-y-2 md:hidden">
              {rows.map((r) => {
                const open = r.status === 'Open' || r.status === 'Requested';
                return (
                  <div key={r.id} className="rounded-xl border border-stone-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{r.employee?.name || `#${r.employeeId}`}</p>
                        <p className="text-[11px] text-slate-400">{dayLabel(r.date)}{r.reason ? ` · ${r.reason}` : ''}</p>
                      </div>
                      <p className="font-semibold tabular-nums text-slate-900">{bdt(r.amount)}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS[r.status]?.cls || ''}`}>{STATUS[r.status]?.label}{r.status === 'Requested' ? ` · ${r.claimMethod === 'Cash' ? 'cash' : 'salary'}` : ''}</span>
                      {open && (
                        <button type="button" disabled={busy} onClick={() => settle([r.id], r.claimMethod === 'Salary' ? 'Salary' : 'Cash')} className="h-8 rounded-lg bg-forest px-2.5 text-xs font-semibold text-white">
                          {r.claimMethod === 'Salary' ? 'Add to salary' : 'Paid in cash'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!confirm}
        busy={busy}
        danger={confirm?.kind === 'cancel'}
        title={confirm?.kind === 'cancel' ? 'Cancel this missed lunch?' : 'Decline this claim?'}
        text={confirm?.kind === 'cancel'
          ? `${confirm?.row?.employee?.name || 'The employee'} will no longer see ${bdt(confirm?.row?.amount)} for ${confirm?.row ? dayLabel(confirm.row.date) : ''}. Use this only if it was marked by mistake.`
          : 'The credit goes back to "Not claimed" and the employee can claim it again.'}
        confirmLabel={confirm?.kind === 'cancel' ? 'Cancel it' : 'Decline'}
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      />
    </section>
  );
}
