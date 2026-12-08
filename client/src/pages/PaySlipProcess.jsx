import { useEffect, useState } from 'react';
import { Wallet, Plus, Banknote, CheckCircle2, X, Undo2, RotateCcw, Settings2, Trash2, Ban, RefreshCcw, Mail } from 'lucide-react';
import Topbar from '../components/Topbar';
import api from '../api/axios';
import {
  previewPaySlips, generatePaySlips, getPaySlips, payPaySlip, unpayPaySlip, deletePaySlip, addSalaryDeduction, getPaySlipDues, emailPaySlip,
  getStandingDeductions, createStandingDeduction, toggleStandingDeduction, deleteStandingDeduction,
  getSalaryDeductions, deleteSalaryDeduction,
} from '../api/paySlip';
import { getEmployees } from '../api/employee';
import { requestMonthlyBudget, getMonthlyBudgetSummary, cancelMonthlyBudgetRequest } from '../api/monthlyBudget';

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleString(undefined, { month: 'long' })
);

function fmt(n) {
  return `৳${Number(n || 0).toLocaleString()}`;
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{employee.name} — {MONTHS[month - 1]} {year}</h3>
          <button onClick={onClose}><X size={16} className="text-slate-400" /></button>
        </div>

        <div className="mb-4 inline-flex w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {['Deduction', 'Addition'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                type === t
                  ? t === 'Deduction' ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              {t === 'Deduction' ? 'Deduction' : 'Bonus / Addition'}
            </button>
          ))}
        </div>

        {error && <div className="mb-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={type === 'Deduction' ? 'e.g. Meal Bill' : 'e.g. Eid Bonus'}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Amount</label>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Note (optional)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
          </div>
          <button type="submit" disabled={saving}
            className={`w-full rounded-lg py-2.5 text-sm font-semibold text-white disabled:opacity-60 ${
              type === 'Deduction' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}>
            {saving ? 'Saving…' : type === 'Deduction' ? 'Add Deduction' : 'Add Bonus'}
          </button>
        </form>
      </div>
    </div>
  );
}

const DUE_KIND = { advance: 'Advance / loan', bill: 'Bill', lunch: 'Lunch' };

// Pending dues of one employee, ticked = taken from this salary. Admin can untick a
// line or lower its amount; whatever is not taken stays pending for the next salary.
function DuesChecklist({ slipId, onChange }) {
  const [data, setData] = useState(null);
  const [lines, setLines] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    getPaySlipDues(slipId).then((d) => {
      if (!alive) return;
      setData(d);
      setLines(d.lines.map((l) => ({ ...l, checked: !!l.includeDefault, value: String(l.amount) })));
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [slipId]);

  useEffect(() => {
    if (!data) return;
    onChange(lines.filter((l) => l.checked).map((l) => ({ key: l.key, amount: Math.min(Number(l.value) || 0, l.full) })));
  }, [lines, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <p className="text-[11px] text-slate-400">Could not load dues — the usual deductions will be applied.</p>;
  if (!data) return <p className="text-[11px] text-slate-400">Loading dues…</p>;

  const update = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const base = Number(data.grossSalary) + Number(data.additionTotal) - Number(data.standingDeduction);
  const wanted = lines.filter((l) => l.checked).reduce((s, l) => s + Math.min(Number(l.value) || 0, l.full), 0);
  const taken = Math.min(wanted, Math.max(0, base));
  const carried = wanted - taken;

  return (
    <div className="rounded-xl border border-stone-200 bg-[#f6f7f9] p-3">
      <p className="text-xs font-semibold text-slate-700">Dues to clear with this salary</p>
      {lines.length === 0 ? (
        <p className="mt-1 text-[11px] text-slate-500">No pending dues.</p>
      ) : (
        <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5">
              <input type="checkbox" checked={l.checked} onChange={(e) => update(l.key, { checked: e.target.checked })} className="size-4 accent-[#0d5965]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-800" title={l.title}>{l.title}</p>
                <p className="text-[10px] text-slate-400">
                  {DUE_KIND[l.kind] || 'Due'}
                  {l.kind === 'advance' ? ` · ৳${Number(l.full).toLocaleString()} left` : ''}
                  {!l.includeDefault ? ' · later month' : ''}
                </p>
              </div>
              <input type="number" min="0" max={l.full} step="0.01" value={l.value} disabled={!l.checked}
                onChange={(e) => update(l.key, { value: e.target.value })}
                className="h-8 w-24 rounded-md border border-stone-200 px-2 text-right text-xs outline-none focus:border-[#0d5965]/50 disabled:bg-stone-50 disabled:text-slate-300" />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 space-y-0.5 border-t border-stone-200 pt-2 text-xs">
        <div className="flex justify-between text-slate-500"><span>Salary before dues</span><span>{fmt(base)}</span></div>
        <div className="flex justify-between text-slate-500"><span>Dues taken</span><span>− {fmt(taken)}</span></div>
        <div className="flex justify-between font-semibold text-slate-900"><span>Net to pay</span><span>{fmt(Math.max(0, base) - taken)}</span></div>
        {carried > 0 && <p className="pt-1 text-[11px] text-amber-700">{fmt(carried)} does not fit in this salary and stays pending for the next one.</p>}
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
      await onConfirm({ drAccount, crAccount, budgetCategory: budgetCategory || undefined, paidDate: paidDate || undefined, dueLines });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete payment');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl ${slip ? 'max-w-lg' : 'max-w-sm'}`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <button onClick={onClose}><X size={16} className="text-slate-400" /></button>
        </div>
        {error && <div className="mb-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Debit Account (Salary Expense)</label>
            <select value={drAccount} onChange={(e) => setDrAccount(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400">
              <option value="">Select account</option>
              {accounts.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Credit Account (Cash / Bank)</label>
            <select value={crAccount} onChange={(e) => setCrAccount(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400">
              <option value="">Select account</option>
              {accounts.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Deduct From Budget Category</label>
            <select value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400">
              <option value="">No budget tracking</option>
              {budgetCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">Auto-selected to "Salary" if a category by that name exists.</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Payment Date</label>
            <input type="date" value={paidDate} max={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })}
              onChange={(e) => setPaidDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
            <p className="mt-1 text-[11px] text-slate-400">The day the money actually went out. It can be in a later month than the salary month; employees see both.</p>
          </div>
          {slip ? (
            <DuesChecklist slipId={slip.id} onChange={setDueLines} />
          ) : (
            <p className="rounded-lg bg-[#f6f7f9] px-3 py-2 text-[11px] text-slate-500">
              Each employee&apos;s pending dues up to this month (advance / loan installment, bills, lunch) are taken from their salary. To change one, pay that employee on their own.
            </p>
          )}
          <button onClick={confirm} disabled={busy}
            className="w-full rounded-lg bg-[#0d5965] py-2.5 text-sm font-semibold text-white hover:bg-[#0b3b43] disabled:opacity-60">
            {busy ? 'Processing…' : 'Confirm Payment'}
          </button>
        </div>
      </div>
    </div>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl max-h-[85vh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Standing Deductions / Additions</h3>
            <p className="text-xs text-slate-500 mt-0.5">Recurring items applied automatically every payroll month until deactivated.</p>
          </div>
          <button onClick={onClose}><X size={16} className="text-slate-400" /></button>
        </div>

        {error && <div className="mb-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

        <form onSubmit={submit} className="space-y-3 mb-5 pb-5 border-b border-slate-100">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Food Allowance"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Amount (per month)</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none focus:border-slate-400">
                <option value="Deduction">Deduction</option>
                <option value="Addition">Addition</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Applies To</label>
              <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none focus:border-slate-400">
                <option value="All">All Employees</option>
                <option value="Employee">One Employee</option>
              </select>
            </div>
          </div>
          {appliesTo === 'Employee' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500">Employee</label>
              <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none focus:border-slate-400">
                <option value="">Select employee</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.code})</option>)}
              </select>
            </div>
          )}
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0d5965] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b3b43] disabled:opacity-60">
            <Plus size={14} /> {saving ? 'Saving…' : 'Add Standing Item'}
          </button>
        </form>

        {loading ? (
          <p className="text-center text-sm text-slate-400 py-6">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-center text-sm text-slate-400 py-6">No standing deductions set up yet.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className={`flex items-center justify-between rounded-lg border px-3 py-2.5 ${r.active ? 'border-slate-200' : 'border-slate-100 bg-slate-50 opacity-60'}`}>
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {r.title} <span className={r.type === 'Addition' ? 'text-emerald-600' : 'text-amber-600'}>({fmt(r.amount)})</span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {r.appliesTo === 'All' ? 'All employees' : r.employee ? `${r.employee.name} (${r.employee.code})` : 'One employee'}
                    {!r.active && ' · Inactive'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => handleToggle(r.id)} title={r.active ? 'Deactivate' : 'Reactivate'}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100">
                    {r.active ? <Ban size={13} /> : <RefreshCcw size={13} />}
                  </button>
                  <button onClick={() => handleDelete(r.id)} title="Delete"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-red-500 hover:bg-red-50">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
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
  const [payTarget, setPayTarget] = useState(null); // 'all' or a single slip
  const [lastGeneratedIds, setLastGeneratedIds] = useState([]);
  const [undoing, setUndoing] = useState(false);
  const [unpayingId, setUnpayingId] = useState(null);
  const [emailingId, setEmailingId] = useState(null);
  const [emailedIds, setEmailedIds] = useState([]);
  const [standingModalOpen, setStandingModalOpen] = useState(false);
  const [adjustments, setAdjustments] = useState([]);
  const [removingAdjId, setRemovingAdjId] = useState(null);
  const [salaryBudget, setSalaryBudget] = useState(null);
  const [cancellingBudget, setCancellingBudget] = useState(false);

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
      const [slips, adjs] = await Promise.all([
        getPaySlips({ year, month }),
        getSalaryDeductions({ year, month }).catch(() => []),
      ]);
      setAdjustments(Array.isArray(adjs) ? adjs.filter((a) => a.source !== 'Lunch') : []);
      if (slips.length) {
        setMode('slips');
        setRows(slips);
      } else {
        const preview = await previewPaySlips(year, month);
        setMode('preview');
        setRows(preview);
      }
    } catch {
      setError('Could not load payroll data.');
    } finally {
      setLoading(false);
    }
    loadBudget();
  }

  useEffect(() => { load(); setLastGeneratedIds([]); }, [year, month]);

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
    const totalNeeded = rows.reduce((sum, r) => sum + Number(r.netSalary || 0), 0);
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

  async function handlePay({ drAccount, crAccount, budgetCategory, paidDate, dueLines }) {
    const targets = payTarget === 'all'
      ? rows.filter((r) => r.status === 'Draft')
      : [payTarget];
    for (const slip of targets) {
      // dueLines only for a single slip (ticked dues); Pay All uses each slip's defaults
      await payPaySlip(slip.id, { drAccount, crAccount, budgetCategory, paidDate, ...(payTarget === 'all' ? {} : { dueLines }) });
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

  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i);
  const selectCls = 'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400';
  const draftCount = mode === 'slips' ? rows.filter((r) => r.status === 'Draft').length : 0;
  const totalPaid = mode === 'slips'
    ? rows.filter((r) => r.status === 'Paid').reduce((sum, r) => sum + Number(r.netSalary || 0), 0)
    : 0;
  const paidCount = mode === 'slips' ? rows.filter((r) => r.status === 'Paid').length : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <Topbar />
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Payroll Processing</h1>
            <p className="text-sm text-slate-500">Generate and pay monthly salaries, with advances, deductions and bonuses applied.</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setStandingModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              <Settings2 size={14} /> Standing Deductions
            </button>
            <select className={selectCls} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <select className={selectCls} value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {error && <div className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {mode === 'preview' && (
            <button onClick={handleGenerate} disabled={generating}
              className="inline-flex items-center gap-2 rounded-lg bg-petrol-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-petrol-700 disabled:opacity-60">
              <Wallet size={15} /> {generating ? 'Generating…' : 'Generate Draft Payslips'}
            </button>
          )}
          {rows.length > 0 && (
            <button onClick={handleRequestBudget} disabled={requestingBudget}
              className="inline-flex items-center gap-2 rounded-lg border border-lime-200 bg-lime-50 px-4 py-2.5 text-sm font-semibold text-[#0d5965] hover:bg-lime-100 disabled:opacity-60">
              <Banknote size={15} /> {requestingBudget ? 'Requesting…' : 'Request Budget for This Month'}
            </button>
          )}
          {salaryBudget?.monthlyBudgetId && salaryBudget.status === 'Pending' && (
            <button onClick={handleCancelBudget} disabled={cancellingBudget}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-60">
              <Undo2 size={15} /> {cancellingBudget ? 'Cancelling…' : 'Undo Budget Request'}
            </button>
          )}
          {salaryBudget?.monthlyBudgetId && salaryBudget.status === 'Approved' && Number(salaryBudget.allocatedAmount) > 0 && (
            <span className="text-xs text-slate-500">
              Salary budget approved ({fmt(salaryBudget.allocatedAmount)}). An approved amount is changed on Office Budget. Only a pending request can be undone here.
            </span>
          )}
          {mode === 'slips' && lastGeneratedIds.length > 0 && (
            <button onClick={handleUndoGenerate} disabled={undoing}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-60">
              <Undo2 size={15} /> {undoing ? 'Undoing…' : `Undo (${lastGeneratedIds.length} drafts)`}
            </button>
          )}
          {mode === 'slips' && draftCount > 0 && (
            <button onClick={() => setPayTarget('all')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              <Banknote size={15} /> Pay All Draft ({draftCount})
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-400">
                <th className="px-4 py-3">Employee</th>
                <th className="px-3 py-3 text-right">Gross</th>
                <th className="px-3 py-3 text-right">Advance Ded.</th>
                <th className="px-3 py-3 text-right">Other Ded.</th>
                <th className="px-3 py-3 text-right">Addition</th>
                <th className="px-3 py-3 text-right">Net Salary</th>
                {mode === 'slips' && <th className="px-3 py-3 text-center">Status</th>}
                <th className="px-3 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">Loading…</td></tr>
              )}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No active employees found.</td></tr>
              )}
              {rows.map((r) => {
                const emp = mode === 'slips'
                  ? { employeeId: r.employeeId, name: r.employee?.name, code: r.employee?.code }
                  : r;
                const paidLocked = mode === 'slips' && r.status === 'Paid';
                const empAdjustments = adjustments.filter((a) => String(a.employeeId) === String(emp.employeeId));
                return (
                  <tr key={r.employeeId || r.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-800">{emp.name}</p>
                      <p className="text-[10px] text-slate-400">{emp.code}</p>
                      {empAdjustments.length > 0 && (
                        <ul className="mt-1.5 space-y-1">
                          {empAdjustments.map((item) => {
                            const removable = !paidLocked && item.status !== 'Applied';
                            return (
                              <li key={item.id} className="flex items-start justify-between gap-2 rounded-md bg-slate-50 px-2 py-1">
                                <div className="min-w-0">
                                  <p className={`text-[11px] font-medium ${item.type === 'Addition' ? 'text-emerald-700' : 'text-amber-700'}`}>
                                    {item.type === 'Addition' ? 'Addition' : 'Deduction'}: {item.title} ({fmt(item.amount)})
                                  </p>
                                  {item.note ? <p className="text-[11px] text-slate-500">Note: {item.note}</p> : null}
                                </div>
                                {removable ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAdjustment(item, emp.name)}
                                    disabled={removingAdjId === item.id}
                                    title="Remove this and recalculate net salary"
                                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                  >
                                    <Undo2 size={11} /> {removingAdjId === item.id ? '…' : 'Undo'}
                                  </button>
                                ) : (
                                  <span className="shrink-0 text-[10px] text-slate-400" title="Undo the salary payment before changing this">Paid</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">{fmt(r.grossSalary)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-600">{fmt(r.advanceDeduation || r.advanceDeduction)}</td>
                    <td className="px-3 py-2.5 text-right text-amber-600">{fmt(r.otherDeduction)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-600">{fmt(r.otherAddition)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-900">{fmt(r.netSalary)}</td>
                    {mode === 'slips' && (
                      <td className="px-3 py-2.5 text-center">
                        {r.status === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-600">
                            <CheckCircle2 size={12} /> Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-600">Draft</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-center gap-2">
                        {(mode === 'preview' || r.status !== 'Paid') && (
                          <button onClick={() => setAdjustTarget(emp)} title="Add Deduction / Bonus"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100">
                            <Plus size={13} />
                          </button>
                        )}
                        {mode === 'slips' && r.status === 'Draft' && (
                          <button onClick={() => setPayTarget(r)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
                            Pay
                          </button>
                        )}
                        {mode === 'slips' && r.status === 'Paid' && (
                          <button onClick={() => handleEmail(r)} disabled={emailingId === r.id || !r.employee?.email}
                            title={r.employee?.email ? `Email the payslip PDF to ${r.employee.email}` : 'No email address on file for this employee'}
                            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                            <Mail size={12} /> {emailingId === r.id ? '…' : emailedIds.includes(r.id) ? 'Sent' : 'Email'}
                          </button>
                        )}
                        {mode === 'slips' && r.status === 'Paid' && (
                          <button onClick={() => handleUnpay(r)} disabled={unpayingId === r.id} title="Undo Payment"
                            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                            <RotateCcw size={12} /> {unpayingId === r.id ? '…' : 'Undo'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {mode === 'slips' && paidCount > 0 && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-emerald-50/60 px-4 py-3.5">
              <span className="text-sm font-semibold text-slate-700">
                Total Amount Paid <span className="font-normal text-slate-400">({paidCount} of {rows.length} employees)</span>
              </span>
              <span className="text-lg font-bold text-emerald-700">{fmt(totalPaid)}</span>
            </div>
          )}
        </div>
      </main>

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
          title={payTarget === 'all' ? `Pay ${draftCount} Draft Payslips` : `Pay ${payTarget.employee?.name}`}
          slip={payTarget === 'all' ? null : payTarget}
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
    </div>
  );
}