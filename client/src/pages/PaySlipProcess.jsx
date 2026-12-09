import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Banknote, X, Undo2, Settings2, Trash2, Ban, RefreshCcw,
  Loader2, Download, Check, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { PageHeader, PageShell } from '../components/inventory/AdjustmentKit';
import api from '../api/axios';
import {
  previewPaySlips, generatePaySlips, payPaySlip, unpayPaySlip, addSalaryDeduction, getPaySlipDues, emailPaySlip,
  downloadPaySlipPdf, downloadPayrollReportPdf, markSalariesPaid, unmarkSalaryPaid, getYearGrid,
  getStandingDeductions, createStandingDeduction, toggleStandingDeduction, deleteStandingDeduction,
} from '../api/paySlip';
import { getEmployees, pauseEmployeeAdvance, resumeEmployeeAdvance } from '../api/employee';
import { requestMonthlyBudget, getMonthlyBudgetSummary, cancelMonthlyBudgetRequest } from '../api/monthlyBudget';

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' })
);

// Bangladeshi grouping (lakh / crore): ৳1,19,000.
function fmt(n) {
  const v = Number(n || 0);
  const hasFraction = Math.round(Math.abs(v) * 100) % 100 !== 0;
  return `৳${v.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

const btnPrimary = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-petrol-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-petrol-700 disabled:opacity-60';
const btnSecondary = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-graphite-200 bg-white px-3.5 text-sm font-semibold text-graphite-800 shadow-xs transition hover:border-graphite-300 hover:bg-graphite-50 disabled:opacity-60';
const btnDanger = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 text-sm font-semibold text-rose-600 shadow-xs transition hover:bg-rose-50 disabled:opacity-60';
const selectCls = 'h-10 rounded-lg border border-graphite-200 bg-white px-3 text-sm font-medium text-graphite-800 shadow-xs outline-none transition focus:border-petrol-500 focus:ring-4 focus:ring-petrol-500/15';
const fieldCls = 'w-full rounded-lg border border-graphite-200 bg-white px-3 py-2.5 text-sm text-graphite-900 outline-none transition placeholder:text-graphite-400 focus:border-petrol-500 focus:ring-4 focus:ring-petrol-500/15';

function FieldLabel({ children }) {
  return <label className="mb-1.5 block text-[13px] font-medium text-graphite-600">{children}</label>;
}

function Alert({ children }) {
  if (!children) return null;
  return <div role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{children}</div>;
}

function ModalFrame({ title, subtitle, onClose, children, footer, width = 'max-w-md' }) {
  return (
    <div className="fixed inset-0 z-[10050] overflow-y-auto overscroll-contain bg-slate-900/40">
      <div className="flex min-h-full items-end justify-center p-3 sm:items-center sm:p-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={cx('flex max-h-[min(100dvh-1.5rem,920px)] w-full flex-col overflow-hidden rounded-2xl border border-graphite-200 bg-white shadow-2xl', width)}
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-graphite-100 px-5 py-4">
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-tight text-graphite-950">{title}</h3>
              {subtitle ? <p className="mt-1 text-sm text-graphite-500">{subtitle}</p> : null}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-graphite-400 transition hover:bg-graphite-100 hover:text-graphite-700">
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? <div className="shrink-0 border-t border-graphite-100 px-5 py-4">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}

function AddAdjustmentModal({ employee, year, month, onClose, onSaved }) {
  const [type, setType] = useState('Deduction');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Please enter a title (e.g. "Meal Bill" or "Eid Bonus")');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError('Please enter an amount greater than 0');
      return;
    }

    setSaving(true);
    try {
      await addSalaryDeduction({
        employeeId: employee.employeeId, title: title.trim(), amount, month, year, note, type,
      });
      onSaved();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save this. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const deduction = type === 'Deduction';

  return (
    <ModalFrame title={`${employee.name}`} subtitle={`${MONTHS[month - 1]} ${year}`} onClose={onClose}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-graphite-100 p-1">
        {['Deduction', 'Addition'].map((t) => {
          const on = type === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={cx(
                'rounded-md py-2 text-sm font-semibold transition',
                on && t === 'Deduction' && 'bg-white text-amber-700 shadow-xs',
                on && t === 'Addition' && 'bg-white text-emerald-700 shadow-xs',
                !on && 'text-graphite-500 hover:text-graphite-800',
              )}
            >
              {t === 'Deduction' ? 'Deduction' : 'Bonus / Addition'}
            </button>
          );
        })}
      </div>

      <form onSubmit={submit} className="space-y-3.5">
        <Alert>{error}</Alert>
        <div>
          <FieldLabel>Title</FieldLabel>
          <input value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder={deduction ? 'e.g. Meal Bill' : 'e.g. Eid Bonus'}
            className={fieldCls} />
        </div>
        <div>
          <FieldLabel>Amount</FieldLabel>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
            className={cx(fieldCls, 'tabular-nums')} />
        </div>
        <div>
          <FieldLabel>Note (optional)</FieldLabel>
          <input value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Why this was added"
            className={fieldCls} />
        </div>
        <button type="submit" disabled={saving} className={cx(btnPrimary, 'w-full')}>
          {saving ? 'Saving…' : deduction ? 'Add Deduction' : 'Add Bonus'}
        </button>
      </form>
    </ModalFrame>
  );
}

const DUE_KIND = { advance: 'Advance / loan', bill: 'Bill', lunch: 'Lunch' };

function shortDate(value) {
  if (!value) return '';
  const s = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function advanceDetailText(l) {
  const bits = [];
  if (l.requestDate) bits.push(`Requested ${shortDate(l.requestDate)}`);
  if (l.advanceType) bits.push(l.advanceType);
  if (Number(l.originalAmount)) bits.push(`Original ${fmt(l.originalAmount)}`);
  bits.push(`Left ${fmt(l.full ?? l.outstanding)}`);
  if (l.reason) bits.push(l.reason);
  if (Number(l.missed) > 0) bits.push(`${l.missed} missed installment${Number(l.missed) === 1 ? '' : 's'}`);
  if (l.paused) bits.push(l.pauseNote ? `Paused · ${l.pauseNote}` : 'Paused — not deducted unless you tick it');
  else if (!l.includeDefault && l.startsFrom) bits.push(`Starts ${l.startsFrom.label || ''}`.trim());
  return bits.join(' · ');
}

// Pending dues of one employee, ticked = taken from this salary. Admin can untick a
// line or lower its amount; whatever is not taken stays pending for the next salary.
function DuesChecklist({ slipId, onChange, onNet }) {
  const [data, setData] = useState(null);
  const [lines, setLines] = useState([]);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const [pausingId, setPausingId] = useState(null);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    getPaySlipDues(slipId).then((d) => {
      if (!alive) return;
      setData(d);
      setLines(d.lines.map((l) => ({ ...l, checked: !!l.includeDefault, value: String(l.amount) })));
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [slipId, tick]);

  useEffect(() => {
    if (!data) return;
    onChange(lines.filter((l) => l.checked).map((l) => ({ key: l.key, amount: Math.min(Number(l.value) || 0, l.full) })));
    if (!onNet) return;
    const base = Number(data.grossSalary) + Number(data.additionTotal) - Number(data.standingDeduction);
    const wanted = lines.filter((l) => l.checked).reduce((s, l) => s + Math.min(Number(l.value) || 0, l.full), 0);
    const taken = Math.min(wanted, Math.max(0, base));
    onNet(Math.max(0, base) - taken);
  }, [lines, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <p className="text-xs text-graphite-400">Could not load dues — the usual deductions will be applied.</p>;
  if (!data) return <p className="text-xs text-graphite-400">Loading dues…</p>;

  const update = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const base = Number(data.grossSalary) + Number(data.additionTotal) - Number(data.standingDeduction);
  const wanted = lines.filter((l) => l.checked).reduce((s, l) => s + Math.min(Number(l.value) || 0, l.full), 0);
  const taken = Math.min(wanted, Math.max(0, base));
  const carried = wanted - taken;
  const net = Math.max(0, base) - taken;

  async function togglePause(line) {
    setPausingId(line.advanceId);
    try {
      if (line.paused) await resumeEmployeeAdvance(line.advanceId);
      else {
        const note = window.prompt('Pause this advance or loan? It will not be deducted until you resume it. Optional note:', line.pauseNote || '');
        if (note === null) return;
        await pauseEmployeeAdvance(line.advanceId, note);
      }
      setTick((n) => n + 1);
    } catch (err) {
      window.alert(err.response?.data?.message || 'Could not update this advance');
    } finally {
      setPausingId(null);
    }
  }

  const carry = data.salaryCarry || [];

  return (
    <div className="rounded-xl border border-graphite-200 bg-graphite-50 p-3.5">
      <p className="text-sm font-semibold text-graphite-800">Dues to clear with this salary</p>
      {carry.length > 0 && (
        <ul className="mt-2.5 space-y-1.5">
          {carry.map((l) => (
            <li key={l.key || `${l.year}-${l.month}`} className="rounded-lg border border-emerald-100 bg-emerald-50/70 px-2.5 py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-graphite-800">{l.title}</p>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-emerald-700">+ {fmt(l.amount)}</p>
              </div>
              <p className="text-xs text-graphite-500">{l.note || `${l.label} is still unpaid and is added to this salary.`}</p>
            </li>
          ))}
        </ul>
      )}
      {lines.length === 0 ? (
        <p className="mt-1.5 text-xs text-graphite-500">No pending dues.</p>
      ) : (
        <ul className="mt-2.5 max-h-64 space-y-1.5 overflow-y-auto">
          {lines.map((l) => (
            <li key={l.key} className="flex items-start gap-2.5 rounded-lg border border-graphite-200 bg-white px-2.5 py-2">
              <input type="checkbox" checked={l.checked} onChange={(e) => update(l.key, { checked: e.target.checked })} className="mt-1 size-4 accent-petrol-700" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-graphite-800" title={l.title}>{l.title}</p>
                <p className="text-xs leading-5 text-graphite-500">
                  {l.kind === 'advance' ? advanceDetailText(l) : (
                    <>
                      {DUE_KIND[l.kind] || 'Due'}
                      {l.date ? ` · ${shortDate(l.date)}` : ''}
                      {l.note ? ` · ${l.note}` : ''}
                      {!l.includeDefault ? ' · later month' : ''}
                    </>
                  )}
                </p>
                {l.kind === 'advance' && l.advanceId && (
                  <button type="button" disabled={pausingId === l.advanceId} onClick={() => togglePause(l)}
                    className="mt-1 text-xs font-semibold text-petrol-700 hover:underline disabled:opacity-50">
                    {pausingId === l.advanceId ? 'Saving…' : l.paused ? 'Resume deduction' : 'Pause deduction'}
                  </button>
                )}
              </div>
              <input type="number" min="0" max={l.full} step="0.01" value={l.value} disabled={!l.checked}
                onChange={(e) => update(l.key, { value: e.target.value })}
                className="h-8 w-24 rounded-lg border border-graphite-200 px-2 text-right text-xs tabular-nums outline-none focus:border-petrol-500 disabled:bg-graphite-50 disabled:text-graphite-300" />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2.5 space-y-1 border-t border-graphite-200 pt-2.5 text-sm">
        <div className="flex justify-between text-graphite-500"><span>Salary before dues</span><span className="tabular-nums">{fmt(base)}</span></div>
        <div className="flex justify-between text-graphite-500"><span>Dues taken</span><span className="tabular-nums">− {fmt(taken)}</span></div>
        <div className="flex justify-between font-semibold text-graphite-950"><span>Net to pay</span><span className="tabular-nums">{fmt(net)}</span></div>
        {carried > 0 && <p className="pt-1 text-xs text-amber-700">{fmt(carried)} does not fit in this salary and stays pending for the next one.</p>}
      </div>
    </div>
  );
}

function PayModal({ title, slip, onClose, onConfirm }) {
  const [accounts, setAccounts] = useState([]);
  const [budgetCategories, setBudgetCategories] = useState([]);
  const [drAccount, setDrAccount] = useState('');
  const [crAccount, setCrAccount] = useState('');
  const [budgetCategory, setBudgetCategory] = useState('');
  // Day the salary was actually handed over (October salary is often paid in November).
  const [paidDate, setPaidDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dueLines, setDueLines] = useState(undefined); // undefined = server defaults (Pay All)
  const [net, setNet] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [amountEdited, setAmountEdited] = useState(false);

  useEffect(() => {
    if (net == null || amountEdited) return;
    setPayAmount(String(Math.round(net * 100) / 100));
  }, [net, amountEdited]);

  useEffect(() => {
    api.get('/chart-of-accounts').then((res) => setAccounts(res.data || [])).catch(() => setAccounts([]));
    api.get('/budget-categories').then((res) => {
      const cats = (res.data || []).filter((c) => !c.parentId);
      setBudgetCategories(cats);
      const salary = cats.find((c) => (c.name || '').toLowerCase() === 'salary');
      if (salary) setBudgetCategory(String(salary.id));
    }).catch(() => setBudgetCategories([]));
  }, []);

  async function confirm() {
    if (!drAccount || !crAccount) return;
    setBusy(true);
    setError('');
    try {
      const body = { drAccount, crAccount, budgetCategory: budgetCategory || undefined, paidDate: paidDate || undefined, dueLines };
      if (slip && amountEdited && payAmount !== '') body.payAmount = Number(payAmount);
      await onConfirm(body);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete payment');
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title={title}
      onClose={onClose}
      width={slip ? 'max-w-lg' : 'max-w-md'}
      footer={(
        <button type="button" onClick={confirm} disabled={busy || !drAccount || !crAccount} className={cx(btnPrimary, 'w-full')}>
          {busy ? 'Processing…' : 'Confirm Payment'}
        </button>
      )}
    >
      <div className="space-y-3.5">
        <Alert>{error}</Alert>
        <div>
          <FieldLabel>Debit Account (Salary Expense)</FieldLabel>
          <select value={drAccount} onChange={(e) => setDrAccount(e.target.value)} className={fieldCls}>
            <option value="">Select account</option>
            {accounts.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel>Credit Account (Cash / Bank)</FieldLabel>
          <select value={crAccount} onChange={(e) => setCrAccount(e.target.value)} className={fieldCls}>
            <option value="">Select account</option>
            {accounts.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel>Deduct From Budget Category</FieldLabel>
          <select value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)} className={fieldCls}>
            <option value="">No budget tracking</option>
            {budgetCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel>Payment Date</FieldLabel>
          <input type="date" value={paidDate} max={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })}
            onChange={(e) => setPaidDate(e.target.value)}
            className={fieldCls} />
        </div>
        {slip ? (
          <>
            <DuesChecklist slipId={slip.id} onChange={setDueLines} onNet={setNet} />
            <div>
              <FieldLabel>Amount to pay</FieldLabel>
              <input type="number" min="0" step="0.01" value={payAmount}
                onChange={(e) => { setAmountEdited(true); setPayAmount(e.target.value); }}
                className={cx(fieldCls, 'tabular-nums')} />
              <p className="mt-1.5 text-xs text-graphite-400">Leave this to pay the full net. A smaller amount carries the rest to the next salary.</p>
              {net != null && Number(payAmount) >= 0 && Number(payAmount) < net - 0.001 && (
                <p className="mt-1 text-xs text-amber-700">{fmt(net - Number(payAmount))} will carry forward to the next salary.</p>
              )}
            </div>
          </>
        ) : (
          <p className="rounded-xl bg-graphite-50 px-3.5 py-3 text-xs leading-5 text-graphite-500">
            Each person is paid in full. Older unpaid months included in that salary are cleared once.
          </p>
        )}
      </div>
    </ModalFrame>
  );
}

function StandingDeductionsModal({ onClose, onChanged }) {
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('Deduction');
  const [appliesTo, setAppliesTo] = useState('All');
  const [employeeId, setEmployeeId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function load() {
    setLoading(true);
    getStandingDeductions().then(setRows).catch(() => setRows([])).finally(() => setLoading(false));
  }
  useEffect(() => {
    load();
    getEmployees().then((res) => setEmployees(res.data || [])).catch(() => {});
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!title.trim() || !amount || Number(amount) <= 0) {
      setError('Enter a title and an amount greater than 0');
      return;
    }
    if (appliesTo === 'Employee' && !employeeId) {
      setError('Select which employee this applies to');
      return;
    }
    setSaving(true);
    try {
      await createStandingDeduction({
        title: title.trim(), amount, type, appliesTo,
        employeeId: appliesTo === 'Employee' ? employeeId : undefined,
      });
      setTitle(''); setAmount(''); setEmployeeId(''); setAppliesTo('All'); setType('Deduction');
      load();
      onChanged();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(id) {
    await toggleStandingDeduction(id);
    load();
    onChanged();
  }

  async function handleDelete(id) {
    if (!window.confirm('Remove this standing deduction permanently? It will no longer apply to future payroll.')) return;
    await deleteStandingDeduction(id);
    load();
    onChanged();
  }

  return (
    <ModalFrame
      title="Standing Deductions / Additions"
      subtitle="Recurring items applied automatically every payroll month until deactivated."
      onClose={onClose}
      width="max-w-xl"
    >
      <Alert>{error}</Alert>
      <form onSubmit={submit} className="mt-4 space-y-3.5 border-b border-graphite-100 pb-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Title</FieldLabel>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Food Allowance" className={fieldCls} />
          </div>
          <div>
            <FieldLabel>Amount (per month)</FieldLabel>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1000" className={cx(fieldCls, 'tabular-nums')} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Type</FieldLabel>
            <select value={type} onChange={(e) => setType(e.target.value)} className={fieldCls}>
              <option value="Deduction">Deduction</option>
              <option value="Addition">Addition</option>
            </select>
          </div>
          <div>
            <FieldLabel>Applies To</FieldLabel>
            <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value)} className={fieldCls}>
              <option value="All">All Employees</option>
              <option value="Employee">One Employee</option>
            </select>
          </div>
        </div>
        {appliesTo === 'Employee' && (
          <div>
            <FieldLabel>Employee</FieldLabel>
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className={fieldCls}>
              <option value="">Select employee</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}
            </select>
          </div>
        )}
        <button type="submit" disabled={saving} className={btnPrimary}>
          <Plus className="size-4" /> {saving ? 'Saving…' : 'Add Standing Item'}
        </button>
      </form>

      <div className="mt-4">
        {loading ? (
          <p className="py-6 text-center text-sm text-graphite-400">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-graphite-400">No standing deductions set up yet.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className={cx('flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3', r.active ? 'border-graphite-200 bg-white' : 'border-graphite-100 bg-graphite-50 opacity-60')}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-graphite-900">
                    <span className="truncate">{r.title}</span>
                    <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', r.type === 'Addition' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>
                      {r.type === 'Addition' ? '+' : '−'}{fmt(r.amount)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-graphite-500">
                    {r.appliesTo === 'All' ? 'All employees' : r.employee ? `${r.employee.name} (${r.employee.code})` : 'One employee'}
                    {!r.active && ' · Inactive'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => handleToggle(r.id)} title={r.active ? 'Deactivate' : 'Reactivate'}
                    className="flex size-8 items-center justify-center rounded-lg border border-graphite-200 text-graphite-500 transition hover:bg-graphite-50">
                    {r.active ? <Ban className="size-3.5" /> : <RefreshCcw className="size-3.5" />}
                  </button>
                  <button type="button" onClick={() => handleDelete(r.id)} title="Delete"
                    className="flex size-8 items-center justify-center rounded-lg border border-graphite-200 text-rose-600 transition hover:bg-rose-50">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalFrame>
  );
}

function dhakaParts() {
  const [y, m] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }).split('-');
  return { year: Number(y), month: Number(m) };
}

function MarkPaidModal({ people, onClose, onSaved }) {
  const months = [];
  const seen = new Set();
  for (const person of people) {
    for (const m of person.months || []) {
      const key = `${m.year}-${m.month}`;
      if (seen.has(key)) continue;
      seen.add(key);
      months.push(m);
    }
  }
  months.sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  const [picked, setPicked] = useState(() => new Set(months.map((m) => `${m.year}-${m.month}`)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function toggle(key) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function save() {
    const chosen = months.filter((m) => picked.has(`${m.year}-${m.month}`));
    const items = [];
    for (const person of people) {
      const due = new Set((person.months || []).map((m) => `${m.year}-${m.month}`));
      for (const m of chosen) {
        if (due.has(`${m.year}-${m.month}`)) items.push({ employeeId: person.employeeId, year: m.year, month: m.month });
      }
    }
    if (!items.length) {
      setError('Choose a month that is still unpaid.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await markSalariesPaid(items);
      onSaved(result);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record these months');
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title="Record months as paid"
      subtitle="No cash voucher and no budget expense. These months will not be paid again."
      onClose={onClose}
      footer={(
        <button type="button" onClick={save} disabled={busy || !months.length} className={cx(btnPrimary, 'w-full')}>
          {busy ? 'Saving…' : 'Record as paid'}
        </button>
      )}
    >
      <div className="space-y-3">
        <Alert>{error}</Alert>
        <p className="text-sm text-graphite-600">
          {people.length === 1 ? people[0].name : `${people.length} employees`}
        </p>
        {months.length === 0 ? (
          <p className="text-sm text-graphite-500">No unpaid months to record.</p>
        ) : (
          <ul className="space-y-1.5">
            {months.map((m) => {
              const key = `${m.year}-${m.month}`;
              return (
                <li key={key}>
                  <label className="flex items-center gap-2.5 rounded-lg border border-graphite-200 px-3 py-2 text-sm">
                    <input type="checkbox" checked={picked.has(key)} onChange={() => toggle(key)} className="size-4 accent-petrol-700" />
                    <span className="font-medium text-graphite-900">{m.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalFrame>
  );
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CELL = {
  na: 'bg-graphite-50 text-transparent',
  future: 'bg-white text-graphite-300',
  running: 'bg-graphite-100 text-graphite-700',
  pending: 'bg-amber-50 text-amber-800 hover:bg-amber-100',
  draft: 'bg-amber-50 text-amber-800 hover:bg-amber-100',
  paid: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
  partial: 'bg-saffron-50 text-saffron-900 hover:bg-saffron-100',
  recorded: 'bg-petrol-50 text-petrol-800 hover:bg-petrol-100',
  included: 'bg-sky-50 text-sky-800 hover:bg-sky-100',
};

const CELL_WORD = {
  na: '',
  future: '',
  running: 'Open',
  pending: 'Due',
  draft: 'Due',
  paid: 'Paid',
  partial: 'Part',
  recorded: 'Paid',
  included: 'Paid',
};

function cellKey(employeeId, month) {
  return `${employeeId}-${month}`;
}

function canPayCell(cell) {
  return cell && (cell.state === 'pending' || cell.state === 'draft');
}

function canRecordCell(cell) {
  return cell && (cell.state === 'pending' || cell.state === 'draft' || cell.state === 'running');
}

export default function PaySlipProcess() {
  const today = dhakaParts();
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [focus, setFocus] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState('');
  const [payTarget, setPayTarget] = useState(null);
  const [payQueue, setPayQueue] = useState([]);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [standingOpen, setStandingOpen] = useState(false);
  const [markFor, setMarkFor] = useState(null);
  const [busy, setBusy] = useState('');
  const [salaryBudget, setSalaryBudget] = useState(null);
  const [budgetMonth, setBudgetMonth] = useState(today.month);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await getYearGrid(year);
      const next = data.rows || [];
      setRows(next);
      setFocus((cur) => {
        if (!cur) return null;
        const row = next.find((r) => r.employeeId === cur.row.employeeId);
        if (!row) return null;
        return { row, cell: row.months[cur.cell.month - 1] };
      });
    } catch (err) {
      setRows([]);
      setError(err.response?.data?.message || 'Could not load the year.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    getYearGrid(year)
      .then((data) => { if (alive) setRows(data.rows || []); })
      .catch((err) => { if (alive) { setRows([]); setError(err.response?.data?.message || 'Could not load the year.'); } })
      .finally(() => { if (alive) setLoading(false); });
    setSelected(new Set());
    setFocus(null);
    return () => { alive = false; };
  }, [year]);

  useEffect(() => {
    if (!focus) { setDetail(null); return undefined; }
    let alive = true;
    setDetail(null);
    setDetailError('');
    previewPaySlips(year, focus.cell.month, focus.row.employeeId)
      .then((list) => { if (alive) setDetail((list || [])[0] || null); })
      .catch(() => { if (alive) setDetailError('Could not load this month.'); });
    return () => { alive = false; };
  }, [focus, year]);

  useEffect(() => {
    setBudgetMonth(month);
    getMonthlyBudgetSummary(year, month)
      .then((summary) => {
        const salary = (summary.rows || []).find((r) => (r.name || '').toLowerCase() === 'salary');
        setSalaryBudget(salary || null);
      })
      .catch(() => setSalaryBudget(null));
  }, [year, month]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => [r.name, r.code, r.department, r.designation].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
  }, [rows, query]);

  function toggleSelect(row, cell) {
    if (!canPayCell(cell) && !canRecordCell(cell)) return;
    const key = cellKey(row.employeeId, cell.month);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function goMonth(nextMonth, nextYear = year) {
    setYear(nextYear);
    setMonth(nextMonth);
    setSelected(new Set());
    if (nextYear !== year) return;
    setFocus((cur) => {
      if (!cur) return null;
      const row = rows.find((r) => r.employeeId === cur.row.employeeId) || cur.row;
      const cell = row.months?.[nextMonth - 1];
      return cell && cell.state !== 'na' && cell.state !== 'future' ? { row, cell } : null;
    });
  }

  function shiftMonth(delta) {
    let y = year;
    let m = month + delta;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    goMonth(m, y);
  }

  function chosenCells() {
    const out = [];
    for (const row of rows) {
      for (const cell of row.months) {
        if (selected.has(cellKey(row.employeeId, cell.month))) out.push({ row, cell });
      }
    }
    out.sort((a, b) => (a.row.employeeId - b.row.employeeId) || (a.cell.month - b.cell.month));
    return out;
  }

  async function ensureSlip(row, cell) {
    if (cell.slipId && cell.state !== 'pending') {
      return { id: cell.slipId, employeeId: row.employeeId, month: cell.month, year };
    }
    const results = await generatePaySlips(year, cell.month, [row.employeeId]);
    const slip = (results || []).find((r) => r && r.id && !r.skipped);
    if (!slip) throw new Error((results || []).find((r) => r.skipped)?.reason || 'Could not open this month');
    return slip;
  }

  async function startPay(items) {
    const payable = items.filter(({ cell }) => canPayCell(cell));
    if (!payable.length) {
      setError('Choose a due month. The open month cannot be paid yet.');
      return;
    }
    setError('');
    if (payable.length === 1) {
      setBusy('pay');
      try {
        const { row, cell } = payable[0];
        const slip = await ensureSlip(row, cell);
        setPayTarget({ ...slip, employee: { name: row.name, email: row.email, code: row.code } });
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Could not open payment');
      } finally {
        setBusy('');
      }
      return;
    }
    setPayQueue(payable);
    setPayTarget('batch');
  }

  async function handlePay({ drAccount, crAccount, budgetCategory, paidDate, dueLines, payAmount }) {
    const queue = payTarget === 'batch' ? payQueue : [null];
    if (payTarget === 'batch') {
      for (const { row, cell } of queue) {
        const slip = await ensureSlip(row, cell);
        await payPaySlip(slip.id, { drAccount, crAccount, budgetCategory, paidDate });
      }
    } else {
      await payPaySlip(payTarget.id, {
        drAccount, crAccount, budgetCategory, paidDate, dueLines,
        ...(payAmount != null ? { payAmount } : {}),
      });
    }
    setPayTarget(null);
    setPayQueue([]);
    setSelected(new Set());
    await load();
  }

  async function handleUndo() {
    if (!focus?.cell.slipId) return;
    const recorded = focus.cell.state === 'recorded';
    const ok = window.confirm(recorded
      ? `Clear the paid record for ${SHORT[focus.cell.month - 1]}? No cash or budget changes.`
      : `Undo the ${SHORT[focus.cell.month - 1]} payment for ${focus.row.name}?`);
    if (!ok) return;
    setBusy('undo');
    setError('');
    try {
      if (recorded) await unmarkSalaryPaid(focus.cell.slipId);
      else await unpayPaySlip(focus.cell.slipId);
      setFocus(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not undo');
    } finally {
      setBusy('');
    }
  }

  async function handlePdfPerson() {
    if (!focus) return;
    setBusy('pdf');
    setError('');
    try {
      const slip = await ensureSlip(focus.row, focus.cell);
      await downloadPaySlipPdf({ ...slip, employee: focus.row, month: focus.cell.month, year });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not download the payslip');
    } finally {
      setBusy('');
    }
  }

  async function handlePdfYear() {
    setBusy('pdf');
    setError('');
    try {
      await downloadPayrollReportPdf({ year });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not download the report');
    } finally {
      setBusy('');
    }
  }

  async function pauseLine(adv) {
    if (!focus) return;
    setError('');
    try {
      if (adv.paused) await resumeEmployeeAdvance(adv.advanceId);
      else {
        const note = window.prompt('Pause this advance or loan?', adv.pauseNote || '');
        if (note === null) return;
        await pauseEmployeeAdvance(adv.advanceId, note);
      }
      const list = await previewPaySlips(year, focus.cell.month, focus.row.employeeId);
      setDetail((list || [])[0] || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update this advance');
    }
  }

  async function handleEmail() {
    if (!focus?.cell.slipId) return;
    setBusy('email');
    setError('');
    try {
      await emailPaySlip(focus.cell.slipId);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not email this payslip');
    } finally {
      setBusy('');
    }
  }

  async function handleBudget(kind) {
    const month = budgetMonth;
    if (kind === 'cancel') {
      if (!salaryBudget?.monthlyBudgetId) return;
      if (!window.confirm(`Cancel the pending salary budget for ${SHORT[month - 1]} ${year}?`)) return;
      setBusy('budget');
      try {
        await cancelMonthlyBudgetRequest(salaryBudget.monthlyBudgetId);
      } catch (err) {
        setError(err.response?.data?.message || 'Could not cancel the budget request');
      } finally {
        setBusy('');
      }
      const summary = await getMonthlyBudgetSummary(year, month).catch(() => null);
      const salary = (summary?.rows || []).find((r) => (r.name || '').toLowerCase() === 'salary');
      setSalaryBudget(salary || null);
      return;
    }
    setBusy('budget');
    setError('');
    try {
      const cats = (await api.get('/budget-categories')).data || [];
      const salaryCat = cats.find((c) => !c.parentId && (c.name || '').toLowerCase() === 'salary');
      if (!salaryCat) {
        setError('No Salary budget category found.');
        return;
      }
      const preview = await previewPaySlips(year, month);
      const total = (preview || []).reduce((sum, r) => sum + Number(r.netSalary || 0), 0);
      if (!(total > 0)) {
        setError('Nothing to request for this month.');
        return;
      }
      await requestMonthlyBudget({
        budgetCategoryId: salaryCat.id, year, month, requestedAmount: total,
        note: `Payroll ${SHORT[month - 1]} ${year}`,
      });
      const summary = await getMonthlyBudgetSummary(year, month);
      const salary = (summary.rows || []).find((r) => (r.name || '').toLowerCase() === 'salary');
      setSalaryBudget(salary || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the budget request');
    } finally {
      setBusy('');
    }
  }

  const years = Array.from(new Set([year, ...Array.from({ length: 7 }, (_, i) => today.year - 5 + i)])).sort((a, b) => a - b);
  const picked = chosenCells();
  const monthRows = visible.map((row) => ({ row, cell: row.months[month - 1] })).filter((x) => x.cell);
  const dueThisMonth = monthRows.filter((x) => canPayCell(x.cell));
  const recordThisMonth = monthRows.filter((x) => canRecordCell(x.cell));
  const budgetPending = Boolean(salaryBudget?.monthlyBudgetId && salaryBudget.status === 'Pending');

  return (
    <PageShell>
      <PageHeader title="Payroll" subtitle="Year view. Open a month to pay it, or record it as already paid.">
        <button type="button" onClick={handlePdfYear} disabled={busy === 'pdf'} className={btnSecondary}>
          {busy === 'pdf' ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} PDF
        </button>
        <button type="button" onClick={() => setStandingOpen(true)} className={btnSecondary}>
          <Settings2 className="size-4" /> Standing
        </button>
        <button type="button" onClick={() => handleBudget('request')} disabled={busy === 'budget'} className={btnSecondary}>
          <Banknote className="size-4" /> Budget · {SHORT[budgetMonth - 1]}
        </button>
        {budgetPending && (
          <button type="button" onClick={() => handleBudget('cancel')} className={btnDanger}>
            <Undo2 className="size-4" /> Undo budget
          </button>
        )}
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shiftMonth(-1)} className={cx(btnSecondary, 'w-10 px-0')} aria-label="Previous month">
            <ChevronLeft className="size-4" />
          </button>
          <select className={cx(selectCls, 'min-w-[8.5rem]')} value={month} aria-label="Month" onChange={(e) => goMonth(Number(e.target.value))}>
            {SHORT.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
          <select className={cx(selectCls, 'w-[5.75rem]')} value={year} aria-label="Year" onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button type="button" onClick={() => shiftMonth(1)} className={cx(btnSecondary, 'w-10 px-0')} aria-label="Next month">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </PageHeader>

      {error && <div role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search employee" className={cx(fieldCls, 'max-w-xs')} />
        <Legend />
        <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-petrol-100 bg-petrol-50 px-3 py-2 sm:ml-auto sm:w-auto">
          <p className="text-sm font-semibold text-petrol-800">{SHORT[month - 1]} {year}</p>
          <span className="text-sm text-petrol-700">{dueThisMonth.length} due</span>
          <button type="button" onClick={() => startPay(dueThisMonth)} disabled={!dueThisMonth.length} className={btnPrimary}>
            Pay {SHORT[month - 1]}
          </button>
          <button type="button" onClick={() => setMarkFor(recordThisMonth)} disabled={!recordThisMonth.length} className={btnSecondary}>
            <Check className="size-4" /> Record paid
          </button>
          <button type="button" onClick={() => downloadPayrollReportPdf({ year, month }).catch((err) => setError(err.response?.data?.message || 'Could not download this month'))} className={btnSecondary}>
            <Download className="size-4" /> Month PDF
          </button>
        </div>
        {picked.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-sm text-graphite-600">{picked.length} selected</span>
            <button type="button" onClick={() => startPay(picked)} className={btnPrimary}>Pay</button>
            <button type="button" onClick={() => setMarkFor(picked)} className={btnSecondary}><Check className="size-4" /> Record paid</button>
            <button type="button" onClick={() => setSelected(new Set())} className={btnSecondary}>Clear</button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-graphite-200 bg-white p-8 text-sm text-graphite-500">Loading {year}…</div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-graphite-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left">
              <thead>
                <tr className="border-b border-graphite-100 bg-graphite-50 text-[11px] font-semibold uppercase tracking-wide text-graphite-500">
                  <th className="sticky left-0 z-10 bg-graphite-50 px-4 py-3">Employee</th>
                  {SHORT.map((name, i) => (
                    <th key={name} className={cx('px-1 py-3 text-center font-semibold', month === i + 1 && 'bg-petrol-50 text-petrol-800')}>
                      <button type="button" onClick={() => goMonth(i + 1)} className={cx('rounded-md px-2 py-1', month === i + 1 ? 'bg-petrol-600 text-white' : 'hover:bg-white hover:text-petrol-700')} aria-pressed={month === i + 1}>
                        {name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.employeeId} className="border-b border-graphite-100 last:border-0">
                    <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
                      <p className="truncate text-sm font-semibold text-graphite-950">{row.name}</p>
                      <p className="truncate text-xs text-graphite-500">{[row.code, row.designation || row.department].filter(Boolean).join(' · ')}</p>
                    </td>
                    {row.months.map((cell) => {
                      const on = focus?.row.employeeId === row.employeeId && focus?.cell.month === cell.month;
                      const marked = selected.has(cellKey(row.employeeId, cell.month));
                      const word = CELL_WORD[cell.state] || '';
                      return (
                        <td key={cell.month} className="px-1 py-1.5">
                          <button
                            type="button"
                            disabled={cell.state === 'na' || cell.state === 'future'}
                            onClick={(e) => {
                              setMonth(cell.month);
                              if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelect(row, cell);
                              else setFocus({ row, cell });
                            }}
                            className={cx(
                              'flex h-11 w-full flex-col items-center justify-center rounded-lg text-[11px] font-semibold leading-tight transition',
                              CELL[cell.state] || CELL.future,
                              cell.month === month && 'outline outline-2 outline-petrol-600',
                              on && 'outline-petrol-800',
                              marked && 'outline outline-2 outline-saffron-400',
                              (cell.state === 'na' || cell.state === 'future') && 'cursor-default',
                            )}
                            title={cellTitle(cell)}
                          >
                            {word}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length === 0 && <p className="px-4 py-8 text-center text-sm text-graphite-500">No employees.</p>}
        </section>
      )}

      {focus && (
        <MonthDrawer
          year={year}
          row={focus.row}
          cell={focus.cell}
          detail={detail}
          detailError={detailError}
          busy={busy}
          onClose={() => setFocus(null)}
          onPay={() => startPay([focus])}
          onRecord={() => setMarkFor([focus])}
          onUndo={handleUndo}
          onPdf={handlePdfPerson}
          onEmail={handleEmail}
          onAdjust={() => setAdjustTarget({
            employeeId: focus.row.employeeId,
            name: focus.row.name,
            code: focus.row.code,
          })}
          onPause={(adv) => pauseLine(adv)}
        />
      )}

      {adjustTarget && (
        <AddAdjustmentModal
          employee={adjustTarget}
          year={year}
          month={focus?.cell.month || budgetMonth}
          onClose={() => setAdjustTarget(null)}
          onSaved={() => { setAdjustTarget(null); load(); }}
        />
      )}
      {payTarget && (
        <PayModal
          title={payTarget === 'batch'
            ? `Pay ${payQueue.length} months`
            : `Pay ${payTarget.employee?.name || ''} · ${SHORT[(payTarget.month || 1) - 1]}`}
          slip={payTarget === 'batch' ? null : payTarget}
          onClose={() => { setPayTarget(null); setPayQueue([]); }}
          onConfirm={handlePay}
        />
      )}
      {standingOpen && (
        <StandingDeductionsModal onClose={() => setStandingOpen(false)} onChanged={load} />
      )}
      {markFor && (
        <MarkPaidModal
          people={peopleFrom(markFor, year)}
          onClose={() => setMarkFor(null)}
          onSaved={async () => { setMarkFor(null); setSelected(new Set()); await load(); }}
        />
      )}
    </PageShell>
  );
}

function peopleFrom(markFor, year) {
  return markFor.map(({ row, cell }) => ({
    employeeId: row.employeeId,
    name: row.name,
    months: canRecordCell(cell) ? [{ year, month: cell.month, label: `${SHORT[cell.month - 1]} ${year}` }] : [],
  })).filter((p) => p.months.length);
}

function cellTitle(cell) {
  if (cell.state === 'included') return `Included in ${SHORT[(cell.settledByMonth || 1) - 1]} ${cell.settledByYear || ''}`.trim();
  if (cell.state === 'recorded') return 'Recorded as already paid';
  if (cell.state === 'partial') return `Part paid · ${fmt(cell.balanceCarried)} still due`;
  if (cell.state === 'paid') return 'Paid';
  if (cell.state === 'running') return 'This month is still open';
  if (cell.state === 'na') return 'Before joining';
  if (cell.state === 'future') return 'Not yet';
  return 'Due';
}

function Legend() {
  const items = [
    ['bg-emerald-50 text-emerald-800 ring-emerald-100', 'Paid'],
    ['bg-saffron-50 text-saffron-900 ring-saffron-100', 'Part'],
    ['bg-amber-50 text-amber-800 ring-amber-100', 'Due'],
    ['bg-graphite-100 text-graphite-700 ring-graphite-200', 'Open'],
    ['bg-petrol-50 text-petrol-800 ring-petrol-100', 'Recorded'],
    ['bg-sky-50 text-sky-800 ring-sky-100', 'In another month'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map(([cls, label]) => (
        <span key={label} className={cx('rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset', cls)}>{label}</span>
      ))}
    </div>
  );
}

function MonthDrawer({ year, row, cell, detail, detailError, busy, onClose, onPay, onRecord, onUndo, onPdf, onEmail, onAdjust, onPause }) {
  const name = SHORT[cell.month - 1];
  const carry = detail?.salaryCarry || [];
  const advances = detail?.advanceDetails || [];
  const payable = canPayCell(cell);
  const recordable = canRecordCell(cell);
  const paid = cell.state === 'paid' || cell.state === 'partial';
  return (
    <div className="fixed inset-0 z-[10050] flex justify-end">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label="Close" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-graphite-100 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-graphite-950">{row.name}</p>
            <p className="text-sm text-graphite-500">{name} {year} · {CELL_WORD[cell.state] || '—'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-graphite-400 hover:bg-graphite-100">
            <X className="size-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {detailError && <p className="text-sm text-rose-600">{detailError}</p>}
          {!detail && !detailError && <p className="text-sm text-graphite-500">Loading…</p>}
          {detail && (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Stat label="Gross" value={fmt(detail.grossSalary)} />
              <Stat label="Net" value={fmt(detail.netSalary)} />
              <Stat label="Advance" value={fmt(detail.advanceDeduction)} />
              <Stat label="Other ded." value={fmt(detail.otherDeduction)} />
            </dl>
          )}
          {cell.state === 'partial' && <p className="text-sm text-saffron-800">{fmt(cell.amountPaid)} paid · {fmt(cell.balanceCarried)} still due</p>}
          {cell.state === 'included' && <p className="text-sm text-sky-800">Included in {SHORT[(cell.settledByMonth || 1) - 1]} {cell.settledByYear}. Not paid again.</p>}
          {cell.state === 'running' && <p className="text-sm text-graphite-600">This month is still open.</p>}
          {carry.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">Carried in</p>
              <ul className="mt-1 space-y-1">
                {carry.map((l) => (
                  <li key={l.key || l.label} className="flex justify-between text-sm text-graphite-800">
                    <span>{l.title}</span><span className="tabular-nums">{fmt(l.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {advances.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">Advance / loan</p>
              <ul className="mt-1 space-y-1">
                {advances.map((a) => (
                  <li key={a.key || a.advanceId} className="flex items-center justify-between gap-2 text-sm text-graphite-700">
                    <span>{a.advanceType || 'Advance'} · {fmt(a.outstanding || a.full)} left{a.paused ? ' · paused' : ''}</span>
                    {a.advanceId ? (
                      <button type="button" onClick={() => onPause(a)} className="text-xs font-semibold text-petrol-700 hover:underline">
                        {a.paused ? 'Resume' : 'Pause'}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <footer className="flex flex-wrap gap-2 border-t border-graphite-100 px-5 py-4">
          {payable && <button type="button" onClick={onPay} disabled={!!busy} className={btnPrimary}>Pay {name}</button>}
          {recordable && <button type="button" onClick={onRecord} className={btnSecondary}>Record paid</button>}
          {(paid || cell.state === 'recorded') && cell.slipId && (
            <button type="button" onClick={onUndo} disabled={busy === 'undo'} className={btnDanger}>
              {cell.state === 'recorded' ? 'Undo record' : 'Undo payment'}
            </button>
          )}
          {cell.state !== 'na' && cell.state !== 'future' && (
            <button type="button" onClick={onPdf} disabled={!!busy} className={btnSecondary}>PDF</button>
          )}
          {paid && row.email && <button type="button" onClick={onEmail} disabled={busy === 'email'} className={btnSecondary}>Email</button>}
          {cell.state !== 'paid' && cell.state !== 'recorded' && cell.state !== 'included' && cell.state !== 'na' && (
            <button type="button" onClick={onAdjust} className={btnSecondary}><Plus className="size-4" /> Adjust</button>
          )}
        </footer>
      </aside>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-graphite-50 px-3 py-2">
      <dt className="text-xs text-graphite-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-graphite-950">{value}</dd>
    </div>
  );
}
