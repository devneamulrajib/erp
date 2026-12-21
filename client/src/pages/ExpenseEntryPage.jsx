// Spending outside the office: a project, a site, or the company.
// Office heads stay on Daily Expense Entry. This page writes a normal
// Expense and its voucher (one debit, one credit), never an office expense.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, ChevronDown, HandCoins, Landmark, Paperclip, Plus, SlidersHorizontal, Smartphone, Wallet,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Topbar from '../components/Topbar';
import api from '../api/axios';
import {
  createExpense, createExpenseAccount, getExpenseEntryOptions, getExpenses, getNextExpenseCode,
} from '../api/expense';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import { getAccountDefaults } from '../api/budgetCategory';

const METHODS = [
  { id: 'Cash', label: 'Cash', icon: Wallet },
  { id: 'Bank', label: 'Bank', icon: Landmark },
  { id: 'Bkash', label: 'bKash', icon: Smartphone },
  { id: 'Due', label: 'Due', icon: HandCoins },
];

const LAST_METHOD_KEY = 'expenseEntry:lastMethod';
const LAST_CREDIT_KEY = 'expenseEntry:lastCredit';

const inputClass = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800 focus:border-petrol-600 focus:outline-none focus:ring-2 focus:ring-petrol-600/15';
const labelClass = 'mb-1 block text-[11px] font-medium text-slate-500';
const btnPrimary = 'inline-flex h-8 items-center justify-center rounded-lg bg-petrol-700 px-3 text-xs font-semibold text-white hover:bg-petrol-800 disabled:opacity-60';
const btnOutline = 'inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50';

const norm = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const money0 = (v) => Number(v || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 });
const money = (v) => Number(v || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function todayStr() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function dayKey(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readStore(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
}

function readCredits() {
  try { return JSON.parse(readStore(LAST_CREDIT_KEY, '{}')) || {}; } catch { return {}; }
}

function accountKind(account) {
  const name = String(account?.name || '');
  if (/bkash|b-kash|nagad|rocket/i.test(name)) return 'Bkash';
  if (account?.contactType === 'Supplier') return 'Due';
  if (/accounts payable|sundry creditors?|payable/i.test(name)) return 'Due';
  if (/cash/i.test(name) && !/bank/i.test(name)) return 'Cash';
  if (/bank/i.test(name)) return 'Bank';
  return '';
}

function chartName(list, name) {
  const want = norm(name);
  if (!want) return '';
  const hits = (list || []).filter((a) => norm(a.name) === want);
  return hits.length === 1 ? hits[0].name : '';
}

const CONTACT_TYPES = new Set(['Customer', 'Supplier', 'Investor']);

function isOfficeHead(account, officeNames) {
  if (CONTACT_TYPES.has(account?.contactType)) return false;
  if (officeNames.has(norm(account?.name))) return true;
  const group = account?.chartOfGroup || {};
  return /office/i.test(group.name || '') || /office/i.test(group.section || '');
}

export default function ExpenseEntryPage() {
  const [accounts, setAccounts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [officeNames, setOfficeNames] = useState(() => new Set());
  const [spentOnAccounts, setSpentOnAccounts] = useState([]);
  const [expenseGroups, setExpenseGroups] = useState([]);
  const [groupFilter, setGroupFilter] = useState('');
  const [defaults, setDefaults] = useState(null);
  const [history, setHistory] = useState([]);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountGroup, setNewAccountGroup] = useState('');
  const [addingAccount, setAddingAccount] = useState(false);

  const [project, setProject] = useState('');
  const [projectId, setProjectId] = useState('');
  const [spentOn, setSpentOn] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [crAccount, setCrAccount] = useState('');
  const [byCheque, setByCheque] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(todayStr());
  const [showAccounts, setShowAccounts] = useState(false);
  const [showExtra, setShowExtra] = useState(false);
  const [chartRange, setChartRange] = useState('week');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const methodReady = useRef(false);

  const loadHistory = useCallback(() => {
    getExpenses().then((rows) => setHistory(Array.isArray(rows) ? rows : [])).catch(() => setHistory([]));
  }, []);

  const loadEntryOptions = useCallback(() => {
    getExpenseEntryOptions().then((scope) => {
      const spent = Array.isArray(scope?.spentOn) ? scope.spentOn : [];
      const groups = Array.isArray(scope?.expenseGroups) ? scope.expenseGroups : [];
      const names = new Set((scope?.officeNames || []).map(norm));
      (scope?.officeAccounts || []).forEach((a) => { if (a?.name) names.add(norm(a.name)); });
      setSpentOnAccounts(spent);
      setExpenseGroups(groups);
      setOfficeNames(names);
      setNewAccountGroup((current) => current || (groups[0] ? String(groups[0].id) : ''));
    }).catch(() => {
      setSpentOnAccounts([]);
      setExpenseGroups([]);
    });
  }, []);

  useEffect(() => {
    getChartOfAccounts().then((res) => setAccounts(res?.data ?? res ?? [])).catch(() => {});
    loadEntryOptions();
    getAccountDefaults().then(setDefaults).catch(() => setDefaults({}));
    api.get('/projects').then((res) => setProjects(res.data ?? [])).catch(() => {});
    getNextExpenseCode().then(setReference).catch(() => {});
    loadHistory();
  }, [loadHistory, loadEntryOptions]);

  const spentOnChoices = useMemo(() => {
    const source = spentOnAccounts.filter((a) => (
      a?.name && !isOfficeHead(a, officeNames) && !CONTACT_TYPES.has(a.contactType)
    ));
    const grouped = groupFilter
      ? source.filter((a) => String(a.chartOfGroupId || a.chartOfGroup?.id || '') === String(groupFilter))
      : source;
    return [...grouped].sort((a, b) => a.name.localeCompare(b.name));
  }, [spentOnAccounts, officeNames, groupFilter]);

  const creditChoices = useMemo(() => {
    const spentNames = new Set(spentOnAccounts.map((a) => a.name));
    return accounts.filter((a) => {
      if (!a?.name || isOfficeHead(a, officeNames)) return false;
      if (CONTACT_TYPES.has(a.contactType) || accountKind(a)) return true;
      return !spentNames.has(a.name);
    });
  }, [accounts, officeNames, spentOnAccounts]);

  const payKind = paymentMethod === 'Cheque' ? 'Bank' : paymentMethod;
  const payChoices = useMemo(() => {
    const kind = payKind;
    if (!kind) return [];
    return accounts.filter((a) => accountKind(a) === kind);
  }, [accounts, payKind]);

  function pickCredit(method, defs = defaults) {
    const kind = method === 'Cheque' ? 'Bank' : method;
    const options = accounts.filter((a) => accountKind(a) === kind);
    const savedDefault = method === 'Cash'
      ? defs?.cashAccount
      : method === 'Cheque'
        ? (defs?.chequeAccount || defs?.bankAccount)
        : method === 'Bank'
          ? defs?.bankAccount
          : '';
    const fromDefault = (method === 'Cash' || method === 'Bank' || method === 'Cheque')
      ? chartName(accounts, savedDefault)
      : '';
    if (fromDefault) return fromDefault;
    const remembered = chartName(options, readCredits()[method]);
    if (remembered) return remembered;
    return options.length === 1 ? options[0].name : '';
  }

  function applyMethod(method) {
    setPaymentMethod(method);
    setByCheque(method === 'Cheque');
    writeStore(LAST_METHOD_KEY, method === 'Cheque' ? 'Bank' : method);
    const next = pickCredit(method);
    setCrAccount((current) => {
      const keep = (method === 'Bank' || method === 'Cheque')
        && current
        && accounts.some((a) => a.name === current && accountKind(a) === 'Bank');
      return keep ? current : next;
    });
  }

  useEffect(() => {
    if (methodReady.current || !accounts.length || !defaults) return;
    methodReady.current = true;
    const saved = readStore(LAST_METHOD_KEY, 'Cash');
    const method = METHODS.some((m) => m.id === saved) ? saved : 'Cash';
    applyMethod(method);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, defaults]);

  const amt = Number(amount) || 0;
  const showPay = !!spentOn && amt > 0;
  const sameAccount = !!spentOn && spentOn === crAccount;

  const frequent = useMemo(() => {
    const counts = new Map();
    history.forEach((r) => {
      const name = r.drAccount;
      if (!name || isOfficeHead({ name }, officeNames)) return;
      if (!spentOnAccounts.some((a) => a.name === name)) return;
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name]) => name);
  }, [history, spentOnAccounts, officeNames]);

  const visibleHistory = useMemo(() => history.filter((r) => {
    if (!r?.drAccount) return false;
    if (isOfficeHead({ name: r.drAccount }, officeNames)) return false;
    return spentOnAccounts.some((a) => a.name === r.drAccount);
  }), [history, officeNames, spentOnAccounts]);

  const todayRows = useMemo(() => {
    const today = todayStr();
    return visibleHistory.filter((r) => dayKey(r.date) === today);
  }, [visibleHistory]);

  const todayTotal = todayRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const spendSeries = useMemo(() => {
    const now = new Date();
    const start = chartRange === 'month'
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const map = new Map();
    visibleHistory.forEach((r) => {
      const d = new Date(r.date);
      if (Number.isNaN(d.getTime()) || d < start || d >= end) return;
      const name = r.drAccount || r.category || 'Other';
      map.set(name, (map.get(name) || 0) + (Number(r.amount) || 0));
    });
    return [...map.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 5);
  }, [visibleHistory, chartRange]);

  const leavesLabel = payKind === 'Due'
    ? (crAccount ? `Owed to ${crAccount}` : 'Not paid yet')
    : (crAccount || (payKind === 'Bkash' ? 'bKash' : payKind === 'Bank' ? 'A bank' : payKind === 'Cash' ? 'Cash' : ''));

  const projectLabel = project || 'Company';

  async function handleAddAccount(e) {
    e.preventDefault();
    const name = newAccountName.trim();
    if (!name) { setError('Enter a name for the new expense account.'); return; }
    setAddingAccount(true);
    setError('');
    try {
      const created = await createExpenseAccount({
        name,
        chartOfGroupId: newAccountGroup || undefined,
      });
      setNewAccountName('');
      setShowAddAccount(false);
      setGroupFilter('');
      if (created?.name) {
        setSpentOnAccounts((rows) => (rows.some((a) => a.name === created.name) ? rows : [...rows, created]));
        setSpentOn(created.name);
      }
      loadEntryOptions();
      setNotice(`${created.name} is ready to use for project, site, or company spending.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not add that expense account.');
    } finally {
      setAddingAccount(false);
    }
  }

  function resetForNext() {
    setSpentOn('');
    setAmount('');
    setNote('');
    setPaymentRef('');
    setAttachmentFile(null);
    setFileKey((k) => k + 1);
    setShowExtra(false);
    setError('');
    getNextExpenseCode().then(setReference).catch(() => {});
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!spentOn) { setError('Choose what this was spent on.'); return; }
    if (isOfficeHead({ name: spentOn }, officeNames) || !spentOnAccounts.some((a) => a.name === spentOn)) {
      setError('Office costs stay in Daily Expense Entry. Choose a project, site, or company expense account.');
      return;
    }
    if (!(amt > 0)) { setError('Enter how much was spent.'); return; }
    if (!paymentMethod) { setError('Choose how it was paid.'); return; }
    if (!crAccount) {
      setError(payKind === 'Due' ? 'Choose the supplier this is owed to.' : payKind === 'Bank' ? 'Choose which bank the money left.' : 'Choose how this was paid.');
      setShowAccounts(true);
      return;
    }
    if (sameAccount) { setError('The expense account and the account the money leaves must be different.'); setShowAccounts(true); return; }

    setSubmitting(true);
    try {
      const result = await createExpense({
        project,
        projectId: projectId || undefined,
        category: note.trim() || spentOn,
        drAccount: spentOn,
        crAccount,
        amount,
        reference,
        date,
        paymentMethod,
        paymentRef,
        attachmentFile,
      });
      if (paymentMethod && crAccount) {
        writeStore(LAST_CREDIT_KEY, JSON.stringify({ ...readCredits(), [paymentMethod]: crAccount }));
      }
      const saved = result?.reference || reference;
      setNotice(result?.ledgerWarning
        ? `${saved} saved, but the books were not updated: ${result.ledgerWarning}`
        : `${saved} saved. Charged to ${spentOn}, paid from ${crAccount}.`);
      resetForNext();
      loadHistory();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save this expense.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-[1360px] px-3 py-3 sm:px-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold leading-tight text-slate-900">Expense Entry</h1>
            <p className="text-xs text-slate-500">Project, site, or company spending. Office costs stay in Daily Expense Entry.</p>
          </div>
          <div className="flex items-center gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700" />
            {reference && <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">{reference}</span>}
            <Link to="/accounts-module/expense_list" className={btnOutline}>All expenses</Link>
          </div>
        </div>

        {error && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        {notice && (
          <div className="mb-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800">{notice}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
            <div className="flex flex-col gap-2.5">
              <section className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="mb-2 text-xs font-semibold text-slate-900">1. What was this for?</p>
                {frequent.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {frequent.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setSpentOn(name)}
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${spentOn === name ? 'border-petrol-700 bg-petrol-700 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>Project or site</span>
                    <select
                      value={projectId}
                      onChange={(e) => {
                        const match = projects.find((p) => String(p.id) === e.target.value);
                        setProjectId(e.target.value);
                        setProject(match?.name || '');
                      }}
                      className={inputClass}
                    >
                      <option value="">Company, not a project</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className={labelClass}>Expense group</span>
                    <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className={inputClass}>
                      <option value="">All non-office groups</option>
                      {expenseGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </label>
                  <label className="sm:col-span-2">
                    <span className={labelClass}>Spent on</span>
                    <select value={spentOn} onChange={(e) => setSpentOn(e.target.value)} className={inputClass}>
                      <option value="">Choose an expense account</option>
                      {spentOnChoices.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                    </select>
                  </label>
                </div>
                {spentOnAccounts.length === 0 && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    No project, site, or company expense accounts yet. Office heads stay in Daily Expense Entry. Add an account below to start recording other spending.
                  </p>
                )}
                <button type="button" onClick={() => setShowAddAccount((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-petrol-700 hover:text-petrol-800">
                  <Plus size={12} /> {showAddAccount ? 'Hide new account' : 'Add a non-office expense account'}
                </button>
                {showAddAccount && (
                  <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[1fr_10rem_auto]">
                    <input value={newAccountName} onChange={(e) => setNewAccountName(e.target.value)} placeholder="Account name, e.g. Site Fuel" className={inputClass} />
                    <select value={newAccountGroup} onChange={(e) => setNewAccountGroup(e.target.value)} className={inputClass}>
                      <option value="">General Expenses</option>
                      {expenseGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                    <button type="button" onClick={handleAddAccount} disabled={addingAccount} className={btnPrimary}>
                      {addingAccount ? 'Adding…' : 'Add account'}
                    </button>
                  </div>
                )}
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[9rem_1fr]">
                  <label>
                    <span className={labelClass}>Amount</span>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">৳</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0"
                        className={`${inputClass} pl-6 font-semibold tabular-nums`}
                      />
                    </div>
                  </label>
                  <label>
                    <span className={labelClass}>Note</span>
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Optional" className={inputClass} />
                  </label>
                </div>
              </section>

              {showPay && (
                <section className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="mb-2 text-xs font-semibold text-slate-900">2. How was it paid?</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {METHODS.map((m) => {
                      const Icon = m.icon;
                      const on = payKind === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => applyMethod(m.id)}
                          className={`flex h-10 items-center justify-center gap-1 rounded-lg border text-[11px] font-medium ${on ? 'border-petrol-700 bg-petrol-700 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                        >
                          <Icon size={13} /> {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {payKind === 'Bank' && payChoices.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {payChoices.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setCrAccount(a.name)}
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${crAccount === a.name ? 'border-petrol-700 bg-petrol-50 text-petrol-800' : 'border-slate-200 text-slate-700'}`}
                        >
                          {a.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {payKind === 'Bank' && (
                    <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={byCheque} onChange={(e) => applyMethod(e.target.checked ? 'Cheque' : 'Bank')} className="size-3.5" />
                      Paid by cheque
                      {byCheque && (
                        <input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="Cheque no." className="h-7 w-28 rounded-md border border-slate-200 px-2 text-xs" />
                      )}
                    </label>
                  )}
                  {payKind === 'Bkash' && payChoices.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {payChoices.map((a) => (
                        <button key={a.id} type="button" onClick={() => setCrAccount(a.name)} className={`rounded-full border px-2 py-0.5 text-[11px] ${crAccount === a.name ? 'border-petrol-700 bg-petrol-50 text-petrol-800' : 'border-slate-200'}`}>{a.name}</button>
                      ))}
                    </div>
                  )}
                  {payKind === 'Due' && (
                    <label className="mt-2 block">
                      <span className={labelClass}>Owed to</span>
                      <select value={crAccount} onChange={(e) => setCrAccount(e.target.value)} className={inputClass}>
                        <option value="">Choose a supplier</option>
                        {payChoices.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                        {crAccount && !payChoices.some((a) => a.name === crAccount) && <option value={crAccount}>{crAccount}</option>}
                      </select>
                    </label>
                  )}
                  {(payKind === 'Bkash' || (payKind === 'Bank' && !byCheque)) && (
                    <input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder={payKind === 'Bkash' ? 'bKash transaction, optional' : 'Bank reference, optional'} className={`${inputClass} mt-2`} />
                  )}

                  <button type="button" onClick={() => setShowExtra((v) => !v)} className="mt-2 text-[11px] font-medium text-slate-500 hover:text-slate-800">
                    {showExtra ? 'Hide receipt' : 'Add a receipt'}
                  </button>
                  {showExtra && (
                    <label className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-xs text-slate-600">
                      <Paperclip size={13} />
                      <span className="truncate">{attachmentFile ? attachmentFile.name : 'Photo or PDF'}</span>
                      <input key={fileKey} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)} />
                    </label>
                  )}
                </section>
              )}

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">This expense</p>
                  <p className="text-base font-semibold tabular-nums leading-tight text-slate-900">৳{amt > 0 ? money(amt) : '0.00'}</p>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={resetForNext} className={btnOutline}>Clear</button>
                  <button type="submit" disabled={submitting} className={btnPrimary}>{submitting ? 'Saving…' : 'Save and add another'}</button>
                </div>
              </div>
            </div>

            <aside className="flex min-h-[16rem] flex-col rounded-xl border border-slate-200 bg-white p-3">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <span className="text-slate-500">Project</span>
                <span className="truncate text-right font-medium text-slate-900">{projectLabel}</span>
                <span className="text-slate-500">Spent on</span>
                <span className="truncate text-right font-medium text-slate-900">{spentOn || '—'}</span>
                <span className="text-slate-500">{payKind === 'Due' ? 'Still unpaid' : 'Money goes out of'}</span>
                <span className="truncate text-right font-medium text-slate-900">{leavesLabel || '—'}</span>
              </div>

              <div className="mt-2 border-t border-slate-100 pt-2">
                <button type="button" onClick={() => setShowAccounts((v) => !v)} className="flex w-full items-center justify-between text-[11px] font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1"><SlidersHorizontal size={12} /> Accounting view</span>
                  <ChevronDown size={13} className={showAccounts ? 'rotate-180' : ''} />
                </button>
                {!showAccounts && spentOn && crAccount && (
                  <p className="mt-1 truncate text-[11px] text-slate-500">Charged to {spentOn}. {payKind === 'Due' ? 'Owed on' : 'Paid from'} {crAccount}.</p>
                )}
                {showAccounts && (
                  <div className="mt-2 space-y-1.5">
                    <div className="grid grid-cols-[1fr_auto_auto] gap-x-2 text-[11px] text-slate-600">
                      <span className="font-medium text-slate-800">{spentOn || 'Expense account'}</span>
                      <span className="tabular-nums">{amt > 0 ? money0(amt) : '—'}</span>
                      <span className="text-slate-300">—</span>
                      <span className="font-medium text-slate-800">{crAccount || 'Paid from'}</span>
                      <span className="text-slate-300">—</span>
                      <span className="tabular-nums">{amt > 0 ? money0(amt) : '—'}</span>
                    </div>
                    <label className="block">
                      <span className={labelClass}>Expense account</span>
                      <select value={spentOn} onChange={(e) => setSpentOn(e.target.value)} className={inputClass}>
                        <option value="">Choose</option>
                        {spentOnAccounts.filter((a) => a?.name && !isOfficeHead(a, officeNames) && !CONTACT_TYPES.has(a.contactType)).map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className={labelClass}>Paid from account</span>
                      <select value={crAccount} onChange={(e) => setCrAccount(e.target.value)} className={inputClass}>
                        <option value="">Choose</option>
                        {creditChoices.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                      </select>
                    </label>
                  </div>
                )}
              </div>

              <div className="mt-2 border-t border-slate-100 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-600">Today <span className="font-semibold tabular-nums text-slate-900">৳{money0(todayTotal)}</span></p>
                  <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-[10px] font-medium">
                    {['week', 'month'].map((key) => (
                      <button key={key} type="button" onClick={() => setChartRange(key)} className={`rounded-full px-2 py-0.5 ${chartRange === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                        {key === 'week' ? 'Week' : 'Month'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-1 h-24">
                  {spendSeries.length === 0 ? (
                    <p className="flex h-full items-center justify-center text-[11px] text-slate-400">No spending in this period yet.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={spendSeries} layout="vertical" margin={{ top: 0, right: 4, left: 0, bottom: 0 }}>
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 10, fill: '#475160' }} />
                        <Tooltip formatter={(value) => [`৳${money0(value)}`, 'Spent']} />
                        <Bar dataKey="total" fill="#0d5965" radius={[0, 3, 3, 0]} barSize={10} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-slate-100 pt-2">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-slate-700">Today’s expenses</p>
                  <span className="text-[10px] text-slate-400">{todayRows.length}</span>
                </div>
                {todayRows.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-slate-400">Nothing entered today.</p>
                ) : (
                  <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                    {todayRows.slice(0, 8).map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-slate-800">{r.drAccount || r.category || 'Expense'}</span>
                          <span className="block truncate text-[10px] text-slate-400">{r.project || 'Company'}</span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-slate-900">৳{money0(r.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </aside>
          </div>
        </form>
      </main>
    </div>
  );
}
