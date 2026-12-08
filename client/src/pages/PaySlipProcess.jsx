import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Wallet, Plus, Banknote, CheckCircle2, X, Undo2, RotateCcw, Settings2, Trash2, Ban, RefreshCcw, Mail,
  ChevronDown, Minus, CircleMinus, Clock3, Loader2, Users, Download, Check,
} from 'lucide-react';
import { PageHeader, PageShell } from '../components/inventory/AdjustmentKit';
import api from '../api/axios';
import {
  previewPaySlips, generatePaySlips, getPaySlips, payPaySlip, unpayPaySlip, deletePaySlip, addSalaryDeduction, getPaySlipDues, emailPaySlip,
  downloadPaySlipPdf, downloadPayrollReportPdf, markSalariesPaid, unmarkSalaryPaid,
  getStandingDeductions, createStandingDeduction, toggleStandingDeduction, deleteStandingDeduction,
  getSalaryDeductions, deleteSalaryDeduction,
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

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

const AVATAR_TONES = [
  'bg-petrol-50 text-petrol-700 ring-petrol-100',
  'bg-saffron-50 text-saffron-800 ring-saffron-100',
  'bg-emerald-50 text-emerald-800 ring-emerald-100',
  'bg-amber-50 text-amber-800 ring-amber-100',
];

function avatarClass(name) {
  let n = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i += 1) n = (n + s.charCodeAt(i) * (i + 1)) % 997;
  return AVATAR_TONES[n % AVATAR_TONES.length];
}

function employeeOf(row, mode) {
  if (mode === 'slips') {
    const e = row.employee || {};
    return {
      employeeId: row.employeeId,
      name: e.name,
      code: e.code,
      email: e.email,
      designation: e.designation,
      department: e.department,
    };
  }
  return {
    employeeId: row.employeeId,
    name: row.name,
    code: row.code,
    email: row.email,
    designation: row.designation,
    department: row.department,
  };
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

function isRunningMonth(year, month) {
  const today = dhakaParts();
  return Number(year) === today.year && Number(month) === today.month;
}

function latestPending(row) {
  const pending = row.monthLedger?.pending || [];
  return pending.length ? pending[pending.length - 1] : null;
}

function monthShort(label) {
  return String(label || '').split(' ')[0];
}

function MonthStatus({ employeeId, ledger, busyKey, onPayMonth, onMark, onUnmark }) {
  if (!ledger) return null;
  const paid = ledger.paid || [];
  const pending = ledger.pending || [];
  if (!paid.length && !pending.length) return null;
  const latest = pending.length ? pending[pending.length - 1] : null;
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {paid.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Paid</span>
          {paid.map((m) => (
            <span key={`${m.year}-${m.month}`} className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-inset ring-emerald-100" title={m.included && m.settledByLabel ? `Included in ${m.settledByLabel}` : m.marked ? 'Recorded as already paid' : 'Paid'}>
              {monthShort(m.label)}
              {m.included ? ' · in' : ''}
              {m.marked && m.slipId ? (
                <button type="button" onClick={() => onUnmark(m)} className="text-emerald-700 hover:text-rose-600" aria-label={`Undo paid record for ${m.label}`} title="Undo this record">
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
        </div>
      )}
      {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">Due</span>
          {pending.map((m) => {
            const key = `${employeeId}:${m.year}-${m.month}`;
            const older = pending.filter((p) => p.year * 12 + p.month < m.year * 12 + m.month);
            const isLatest = latest && latest.year === m.year && latest.month === m.month;
            return (
              <button
                key={key}
                type="button"
                title={older.length ? `Also clears ${older.map((o) => o.label).join(', ')}` : `Pay ${m.label}`}
                disabled={!!busyKey}
                onClick={() => onPayMonth(m)}
                className={cx(
                  'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold disabled:opacity-60',
                  isLatest ? 'bg-petrol-600 text-white hover:bg-petrol-700' : 'bg-white text-petrol-800 ring-1 ring-inset ring-petrol-200 hover:bg-petrol-50',
                )}
              >
                {busyKey === key ? '…' : `Pay ${monthShort(m.label)}`}
                <span className={cx('tabular-nums font-medium', isLatest ? 'text-white/80' : 'text-petrol-600')}>{fmt(m.amount)}</span>
              </button>
            );
          })}
          <button type="button" onClick={onMark} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-graphite-600 ring-1 ring-inset ring-graphite-200 hover:bg-graphite-50">
            <Check className="size-3" /> Record paid
          </button>
        </div>
      )}
    </div>
  );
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

function StatusBadge({ status, included, running }) {
  if (running && status !== 'Paid') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-graphite-100 px-2.5 py-1 text-xs font-semibold text-graphite-600 ring-1 ring-inset ring-graphite-200">
        <Clock3 className="size-3.5" /> Open
      </span>
    );
  }
  if (included) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-inset ring-sky-100">
        <CheckCircle2 className="size-3.5" /> Included
      </span>
    );
  }
  const paid = status === 'Paid';
  return (
    <span className={cx(
      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset',
      paid ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' : 'bg-amber-50 text-amber-700 ring-amber-100',
    )}>
      {paid ? <CheckCircle2 className="size-3.5" /> : <Clock3 className="size-3.5" />}
      {paid ? 'Paid' : 'Draft'}
    </span>
  );
}

function asList(v) {
  if (Array.isArray(v)) return v;
  if (!v) return [];
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cashOf(row) {
  if (row.settledByPaySlipId) return 0;
  if (row.status === 'Paid' && row.amountPaid !== null && row.amountPaid !== undefined && row.amountPaid !== '') {
    return Number(row.amountPaid) || 0;
  }
  return Number(row.netSalary) || 0;
}

function MoneyCell({ value, kind, strong }) {
  const n = Number(value || 0);
  const tone = !n
    ? 'text-graphite-400'
    : kind === 'ded' ? 'text-amber-700'
      : kind === 'add' ? 'text-emerald-700'
        : 'text-graphite-800';
  return (
    <span className={cx('tabular-nums', strong ? 'font-semibold text-graphite-950' : cx('font-medium', tone))}>
      {fmt(n)}
    </span>
  );
}

function AdjustmentLines({ items, paidLocked, removingId, onRemove, employeeName }) {
  return (
    <ul className="divide-y divide-graphite-100 overflow-hidden rounded-xl border border-graphite-200 bg-white">
      {items.map((item) => {
        const addition = item.type === 'Addition';
        const auto = item.source === 'SalaryPending' || item.source === 'PartialSalary';
        const removable = !paidLocked && item.status !== 'Applied' && !auto;
        return (
          <li key={item.id} className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5">
            <span className={cx(
              'flex size-8 shrink-0 items-center justify-center rounded-lg',
              addition ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
            )} aria-hidden="true">
              {addition ? <Plus className="size-4" /> : <Minus className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-graphite-900">{item.title}</p>
              <p className="mt-0.5 text-xs leading-5 text-graphite-500">
                <span className={cx('font-medium', addition ? 'text-emerald-700' : 'text-amber-700')}>
                  {addition ? 'Addition' : 'Deduction'}
                </span>
                {item.note ? ` · ${item.note}` : ''}
              </p>
            </div>
            <p className={cx('shrink-0 text-sm font-semibold tabular-nums', addition ? 'text-emerald-700' : 'text-amber-700')}>
              {addition ? '+' : '−'}{fmt(item.amount)}
            </p>
            {removable ? (
              <button
                type="button"
                onClick={() => onRemove(item, employeeName)}
                disabled={removingId === item.id}
                title="Remove this and recalculate net salary"
                aria-label={`Undo ${item.title}`}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-graphite-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
              >
                {removingId === item.id ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
              </button>
            ) : auto ? (
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700" title="Added automatically from unpaid salary">Auto</span>
            ) : (
              <span className="shrink-0 rounded-full bg-graphite-100 px-2 py-0.5 text-[11px] font-medium text-graphite-500" title="Undo the salary payment before changing this">Paid</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RowActions({ row, mode, running, onAdd, onPay, onEmail, onUnpay, onDownload, emailing, emailed, unpaying, downloading }) {
  const included = !!row.settledByPaySlipId;
  const canAdd = (mode === 'preview' || row.status !== 'Paid') && !included;
  const draft = mode === 'slips' && row.status === 'Draft' && !included && !running;
  const paid = mode === 'slips' && row.status === 'Paid' && !included;
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button type="button" onClick={onDownload} disabled={downloading} title="Download payslip PDF" aria-label="Download payslip PDF"
        className="flex size-8 items-center justify-center rounded-lg border border-graphite-200 bg-white text-graphite-600 shadow-xs transition hover:border-petrol-200 hover:bg-petrol-50 hover:text-petrol-700 disabled:opacity-50">
        {downloading ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
      </button>
      {canAdd && (
        <button type="button" onClick={onAdd} title="Add Deduction / Bonus" aria-label="Add deduction or bonus"
          className="flex size-8 items-center justify-center rounded-lg border border-graphite-200 bg-white text-graphite-600 shadow-xs transition hover:border-petrol-200 hover:bg-petrol-50 hover:text-petrol-700">
          <Plus className="size-4" />
        </button>
      )}
      {draft && (
        <button type="button" onClick={onPay}
          className="inline-flex h-8 items-center rounded-lg bg-petrol-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-petrol-700">
          Pay
        </button>
      )}
      {paid && (
        <button type="button" onClick={onEmail} disabled={emailing || !row.employee?.email}
          title={row.employee?.email ? `Email the payslip PDF to ${row.employee.email}` : 'No email address on file for this employee'}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-graphite-200 bg-white px-2.5 text-xs font-semibold text-graphite-700 shadow-xs transition hover:bg-graphite-50 disabled:opacity-50">
          {emailing ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />}
          {emailing ? 'Sending…' : emailed ? 'Sent' : 'Email'}
        </button>
      )}
      {paid && (
        <button type="button" onClick={onUnpay} disabled={unpaying} title="Undo Payment"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-graphite-200 bg-white px-2.5 text-xs font-semibold text-graphite-700 shadow-xs transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
          {unpaying ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
          {unpaying ? 'Undoing…' : 'Undo'}
        </button>
      )}
    </div>
  );
}

function PaidFooter({ paidCount, totalCount, total, className }) {
  if (!paidCount) return null;
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-2 bg-emerald-50/80 px-4 py-3.5 sm:px-5', className)}>
      <span className="text-sm font-semibold text-graphite-800">
        Total amount paid
        <span className="ml-1.5 font-normal text-graphite-500">({paidCount} of {totalCount} employees)</span>
      </span>
      <span className="text-lg font-semibold tabular-nums text-emerald-700">{fmt(total)}</span>
    </div>
  );
}

function SummaryStrip({ items }) {
  return (
    <section aria-label="Payroll summary" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-graphite-200 bg-white shadow-xs lg:grid-cols-4 lg:divide-x lg:divide-graphite-100">
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className={cx(
              'flex items-start gap-3 px-4 py-4 sm:px-5',
              i < 2 && 'border-b border-graphite-100 lg:border-b-0',
              i % 2 === 0 && 'border-r border-graphite-100 lg:border-r-0',
            )}
          >
            <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', item.chip)}>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-graphite-500">{item.label}</p>
              <p className="mt-0.5 text-lg font-semibold leading-tight tabular-nums tracking-tight text-graphite-950 sm:text-[22px]">{item.value}</p>
              <p className="mt-0.5 text-xs leading-4 text-graphite-400">{item.hint}</p>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function PayrollDetail({ person, removingId, onRemove, onPause, pausingId }) {
  return (
    <div className="space-y-2">
      {person.included && (
        <p className="text-xs text-sky-800">
          Included in {person.includedLabel || 'a later salary'}. This month was not paid separately. Undo that later payment to bring it back.
        </p>
      )}
      {person.carry.length > 0 && (
        <ul className="divide-y divide-emerald-100 overflow-hidden rounded-xl border border-emerald-100 bg-white">
          {person.carry.map((l) => (
            <li key={l.key || `${l.year}-${l.month}`} className="px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-graphite-900">{l.title}</p>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-emerald-700">+ {fmt(l.amount)}</p>
              </div>
              <p className="mt-0.5 text-xs leading-5 text-graphite-500">{l.note || 'Unpaid salary added to this month.'}</p>
            </li>
          ))}
        </ul>
      )}
      {person.advances.length > 0 && (
        <ul className="divide-y divide-graphite-100 overflow-hidden rounded-xl border border-graphite-200 bg-white">
          {person.advances.map((l) => (
            <li key={l.key || l.advanceId} className="px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-graphite-900">{l.title}</p>
                {l.paused && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Paused</span>}
              </div>
              <p className="mt-0.5 text-xs leading-5 text-graphite-500">{advanceDetailText(l)}</p>
              {l.advanceId && !person.paidLocked && (
                <button type="button" disabled={pausingId === l.advanceId} onClick={() => onPause(l)}
                  className="mt-1 text-xs font-semibold text-petrol-700 hover:underline disabled:opacity-50">
                  {pausingId === l.advanceId ? 'Saving…' : l.paused ? 'Resume deduction' : 'Pause deduction'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {person.items.length > 0 && (
        <AdjustmentLines
          items={person.items}
          paidLocked={person.paidLocked}
          removingId={removingId}
          onRemove={onRemove}
          employeeName={person.emp.name}
        />
      )}
    </div>
  );
}

export default function PaySlipProcess() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [mode, setMode] = useState('preview'); // 'preview' | 'slips'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [requestingBudget, setRequestingBudget] = useState(false);
  const [error, setError] = useState('');
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [payTarget, setPayTarget] = useState(null); // 'all' | 'pending' | a single slip
  const [openingPay, setOpeningPay] = useState('');
  const [markFor, setMarkFor] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [lastGeneratedIds, setLastGeneratedIds] = useState([]);
  const [undoing, setUndoing] = useState(false);
  const [unpayingId, setUnpayingId] = useState(null);
  const [emailingId, setEmailingId] = useState(null);
  const [emailedIds, setEmailedIds] = useState([]);
  const [standingModalOpen, setStandingModalOpen] = useState(false);
  const [adjustments, setAdjustments] = useState([]);
  const [removingAdjId, setRemovingAdjId] = useState(null);
  const [pausingAdvanceId, setPausingAdvanceId] = useState(null);
  const [salaryBudget, setSalaryBudget] = useState(null);
  const [cancellingBudget, setCancellingBudget] = useState(false);
  const [collapsed, setCollapsed] = useState(() => new Set());

  async function loadBudget() {
    try {
      const summary = await getMonthlyBudgetSummary(year, month);
      const salary = (summary.rows || []).find((r) => (r.name || '').toLowerCase() === 'salary');
      setSalaryBudget(salary || null);
    } catch {
      setSalaryBudget(null);
    }
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [slips, adjs, preview] = await Promise.all([
        getPaySlips({ year, month }),
        getSalaryDeductions({ year, month }).catch(() => []),
        previewPaySlips(year, month).catch(() => []),
      ]);
      setAdjustments(Array.isArray(adjs) ? adjs.filter((a) => a.source !== 'Lunch' && a.source !== 'SalaryPending') : []);
      if (slips.length) {
        const live = new Map((preview || []).map((p) => [p.employeeId, p]));
        setMode('slips');
        setRows(slips.map((s) => {
          const p = live.get(s.employeeId);
          if (!p) return s;
          if (s.status === 'Paid') return { ...s, monthLedger: p.monthLedger };
          return {
            ...s,
            grossSalary: p.grossSalary,
            advanceDeduction: p.advanceDeduction,
            otherDeduction: p.otherDeduction,
            otherAddition: p.otherAddition,
            totalDeduction: p.totalDeduction,
            netSalary: p.netSalary,
            salaryCarry: p.salaryCarry || [],
            advanceDetails: p.advanceDetails || [],
            monthLedger: p.monthLedger,
          };
        }));
      } else {
        setMode('preview');
        setRows(preview || []);
      }
    } catch {
      setError('Could not load payroll data.');
    } finally {
      setLoading(false);
    }
    loadBudget();
  }

  useEffect(() => { load(); setLastGeneratedIds([]); setCollapsed(new Set()); }, [year, month]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleGenerate() {
    setGenerating(true);
    setError('');
    try {
      const results = await generatePaySlips(year, month);
      const newIds = results.filter((r) => r.isNew).map((r) => r.id);
      setLastGeneratedIds(newIds);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not generate payslips');
    } finally {
      setGenerating(false);
    }
  }

  async function handleRequestBudget() {
    const totalNeeded = rows.reduce((sum, r) => sum + (r.settledByPaySlipId ? 0 : r.status === 'Paid' ? cashOf(r) : Number(r.netSalary || 0)), 0);
    if (totalNeeded <= 0) return;
    setRequestingBudget(true);
    setError('');
    try {
      const cats = (await api.get('/budget-categories')).data || [];
      const salaryCat = cats.find((c) => !c.parentId && (c.name || '').toLowerCase() === 'salary');
      if (!salaryCat) {
        setError('No "Salary" Office Budget category found — create one first.');
        return;
      }
      await requestMonthlyBudget({
        budgetCategoryId: salaryCat.id,
        year, month,
        requestedAmount: totalNeeded,
        note: `Auto-requested from Payroll Processing for ${month}/${year}`,
      });
      alert(`Budget request of ৳${totalNeeded.toLocaleString()} sent for approval.`);
      await loadBudget();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send budget request');
    } finally {
      setRequestingBudget(false);
    }
  }

  async function handleCancelBudget() {
    if (!salaryBudget?.monthlyBudgetId) return;
    const amount = Number(salaryBudget.requestedAmount || 0);
    const ok = window.confirm(
      `Cancel the pending salary budget request of ৳${amount.toLocaleString()} for ${MONTHS[month - 1]} ${year}? ` +
      'A pending request has not allocated any money. If this request was made over an amount that was already approved, cancelling restores that approved amount.'
    );
    if (!ok) return;
    setCancellingBudget(true);
    setError('');
    try {
      const result = await cancelMonthlyBudgetRequest(salaryBudget.monthlyBudgetId);
      await loadBudget();
      if (result?.restored) {
        alert('The pending request was cancelled and the previously approved salary budget was restored.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not cancel the budget request');
    } finally {
      setCancellingBudget(false);
    }
  }

  async function handleRemoveAdjustment(item, employeeName) {
    const kind = item.type === 'Addition' ? 'addition' : 'deduction';
    const noteBit = item.note ? ` Note: "${item.note}".` : '';
    const ok = window.confirm(
      `Remove the ${kind} "${item.title}" (${fmt(item.amount)}) for ${employeeName}?${noteBit} Net salary will be recalculated.`
    );
    if (!ok) return;
    setRemovingAdjId(item.id);
    setError('');
    try {
      await deleteSalaryDeduction(item.id);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove this item');
    } finally {
      setRemovingAdjId(null);
    }
  }

  async function handleUndoGenerate() {
    if (lastGeneratedIds.length === 0) return;
    setUndoing(true);
    setError('');
    try {
      for (const id of lastGeneratedIds) {
        try { await deletePaySlip(id); } catch { /* already paid or removed — skip */ }
      }
      setLastGeneratedIds([]);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not undo draft generation');
    } finally {
      setUndoing(false);
    }
  }

  function errText(err, fallback) {
    return err?.response?.data?.message || fallback;
  }

  async function handleDownloadReport() {
    setDownloadingReport(true);
    setError('');
    try {
      await downloadPayrollReportPdf({ year, month });
    } catch (err) {
      let message = errText(err, 'Could not download the payroll PDF');
      if (err?.response?.data instanceof Blob) {
        try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* keep fallback */ }
      }
      setError(message);
    } finally {
      setDownloadingReport(false);
    }
  }

  async function handleDownloadSlip(row, emp) {
    const key = row.id || emp.employeeId;
    setDownloadingId(key);
    setError('');
    try {
      let slip = row.id ? row : null;
      if (!slip) {
        const results = await generatePaySlips(year, month, [emp.employeeId]);
        slip = (results || []).find((r) => r && r.id && !r.skipped);
      }
      if (!slip?.id) {
        setError('No payslip to download for this month yet.');
        return;
      }
      await downloadPaySlipPdf({ ...slip, employee: slip.employee || emp, month: slip.month || month, year: slip.year || year });
    } catch (err) {
      let message = errText(err, 'Could not download this payslip');
      if (err?.response?.data instanceof Blob) {
        try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* keep fallback */ }
      }
      setError(message);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleUnmark(entry) {
    if (!entry?.slipId) return;
    if (!window.confirm(`Clear the paid record for ${entry.label}? It becomes unpaid again. No cash or budget changes.`)) return;
    setError('');
    try {
      await unmarkSalaryPaid(entry.slipId);
      await load();
    } catch (err) {
      setError(errText(err, 'Could not clear that record'));
    }
  }

  async function openPendingPay(emp, pendingMonth) {
    const key = `${emp.employeeId}:${pendingMonth.year}-${pendingMonth.month}`;
    setOpeningPay(key);
    setError('');
    try {
      const results = await generatePaySlips(pendingMonth.year, pendingMonth.month, [emp.employeeId]);
      const slip = (results || []).find((r) => r && r.id && !r.skipped);
      if (!slip) {
        setError((results || []).find((r) => r.skipped)?.reason || `Could not open ${pendingMonth.label}`);
        return;
      }
      setPayTarget({ ...slip, employee: { name: emp.name, email: emp.email, code: emp.code } });
    } catch (err) {
      setError(err.response?.data?.message || `Could not open ${pendingMonth.label}`);
    } finally {
      setOpeningPay('');
    }
  }

  async function handlePay({ drAccount, crAccount, budgetCategory, paidDate, dueLines, payAmount }) {
    const payOne = async (slip, extras) => {
      await payPaySlip(slip.id, { drAccount, crAccount, budgetCategory, paidDate, ...extras });
    };
    if (payTarget === 'pending') {
      for (const row of rows) {
        const latest = latestPending(row);
        if (!latest) continue;
        const results = await generatePaySlips(latest.year, latest.month, [row.employeeId]);
        const slip = (results || []).find((r) => r && r.id && !r.skipped);
        if (!slip) continue;
        await payOne(slip, {});
      }
    } else {
      const targets = payTarget === 'all'
        ? rows.filter((r) => r.status === 'Draft' && !r.settledByPaySlipId)
        : [payTarget];
      for (const slip of targets) {
        // dueLines and a partial amount only for a single slip; Pay All uses each slip's full net
        await payOne(slip, payTarget === 'all' ? {} : { dueLines, ...(payAmount != null ? { payAmount } : {}) });
      }
    }
    setPayTarget(null);
    setLastGeneratedIds([]);
    await load();
  }

  async function handleEmail(slip) {
    setEmailingId(slip.id);
    setError('');
    try {
      await emailPaySlip(slip.id);
      setEmailedIds((prev) => [...prev, slip.id]);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not email this payslip');
    } finally {
      setEmailingId(null);
    }
  }

  async function handlePauseAdvance(line) {
    setPausingAdvanceId(line.advanceId);
    setError('');
    try {
      if (line.paused) await resumeEmployeeAdvance(line.advanceId);
      else {
        const note = window.prompt('Pause this advance or loan? It will not be deducted until you resume it. Optional note:', line.pauseNote || '');
        if (note === null) return;
        await pauseEmployeeAdvance(line.advanceId, note);
      }
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update this advance');
    } finally {
      setPausingAdvanceId(null);
    }
  }

  async function handleUnpay(slip) {
    if (!window.confirm(`Undo payment for ${slip.employee?.name}? This restores the budget and advance balances.`)) return;
    setUnpayingId(slip.id);
    setError('');
    try {
      await unpayPaySlip(slip.id);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not undo this payment');
    } finally {
      setUnpayingId(null);
    }
  }

  function toggleCollapsed(employeeId) {
    const key = String(employeeId);
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i);
  const runningMonth = isRunningMonth(year, month);
  const pendingPayRows = rows.map((r) => ({ row: r, month: latestPending(r) })).filter((x) => x.month);
  const pendingPayLabel = (() => {
    const labels = [...new Set(pendingPayRows.map((x) => x.month.label))];
    return labels.length === 1 ? labels[0] : 'latest pending';
  })();
  const draftCount = mode === 'slips' ? rows.filter((r) => r.status === 'Draft' && !r.settledByPaySlipId).length : 0;
  const totalPaid = mode === 'slips'
    ? rows.filter((r) => r.status === 'Paid' && !r.settledByPaySlipId).reduce((sum, r) => sum + cashOf(r), 0)
    : 0;
  const paidCount = mode === 'slips' ? rows.filter((r) => r.status === 'Paid' && !r.settledByPaySlipId).length : 0;
  const showSlips = mode === 'slips';
  const colSpan = showSlips ? 8 : 7;
  const hasPrimary = runningMonth
    ? pendingPayRows.length > 0
    : (mode === 'preview' || draftCount > 0);
  const budgetPending = Boolean(salaryBudget?.monthlyBudgetId && salaryBudget.status === 'Pending');
  const budgetApproved = Boolean(salaryBudget?.monthlyBudgetId && salaryBudget.status === 'Approved' && Number(salaryBudget.allocatedAmount) > 0);

  const adjustmentsByEmployee = useMemo(() => {
    const map = new Map();
    for (const item of adjustments) {
      const key = String(item.employeeId);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return map;
  }, [adjustments]);

  const totals = useMemo(() => {
    const sum = (pick) => rows.reduce((acc, row) => acc + Number(pick(row) || 0), 0);
    const advance = sum((r) => r.advanceDeduation || r.advanceDeduction);
    const other = sum((r) => r.otherDeduction);
    const addition = sum((r) => r.otherAddition);
    return {
      gross: sum((r) => r.grossSalary),
      advance,
      other,
      addition,
      deductions: advance + other,
      net: sum((r) => r.netSalary),
    };
  }, [rows]);

  const peopleLabel = `${rows.length} employee${rows.length === 1 ? '' : 's'}`;
  const summary = [
    {
      label: 'Total gross',
      icon: Wallet,
      chip: 'bg-petrol-50 text-petrol-700 ring-petrol-100',
      value: loading ? '…' : fmt(totals.gross),
      hint: loading ? 'This month' : peopleLabel,
    },
    {
      label: 'Total deductions',
      icon: CircleMinus,
      chip: 'bg-amber-50 text-amber-700 ring-amber-100',
      value: loading ? '…' : fmt(totals.deductions),
      hint: loading ? 'Advance and other' : `Advance ${fmt(totals.advance)} · other ${fmt(totals.other)}`,
    },
    {
      label: 'Total net',
      icon: Banknote,
      chip: 'bg-saffron-50 text-saffron-800 ring-saffron-100',
      value: loading ? '…' : fmt(totals.net),
      hint: loading ? 'After adjustments' : (Number(totals.addition) ? `Includes ${fmt(totals.addition)} added` : 'Nothing added this month'),
    },
    {
      label: 'Paid',
      icon: CheckCircle2,
      chip: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
      value: loading ? '…' : (showSlips ? fmt(totalPaid) : '—'),
      hint: loading ? 'This month' : (showSlips ? `${paidCount} paid · ${draftCount} draft` : 'Generate drafts to pay'),
    },
  ];

  function renderPerson(row) {
    const emp = employeeOf(row, mode);
    const items = adjustmentsByEmployee.get(String(emp.employeeId)) || [];
    const carry = Array.isArray(row.salaryCarry) ? row.salaryCarry : asList(row.salaryCarryBreakdown);
    const snap = Array.isArray(row.advanceDetails) && row.advanceDetails.length
      ? row.advanceDetails
      : asList(row.advanceSnapshot);
    const advances = snap.length ? snap : asList(row.advanceBreakdown).map((b) => ({
      key: `adv:${b.advanceId}`,
      advanceId: b.advanceId,
      advanceType: b.type,
      title: `${b.type || 'Advance'} · ${fmt(b.deduct)} this salary`,
      requestDate: b.requestDate,
      originalAmount: b.originalAmount,
      full: b.outstanding,
      reason: b.reason || '',
      missed: b.missed || 0,
      paused: !!b.paused,
      includeDefault: true,
    }));
    const detailCount = items.length + carry.length + advances.length;
    const open = detailCount > 0 && !collapsed.has(String(emp.employeeId));
    const paidLocked = showSlips && row.status === 'Paid';
    const meta = [emp.code, emp.designation || emp.department].filter(Boolean).join(' · ');
    const countBits = [];
    if (advances.length) countBits.push(`${advances.length} advance/loan`);
    if (items.length) countBits.push(`${items.length} adjustment${items.length === 1 ? '' : 's'}`);
    const countLabel = countBits.join(' · ');
    const rowRunning = !!(row.monthLedger?.running) || (runningMonth && row.status !== 'Paid' && !row.settledByPaySlipId);
    const actions = (
      <RowActions
        row={row}
        mode={mode}
        running={rowRunning}
        onAdd={() => setAdjustTarget(emp)}
        onPay={() => setPayTarget(row)}
        onEmail={() => handleEmail(row)}
        onUnpay={() => handleUnpay(row)}
        onDownload={() => handleDownloadSlip(row, emp)}
        downloading={downloadingId === (row.id || emp.employeeId)}
        emailing={emailingId === row.id}
        emailed={emailedIds.includes(row.id)}
        unpaying={unpayingId === row.id}
      />
    );
    const months = (
      <MonthStatus
        employeeId={emp.employeeId}
        ledger={row.monthLedger}
        busyKey={openingPay}
        onPayMonth={(pendingMonth) => openPendingPay(emp, pendingMonth)}
        onMark={() => setMarkFor({ employee: emp, months: row.monthLedger?.pending || [] })}
        onUnmark={(m) => handleUnmark(m)}
      />
    );
    return {
      emp, items, carry, advances, detailCount, open, paidLocked, meta, countLabel, actions, months, rowRunning,
      included: !!row.settledByPaySlipId,
      includedLabel: row.settledByMonth ? `${MONTHS[row.settledByMonth - 1]} ${row.settledByYear}` : '',
    };
  }

  return (
    <PageShell>
      <PageHeader
        title="Payroll Processing"
        subtitle={runningMonth
          ? `${MONTHS[month - 1]} is still open. Pay a due month, or record months already paid.`
          : 'Pay this month, or record months that were already paid.'}
      >
        <button type="button" onClick={handleDownloadReport} disabled={downloadingReport} className={btnSecondary}>
          {downloadingReport ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} PDF
        </button>
        <button type="button" onClick={() => setStandingModalOpen(true)} className={btnSecondary}>
          <Settings2 className="size-4" /> Standing
        </button>
        <div className="flex items-center gap-2">
          <select className={cx(selectCls, 'min-w-[8.75rem]')} value={month} aria-label="Month" onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select className={cx(selectCls, 'w-[5.75rem]')} value={year} aria-label="Year" onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </PageHeader>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <SummaryStrip items={summary} />

      <section aria-label="Payroll actions" className="flex flex-col gap-3 rounded-2xl border border-graphite-200 bg-white p-3 shadow-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
        <div className={cx('flex flex-wrap items-center gap-2', hasPrimary && 'order-2 sm:order-1')}>
          {rows.length > 0 && (
            <button type="button" onClick={handleRequestBudget} disabled={requestingBudget} className={btnSecondary}>
              <Banknote className="size-4" /> {requestingBudget ? 'Requesting…' : 'Budget'}
            </button>
          )}
          {pendingPayRows.length > 0 && (
            <button type="button" onClick={() => setMarkFor({ everyone: true })} className={btnSecondary}>
              <Check className="size-4" /> Record paid
            </button>
          )}
          {budgetPending && (
            <button type="button" onClick={handleCancelBudget} disabled={cancellingBudget} className={btnDanger}>
              <Undo2 className="size-4" /> {cancellingBudget ? 'Cancelling…' : 'Undo Budget Request'}
            </button>
          )}
          {showSlips && lastGeneratedIds.length > 0 && (
            <button type="button" onClick={handleUndoGenerate} disabled={undoing} className={btnDanger}>
              <Undo2 className="size-4" /> {undoing ? 'Undoing…' : `Undo (${lastGeneratedIds.length} drafts)`}
            </button>
          )}
        </div>
        {hasPrimary && (
          <div className="order-1 sm:order-2">
            {runningMonth ? (
              <button type="button" onClick={() => setPayTarget('pending')} className={cx(btnPrimary, 'w-full sm:w-auto')}>
                <Banknote className="size-4" /> Pay {pendingPayLabel} ({pendingPayRows.length})
              </button>
            ) : mode === 'preview' ? (
              <button type="button" onClick={handleGenerate} disabled={generating} className={cx(btnPrimary, 'w-full sm:w-auto')}>
                {generating ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
                {generating ? 'Generating…' : 'Generate Draft Payslips'}
              </button>
            ) : (
              <button type="button" onClick={() => setPayTarget('all')} className={cx(btnPrimary, 'w-full sm:w-auto')}>
                <Banknote className="size-4" /> Pay All Draft ({draftCount})
              </button>
            )}
          </div>
        )}
        {budgetApproved && (
          <p className="order-3 w-full border-t border-graphite-100 pt-3 text-xs leading-5 text-graphite-500">
            Salary budget approved ({fmt(salaryBudget.allocatedAmount)}). An approved amount is changed on Office Budget. Only a pending request can be undone here.
          </p>
        )}
      </section>

      {loading ? (
        <section className="rounded-2xl border border-graphite-200 bg-white p-4 shadow-xs">
          <div className="space-y-3">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="size-9 animate-pulse rounded-full bg-graphite-100" />
                <div className="h-4 flex-1 animate-pulse rounded-md bg-graphite-100" />
                <div className="hidden h-4 w-24 animate-pulse rounded-md bg-graphite-100 sm:block" />
              </div>
            ))}
          </div>
        </section>
      ) : rows.length === 0 ? (
        <section className="rounded-2xl border border-graphite-200 bg-white px-6 py-16 text-center shadow-xs">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-petrol-50 text-petrol-700 ring-1 ring-inset ring-petrol-100">
            <Users className="size-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-graphite-900">No active employees found.</p>
          <p className="mt-1 text-sm text-graphite-500">Active employees appear here for {MONTHS[month - 1]} {year}.</p>
        </section>
      ) : (
        <>
          <section className="hidden overflow-hidden rounded-2xl border border-graphite-200 bg-white shadow-xs lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead>
                  <tr className="text-left uppercase">
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Gross</th>
                    <th className="px-3 py-3 text-right">Advance ded.</th>
                    <th className="px-3 py-3 text-right">Other ded.</th>
                    <th className="px-3 py-3 text-right">Addition</th>
                    <th className="px-3 py-3 text-right">Net salary</th>
                    {showSlips && <th className="px-3 py-3 text-center">Status</th>}
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const person = renderPerson(row);
                    return (
                      <Fragment key={row.employeeId || row.id}>
                        <tr className="border-b border-graphite-100 last:border-0">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              {person.detailCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => toggleCollapsed(person.emp.employeeId)}
                                  aria-expanded={person.open}
                                  aria-label={`${person.open ? 'Hide' : 'Show'} adjustments for ${person.emp.name}`}
                                  className="flex size-7 shrink-0 items-center justify-center rounded-lg text-graphite-500 transition hover:bg-graphite-100 hover:text-graphite-800"
                                >
                                  <ChevronDown className={cx('size-4 transition-transform', person.open ? '' : '-rotate-90')} />
                                </button>
                              ) : (
                                <span className="size-7 shrink-0" aria-hidden="true" />
                              )}
                              <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-inset', avatarClass(person.emp.name))}>
                                {initials(person.emp.name)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-graphite-900">{person.emp.name}</p>
                                <p className="truncate text-xs text-graphite-500">
                                  {person.meta}
                                  {person.countLabel ? `${person.meta ? ' · ' : ''}${person.countLabel}` : ''}
                                </p>
                                {person.months}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right"><MoneyCell value={row.grossSalary} /></td>
                          <td className="px-3 py-3.5 text-right"><MoneyCell value={row.advanceDeduation || row.advanceDeduction} kind="ded" /></td>
                          <td className="px-3 py-3.5 text-right"><MoneyCell value={row.otherDeduction} kind="ded" /></td>
                          <td className="px-3 py-3.5 text-right"><MoneyCell value={row.otherAddition} kind="add" /></td>
                          <td className="px-3 py-3.5 text-right"><MoneyCell value={row.netSalary} strong /></td>
                          {showSlips && (
                            <td className="px-3 py-3.5 text-center">
                              <StatusBadge status={row.status} included={person.included} running={person.rowRunning} />
                              {Number(row.balanceCarried) > 0 && <p className="mt-1 text-[10px] text-amber-700">{fmt(row.balanceCarried)} carried</p>}
                            </td>
                          )}
                          <td className="px-5 py-3.5">{person.actions}</td>
                        </tr>
                        {person.open && (
                          <tr className="border-b border-graphite-100 bg-graphite-50 hover:bg-graphite-50">
                            <td colSpan={colSpan} className="px-5 py-3">
                              <div className="ml-9 border-l-2 border-petrol-200 pl-4">
                                <PayrollDetail
                                  person={person}
                                  removingId={removingAdjId}
                                  onRemove={handleRemoveAdjustment}
                                  onPause={handlePauseAdvance}
                                  pausingId={pausingAdvanceId}
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaidFooter paidCount={paidCount} totalCount={rows.length} total={totalPaid} className="border-t border-emerald-100" />
          </section>

          <div className="space-y-3 lg:hidden">
            {rows.map((row) => {
              const person = renderPerson(row);
              return (
                <article key={row.employeeId || row.id} className="overflow-hidden rounded-2xl border border-graphite-200 bg-white shadow-xs">
                  <div className="flex items-start gap-3 px-4 pt-4">
                    {person.detailCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => toggleCollapsed(person.emp.employeeId)}
                        aria-expanded={person.open}
                        aria-label={`${person.open ? 'Hide' : 'Show'} adjustments for ${person.emp.name}`}
                        className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-graphite-500 hover:bg-graphite-100"
                      >
                        <ChevronDown className={cx('size-4 transition-transform', person.open ? '' : '-rotate-90')} />
                      </button>
                    ) : null}
                    <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-inset', avatarClass(person.emp.name))}>
                      {initials(person.emp.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-semibold text-graphite-900">{person.emp.name}</p>
                        {showSlips ? <StatusBadge status={row.status} included={person.included} running={person.rowRunning} /> : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-graphite-500">
                        {person.meta}
                        {person.countLabel ? `${person.meta ? ' · ' : ''}${person.countLabel}` : ''}
                      </p>
                      {person.months}
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 px-4">
                    {[
                      ['Gross', row.grossSalary],
                      ['Advance ded.', row.advanceDeduation || row.advanceDeduction],
                      ['Other ded.', row.otherDeduction],
                      ['Addition', row.otherAddition],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-graphite-500">{label}</dt>
                        <dd className="mt-0.5 text-sm font-semibold tabular-nums text-graphite-900">{fmt(value)}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mx-4 mt-3 flex items-center justify-between border-t border-graphite-100 py-3">
                    <span className="text-sm font-medium text-graphite-600">Net salary</span>
                    <span className="text-lg font-semibold tabular-nums text-graphite-950">{fmt(row.netSalary)}</span>
                  </div>

                  {person.open && (
                    <div className="px-4 pb-3">
                      <PayrollDetail
                        person={person}
                        removingId={removingAdjId}
                        onRemove={handleRemoveAdjustment}
                        onPause={handlePauseAdvance}
                        pausingId={pausingAdvanceId}
                      />
                    </div>
                  )}

                  <div className="border-t border-graphite-100 px-4 py-3">
                    {person.actions}
                  </div>
                </article>
              );
            })}
            <PaidFooter paidCount={paidCount} totalCount={rows.length} total={totalPaid} className="rounded-2xl border border-emerald-100" />
          </div>
        </>
      )}

      {adjustTarget && (
        <AddAdjustmentModal
          employee={adjustTarget}
          year={year}
          month={month}
          onClose={() => setAdjustTarget(null)}
          onSaved={() => { setAdjustTarget(null); load(); }}
        />
      )}
      {payTarget && (
        <PayModal
          title={payTarget === 'all'
            ? `Pay ${draftCount} Draft Payslips`
            : payTarget === 'pending'
              ? `Pay ${pendingPayLabel} for ${pendingPayRows.length} employee${pendingPayRows.length === 1 ? '' : 's'}`
              : `Pay ${payTarget.employee?.name}`}
          slip={payTarget === 'all' || payTarget === 'pending' ? null : payTarget}
          onClose={() => setPayTarget(null)}
          onConfirm={handlePay}
        />
      )}
      {standingModalOpen && (
        <StandingDeductionsModal
          onClose={() => setStandingModalOpen(false)}
          onChanged={load}
        />
      )}
      {markFor && (
        <MarkPaidModal
          people={markFor.everyone
            ? rows.map((r) => ({
              employeeId: r.employeeId,
              name: r.employee?.name || r.name,
              months: r.monthLedger?.pending || [],
            })).filter((p) => p.months.length)
            : [{
              employeeId: markFor.employee.employeeId,
              name: markFor.employee.name,
              months: markFor.months || [],
            }]}
          onClose={() => setMarkFor(null)}
          onSaved={async (result) => {
            setMarkFor(null);
            if (result?.skipped?.length && !result.marked) {
              setError(result.skipped[0].reason || 'Those months are already paid.');
            }
            await load();
          }}
        />
      )}
    </PageShell>
  );
}
