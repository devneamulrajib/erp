// HRM > Employees & Salaries > Dues tab.
// What each employee owes the company (advance / loan, bills, lunch) and which salary
// months are still unpaid. Dues stay pending until a salary is paid; Pay Slip Process
// deducts them from that salary.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HandCoins, Receipt, CalendarClock, Users, Plus, Trash2, Eye, Search, UtensilsCrossed, Landmark, Loader2 } from 'lucide-react';
import {
  KpiCard, ViewDrawer, EmptyState, ErrorBanner, ConfirmDialog, Toast, useToast, TableSkeleton,
  btnPrimary, btnOutline, cardClass, inputClass, money,
} from './inventory/AdjustmentKit';
import { getDuesOverview, getEmployeeDues, addEmployeeDue, deleteSalaryDeduction } from '../api/paySlip';
import { pauseEmployeeAdvance, resumeEmployeeAdvance } from '../api/employee';

const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;
const KIND = {
  advance: { label: 'Advance / loan', cls: 'bg-amber-50 text-amber-700', icon: Landmark },
  bill: { label: 'Bill', cls: 'bg-stone-100 text-slate-700', icon: Receipt },
  lunch: { label: 'Lunch', cls: 'bg-lime-100 text-forest', icon: UtensilsCrossed },
};

function KindBadge({ kind }) {
  const k = KIND[kind] || KIND.bill;
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${k.cls}`}>{k.label}</span>;
}

function AddBillForm({ employeeId, onSaved }) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    const next = {};
    if (!title.trim()) next.title = 'Write what the bill is for';
    if (!(Number(amount) > 0)) next.amount = 'Enter an amount';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await addEmployeeDue({ employeeId, title: title.trim(), amount: Number(amount), date, note });
      setTitle(''); setAmount(''); setNote(''); setDate(todayISO());
      onSaved();
    } catch (err) {
      setErrors({ form: errMsg(err, 'Could not add the bill') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`${cardClass} space-y-3 p-4`}>
      <p className="text-sm font-semibold text-slate-900">Add a bill</p>
      <p className="-mt-2 text-xs text-slate-500">Anything the employee owes (phone bill, damage, snacks…). It is taken from the next salary that is paid.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reason, e.g. Mobile bill – November" maxLength={200} className={inputClass} />
          {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
        </div>
        <div>
          <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (৳)" className={inputClass} />
          {errors.amount && <p className="mt-1 text-xs text-rose-600">{errors.amount}</p>}
        </div>
        <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" maxLength={250} className={`${inputClass} sm:col-span-2`} />
      </div>
      {errors.form && <p className="text-xs text-rose-600">{errors.form}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add bill
        </button>
      </div>
    </form>
  );
}

function DuesLedger({ employeeId, onChanged, setToast }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pausingId, setPausingId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await getEmployeeDues(employeeId));
    } catch (err) {
      setError(errMsg(err, 'Could not load dues'));
    }
  }, [employeeId]);

  useEffect(() => { load(); }, [load]);

  async function removeBill() {
    setBusy(true);
    try {
      await deleteSalaryDeduction(confirm.deductionId);
      setToast({ type: 'ok', message: 'Bill removed' });
      setConfirm(null);
      await load();
      onChanged();
    } catch (err) {
      setToast({ type: 'err', message: errMsg(err, 'Could not remove the bill') });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <TableSkeleton rows={5} />;
  const { pending, totals, salaryPending, history } = data;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className={`${cardClass} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Employee owes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">{money(totals.total)}</p>
          <p className="text-[11px] text-slate-400">Next salary takes about {money(totals.nextSalary)}</p>
        </div>
        <div className={`${cardClass} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Salary pending</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-forest">{money(salaryPending.total)}</p>
          <p className="text-[11px] text-slate-400">{salaryPending.months.length ? salaryPending.months.map((m) => m.label).join(', ') : 'All salaries paid'}</p>
        </div>
      </div>

      <section>
        <p className="mb-2 text-sm font-semibold text-slate-900">Pending dues</p>
        {pending.length === 0 ? (
          <p className={`${cardClass} px-4 py-6 text-center text-sm text-slate-500`}>Nothing pending.</p>
        ) : (
          <ul className={`${cardClass} divide-y divide-stone-100`}>
            {pending.map((l) => (
              <li key={l.key} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><KindBadge kind={l.kind} />{l.carried && <span className="text-[11px] text-slate-400">carried over</span>}{l.running && <span className="text-[11px] text-slate-400">this month so far</span>}</div>
                  <p className="mt-1 text-sm font-medium text-slate-800">{l.title}</p>
                  <p className="text-[11px] text-slate-400">
                    {l.kind === 'advance'
                      ? [
                          l.requestDate ? `Requested ${l.requestDate}` : '',
                          l.advanceType || '',
                          Number(l.originalAmount) ? `Original ${money(l.originalAmount)}` : '',
                          `Left ${money(l.outstanding)}`,
                          l.reason || '',
                          Number(l.missed) > 0 ? `${l.missed} missed` : '',
                          l.paused ? (l.pauseNote ? `Paused · ${l.pauseNote}` : 'Paused') : '',
                          l.startsFrom ? `from ${l.startsFrom.label}` : '',
                        ].filter(Boolean).join(' · ')
                      : l.date ? `Dated ${l.date}` : ''}
                    {l.kind !== 'advance' && l.note ? ` · ${l.note}` : ''}
                  </p>
                  {l.kind === 'advance' && l.advanceId && (
                    <button type="button" disabled={pausingId === l.advanceId}
                      onClick={async () => {
                        setPausingId(l.advanceId);
                        try {
                          if (l.paused) await resumeEmployeeAdvance(l.advanceId);
                          else {
                            const note = window.prompt('Pause this advance or loan? Optional note:', l.pauseNote || '');
                            if (note === null) return;
                            await pauseEmployeeAdvance(l.advanceId, note);
                          }
                          setToast({ type: 'ok', message: l.paused ? 'Deduction resumed' : 'Deduction paused' });
                          await load();
                          onChanged();
                        } catch (err) {
                          setToast({ type: 'err', message: errMsg(err, 'Could not update this advance') });
                        } finally {
                          setPausingId(null);
                        }
                      }}
                      className="mt-1 text-xs font-semibold text-forest hover:underline disabled:opacity-50">
                      {pausingId === l.advanceId ? 'Saving…' : l.paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-bold tabular-nums text-slate-900">{money(l.outstanding)}</span>
                  {l.kind === 'bill' && l.deductionId && (
                    <button type="button" onClick={() => setConfirm(l)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove bill">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AddBillForm employeeId={employeeId} onSaved={() => { setToast({ type: 'ok', message: 'Bill added' }); load(); onChanged(); }} />

      <section>
        <p className="mb-2 text-sm font-semibold text-slate-900">Cleared from salary</p>
        {history.filter((h) => h.lines.length).length === 0 ? (
          <p className="text-sm text-slate-500">No dues cleared yet.</p>
        ) : (
          <div className="space-y-2">
            {history.filter((h) => h.lines.length).map((h) => (
              <div key={h.slipId} className={`${cardClass} p-4`}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-800">{h.label} salary <span className="font-normal text-slate-400">· paid {h.paidDate || '—'}</span></p>
                  <p className="text-sm font-bold tabular-nums text-slate-900">{money(h.total)}</p>
                </div>
                <ul className="mt-2 space-y-1">
                  {h.lines.map((l, i) => (
                    <li key={i} className="flex justify-between text-xs text-slate-500"><span className="truncate pr-3">{l.title}</span><span className="tabular-nums">{money(l.amount)}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={!!confirm}
        title="Remove this bill?"
        text={confirm ? `${confirm.title} (${money(confirm.outstanding)}) will no longer be taken from salary.` : ''}
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={removeBill}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default function EmployeeDuesPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyOwing, setOnlyOwing] = useState(true);
  const [openEmp, setOpenEmp] = useState(null);
  const [toast, setToast] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      setRows(await getDuesOverview());
    } catch (err) {
      setError(errMsg(err, 'Could not load dues'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => rows.filter((r) => {
    if (onlyOwing && !(r.dues.total > 0) && !(r.salaryPending.count > 0)) return false;
    const q = search.trim().toLowerCase();
    return !q || [r.name, r.code, r.department].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
  }), [rows, search, onlyOwing]);

  const totalOwed = rows.reduce((s, r) => s + r.dues.total, 0);
  const nextSalary = rows.reduce((s, r) => s + r.dues.nextSalary, 0);
  const salaryOwed = rows.reduce((s, r) => s + r.salaryPending.total, 0);
  const owingCount = rows.filter((r) => r.dues.total > 0).length;

  return (
    <div className="space-y-5 p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Employee dues</h2>
        <p className="text-sm text-slate-500">Advance, loan, lunch and other bills stay pending here until salary is paid. Paying a salary in Pay Slip Process clears them.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Employees owe" value={money(totalOwed)} icon={HandCoins} tone="amber" loading={loading} hint="Advance, loan, bills, lunch" />
        <KpiCard label="Due from next salary" value={money(nextSalary)} icon={Receipt} tone="forest" loading={loading} hint="Installments + bills + lunch" />
        <KpiCard label="Salary pending" value={money(salaryOwed)} icon={CalendarClock} tone="lime" loading={loading} hint="Company owes employees" />
        <KpiCard label="Employees with dues" value={owingCount} icon={Users} tone="slate" loading={loading} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-3 size-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee" className={`${inputClass} pl-9`} />
        </div>
        <button type="button" onClick={() => setOnlyOwing(true)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${onlyOwing ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600'}`}>With dues / pending salary</button>
        <button type="button" onClick={() => setOnlyOwing(false)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!onlyOwing ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600'}`}>All employees</button>
        {(search || !onlyOwing) && <button type="button" onClick={() => { setSearch(''); setOnlyOwing(true); }} className={btnOutline}>Reset</button>}
      </div>

      <ErrorBanner message={error} onRetry={load} />

      {loading ? <TableSkeleton rows={6} /> : filtered.length === 0 ? (
        <EmptyState icon={HandCoins} title="No pending dues" text="Nobody owes the company anything and every salary is paid." />
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5 text-right">Advance / loan</th>
                  <th className="px-3 py-2.5 text-right">Bills</th>
                  <th className="px-3 py-2.5 text-right">Lunch</th>
                  <th className="px-3 py-2.5 text-right">Total owed</th>
                  <th className="px-3 py-2.5 text-right">Next salary</th>
                  <th className="px-3 py-2.5">Salary pending</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.employeeId} className="border-b border-stone-100 last:border-0 hover:bg-stone-50/60">
                    <td className="px-3 py-2.5"><p className="font-semibold text-slate-800">{r.name}</p><p className="text-[11px] text-slate-400">{r.code}{r.department ? ` · ${r.department}` : ''}</p></td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{money(r.dues.advance)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{money(r.dues.bills)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{money(r.dues.lunch)}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-amber-700">{money(r.dues.total)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{money(r.dues.nextSalary)}</td>
                    <td className="px-3 py-2.5">
                      {r.salaryPending.count ? (
                        <span className="inline-flex items-center rounded-full bg-lime-100 px-2 py-0.5 text-[11px] font-semibold text-forest" title={r.salaryPending.months.join(', ')}>
                          {r.salaryPending.count} month{r.salaryPending.count === 1 ? '' : 's'} · {money(r.salaryPending.total)}
                        </span>
                      ) : <span className="text-xs text-slate-400">Paid up</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button type="button" onClick={() => setOpenEmp(r)} className={btnOutline}><Eye className="size-4" /> Ledger</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-2 md:hidden">
            {filtered.map((r) => (
              <button key={r.employeeId} type="button" onClick={() => setOpenEmp(r)} className={`${cardClass} block w-full p-4 text-left`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="font-semibold text-slate-800">{r.name}</p><p className="text-[11px] text-slate-400">{r.code}</p></div>
                  <p className="text-base font-bold tabular-nums text-amber-700">{money(r.dues.total)}</p>
                </div>
                <p className="mt-1 text-xs text-slate-500">Next salary {money(r.dues.nextSalary)}{r.salaryPending.count ? ` · Salary pending: ${r.salaryPending.months.join(', ')}` : ''}</p>
              </button>
            ))}
          </div>
        </>
      )}

      <ViewDrawer open={!!openEmp} title={openEmp ? `${openEmp.name} · dues` : ''} onClose={() => setOpenEmp(null)}>
        {openEmp && <DuesLedger employeeId={openEmp.employeeId} onChanged={load} setToast={setToast} />}
      </ViewDrawer>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
