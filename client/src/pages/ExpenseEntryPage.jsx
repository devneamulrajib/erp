// Spending outside the office: a project, a site, or the company.
// Office heads stay on Daily Expense Entry. This page writes a normal
// Expense and its voucher (one debit, one credit), never an office expense.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ChevronDown, Paperclip, SlidersHorizontal,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Topbar from '../components/Topbar';
import Modal from '../components/Modal';
import CompanyAccountPaymentFields, { useCompanyAccounts } from '../components/CompanyAccountPaymentFields';
import api from '../api/axios';
import {
  createExpense, createExpenseAccount, createExpenseGroup, getExpenseEntryOptions, getExpenses, getNextExpenseCode,
} from '../api/expense';
import { findAccount } from '../utils/companyAccounts';

const LAST_METHOD_KEY = 'expenseEntry:lastMethod';
const LAST_ACCOUNT_KEY = 'expenseEntry:lastBankAccount';
const CREATE_VALUE = '__create__';

const PROJECT_COST_CATEGORIES = [
  { key: 'contractor', label: 'Contractor & services', groupName: 'Contractor & Services' },
  { key: 'labour', label: 'Labour', groupName: 'Labour' },
  { key: 'site', label: 'Field cash', groupName: 'Field Cash' },
  { key: 'other', label: 'Other expenses', groupName: 'Other Project Expenses' },
];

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

const CONTACT_TYPES = new Set(['Customer', 'Supplier', 'Investor']);

function isOfficeHead(account, officeNames) {
  if (CONTACT_TYPES.has(account?.contactType)) return false;
  if (officeNames.has(norm(account?.name))) return true;
  const group = account?.chartOfGroup || {};
  return /office/i.test(group.name || '') || /office/i.test(group.section || '');
}

function isIncomeAccount(account) {
  const group = account?.chartOfGroup || {};
  return /income|revenue/i.test(group.section || '') || /income|revenue/i.test(group.name || '');
}

function isExpenseAccount(account) {
  const group = account?.chartOfGroup || {};
  const section = String(group.section || '');
  const name = String(group.name || '');
  return /expense/i.test(section) || /^expenses?$/i.test(name);
}

function categoryLabel(key) {
  return PROJECT_COST_CATEGORIES.find((c) => c.key === key)?.label || '';
}

function groupOptionLabel(group) {
  const cat = PROJECT_COST_CATEGORIES.find((c) => c.key === group.costCategory);
  if (cat && norm(cat.groupName) === norm(group.name)) return cat.label;
  if (cat) return `${cat.label} · ${group.name}`;
  return group.name;
}

export default function ExpenseEntryPage() {
  const [params] = useSearchParams();
  const presetProject = params.get('project') || params.get('projectId') || '';

  const [projects, setProjects] = useState([]);
  const [officeNames, setOfficeNames] = useState(() => new Set());
  const [spentOnAccounts, setSpentOnAccounts] = useState([]);
  const [expenseGroups, setExpenseGroups] = useState([]);
  const [costCategories, setCostCategories] = useState(PROJECT_COST_CATEGORIES);
  const [groupFilter, setGroupFilter] = useState('');
  const [history, setHistory] = useState([]);

  const [project, setProject] = useState('');
  const [projectId, setProjectId] = useState(presetProject);
  const [spentOn, setSpentOn] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [bankAccountId, setBankAccountId] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(todayStr());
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

  const [createKind, setCreateKind] = useState('');
  const [newName, setNewName] = useState('');
  const [newCostCategory, setNewCostCategory] = useState('labour');
  const [creating, setCreating] = useState(false);

  const { accounts: companyAccounts, accountsError } = useCompanyAccounts('/expenses/company-accounts');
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
      if (Array.isArray(scope?.projectCostCategories) && scope.projectCostCategories.length) {
        setCostCategories(scope.projectCostCategories);
      }
      setOfficeNames(names);
    }).catch(() => {
      setSpentOnAccounts([]);
      setExpenseGroups([]);
    });
  }, []);

  useEffect(() => {
    loadEntryOptions();
    api.get('/projects').then((res) => setProjects(res.data ?? [])).catch(() => {});
    getNextExpenseCode().then(setReference).catch(() => {});
    loadHistory();
  }, [loadHistory, loadEntryOptions]);

  useEffect(() => {
    if (!presetProject || !projects.length) return;
    const match = projects.find((p) => String(p.id) === String(presetProject));
    if (match) {
      setProjectId(String(match.id));
      setProject(match.name || '');
    }
  }, [presetProject, projects]);

  useEffect(() => {
    if (methodReady.current || !companyAccounts.length) return;
    methodReady.current = true;
    const savedMethod = readStore(LAST_METHOD_KEY, 'Cash');
    const method = ['Cash', 'Bank', 'Cheque'].includes(savedMethod) ? savedMethod : 'Cash';
    setPaymentMethod(method);
    const savedAccount = readStore(LAST_ACCOUNT_KEY, '');
    if (savedAccount && companyAccounts.some((a) => String(a.id) === String(savedAccount))) {
      setBankAccountId(String(savedAccount));
    }
  }, [companyAccounts]);

  const spentOnChoices = useMemo(() => {
    const source = spentOnAccounts.filter((a) => (
      a?.name
      && !isOfficeHead(a, officeNames)
      && !CONTACT_TYPES.has(a.contactType)
      && !isIncomeAccount(a)
      && isExpenseAccount(a)
    ));
    const grouped = groupFilter
      ? source.filter((a) => String(a.chartOfGroupId || a.chartOfGroup?.id || '') === String(groupFilter))
      : source;
    return [...grouped].sort((a, b) => a.name.localeCompare(b.name));
  }, [spentOnAccounts, officeNames, groupFilter]);

  const selectedGroup = expenseGroups.find((g) => String(g.id) === String(groupFilter)) || null;
  const selectedSpent = spentOnAccounts.find((a) => a.name === spentOn) || null;
  const selectedPayAccount = findAccount(companyAccounts, bankAccountId);

  const amt = Number(amount) || 0;
  const showPay = !!spentOn && amt > 0;
  const crAccount = selectedPayAccount?.name || '';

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

  const projectLabel = project || 'Company';
  const leavesLabel = selectedPayAccount
    ? `${selectedPayAccount.name}`
    : (paymentMethod === 'Cash' ? 'Cash' : paymentMethod === 'Cheque' ? 'Cheque' : paymentMethod === 'Bank' ? 'A bank' : '');

  function pickSpentOn(name) {
    setSpentOn(name);
    const match = spentOnAccounts.find((a) => a.name === name);
    const gid = match?.chartOfGroupId || match?.chartOfGroup?.id;
    if (gid) setGroupFilter(String(gid));
  }

  function onGroupChange(value) {
    if (value === CREATE_VALUE) {
      setCreateKind('group');
      setNewName('');
      setNewCostCategory(projectId ? 'labour' : 'other');
      return;
    }
    setGroupFilter(value);
    if (spentOn) {
      const match = spentOnAccounts.find((a) => a.name === spentOn);
      const gid = String(match?.chartOfGroupId || match?.chartOfGroup?.id || '');
      if (value && gid && gid !== String(value)) setSpentOn('');
    }
  }

  function onSpentOnChange(value) {
    if (value === CREATE_VALUE) {
      if (!groupFilter) {
        setError('Choose an expense group first, then create the account under it.');
        return;
      }
      setCreateKind('account');
      setNewName('');
      return;
    }
    pickSpentOn(value);
  }

  async function handleCreate(e) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setError(createKind === 'group' ? 'Enter a name for the new expense group.' : 'Enter a name for the new expense account.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      if (createKind === 'group') {
        const created = await createExpenseGroup({ name, costCategory: newCostCategory });
        setExpenseGroups((rows) => (rows.some((g) => g.id === created.id) ? rows : [...rows, created]));
        setGroupFilter(String(created.id));
        setSpentOn('');
        setNotice(`${created.name} is ready. Add an expense account under it if needed.`);
      } else {
        const created = await createExpenseAccount({
          name,
          chartOfGroupId: groupFilter || undefined,
        });
        if (created?.name) {
          setSpentOnAccounts((rows) => (rows.some((a) => a.name === created.name) ? rows : [...rows, created]));
          pickSpentOn(created.name);
        }
        setNotice(`${created.name} is ready to use for project, site, or company spending.`);
      }
      setCreateKind('');
      setNewName('');
      loadEntryOptions();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not create that item.');
    } finally {
      setCreating(false);
    }
  }

  function resetForNext() {
    setSpentOn('');
    setAmount('');
    setNote('');
    setPaymentRef('');
    setChequeNo('');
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
    if (!bankAccountId) {
      setError(paymentMethod === 'Cash' ? 'Choose which Cash in Hand account the money left.' : 'Choose which bank account the money left.');
      return;
    }
    if (paymentMethod === 'Cheque' && !chequeNo.trim()) {
      setError('Enter the cheque number.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createExpense({
        project,
        projectId: projectId || undefined,
        category: note.trim() || spentOn,
        costCategory: selectedSpent?.costCategory || selectedGroup?.costCategory || undefined,
        drAccount: spentOn,
        crAccount,
        amount,
        reference,
        date,
        paymentMethod,
        bankAccountId,
        paymentRef: paymentMethod === 'Bank' ? paymentRef : chequeNo,
      });
      writeStore(LAST_METHOD_KEY, paymentMethod);
      writeStore(LAST_ACCOUNT_KEY, String(bankAccountId));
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

  const categoryGroups = expenseGroups.filter((g) => g.costCategory);
  const otherGroups = expenseGroups.filter((g) => !g.costCategory && !/^expenses?$/i.test(g.name) && !/^direct expenses$/i.test(g.name));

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
                        onClick={() => pickSpentOn(name)}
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
                    <select value={groupFilter} onChange={(e) => onGroupChange(e.target.value)} className={inputClass}>
                      <option value="">{projectId ? 'Choose a project cost category' : 'All non-office groups'}</option>
                      {categoryGroups.length > 0 && (
                        <optgroup label="Project cost categories">
                          {categoryGroups.map((g) => (
                            <option key={g.id} value={g.id}>{groupOptionLabel(g)}</option>
                          ))}
                        </optgroup>
                      )}
                      {otherGroups.length > 0 && (
                        <optgroup label="Other expense groups">
                          {otherGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </optgroup>
                      )}
                      <option value={CREATE_VALUE}>+ Create new…</option>
                    </select>
                  </label>
                  <label className="sm:col-span-2">
                    <span className={labelClass}>Spent on</span>
                    <select value={spentOn} onChange={(e) => onSpentOnChange(e.target.value)} className={inputClass}>
                      <option value="">Choose an expense account</option>
                      {spentOnChoices.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
                      <option value={CREATE_VALUE}>+ Create new…</option>
                    </select>
                  </label>
                </div>
                {spentOnAccounts.length === 0 && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    No project, site, or company expense accounts yet. Office heads stay in Daily Expense Entry. Create a group and account to start recording other spending.
                  </p>
                )}
                {projectId && selectedGroup?.costCategory && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    This spending rolls up to {categoryLabel(selectedGroup.costCategory)} on the project.
                  </p>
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
                  <CompanyAccountPaymentFields
                    method={paymentMethod}
                    onMethodChange={setPaymentMethod}
                    accountId={bankAccountId}
                    onAccountChange={setBankAccountId}
                    accounts={companyAccounts}
                    accountsError={accountsError}
                    chequeNo={paymentMethod === 'Bank' ? paymentRef : chequeNo}
                    onChequeNoChange={paymentMethod === 'Bank' ? setPaymentRef : setChequeNo}
                    chequeDate={chequeDate}
                    onChequeDateChange={setChequeDate}
                    showAccount
                    inputClass={inputClass}
                    purpose="pay"
                    preferAmount={amt}
                  />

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
                <span className="text-slate-500">Money goes out of</span>
                <span className="truncate text-right font-medium text-slate-900">{leavesLabel || '—'}</span>
              </div>

              <div className="mt-2 border-t border-slate-100 pt-2">
                <button type="button" onClick={() => setShowAccounts((v) => !v)} className="flex w-full items-center justify-between text-[11px] font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1"><SlidersHorizontal size={12} /> Accounting view</span>
                  <ChevronDown size={13} className={showAccounts ? 'rotate-180' : ''} />
                </button>
                {!showAccounts && spentOn && crAccount && (
                  <p className="mt-1 truncate text-[11px] text-slate-500">Charged to {spentOn}. Paid from {crAccount}.</p>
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
                      <select value={spentOn} onChange={(e) => onSpentOnChange(e.target.value)} className={inputClass}>
                        <option value="">Choose</option>
                        {spentOnChoices.map((a) => <option key={a.id} value={a.name}>{a.name}</option>)}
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

      <Modal
        open={!!createKind}
        title={createKind === 'group' ? 'Create expense group' : 'Create expense account'}
        onClose={() => setCreateKind('')}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <label className="block">
            <span className={labelClass}>{createKind === 'group' ? 'Group name' : 'Account name'}</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={createKind === 'group' ? 'e.g. Site supervision' : 'e.g. Site Fuel'}
              className={inputClass}
              autoFocus
            />
          </label>
          {createKind === 'group' ? (
            <label className="block">
              <span className={labelClass}>Rolls up to project cost category</span>
              <select value={newCostCategory} onChange={(e) => setNewCostCategory(e.target.value)} className={inputClass}>
                {costCategories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
          ) : (
            <p className="text-xs text-slate-500">
              This account will sit under {selectedGroup ? groupOptionLabel(selectedGroup) : 'the selected expense group'}.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateKind('')} className={btnOutline}>Cancel</button>
            <button type="submit" disabled={creating} className={btnPrimary}>
              {creating ? 'Creating…' : 'Create and select'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
