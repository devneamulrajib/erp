import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Pencil,
  Paperclip,
  Check,
  AlertCircle,
  ArrowLeft,
  HelpCircle,
  TrendingUp,
  Plus,
  Trash2,
  Printer,
  Clock,
  XCircle,
  Lock,
  RotateCcw,
  ChevronDown,
  SlidersHorizontal,
  Wallet,
  Landmark,
  Smartphone,
  HandCoins,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import { resolveFileUrl } from '../api/axios';
import {
  getOfficeExpense,
  getOfficeExpenses,
  getNextOfficeExpenseCode,
  getOfficeExpenseBudgetStatus,
  getOfficeExpenseSummary,
  createOfficeExpense,
  updateOfficeExpense,
  updateOfficeExpenseStatus,
  deleteOfficeExpense,
} from '../api/officeExpense';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import { getBudgetCategories, getAccountDefaults } from '../api/budgetCategory';

const METHODS = [
  { id: 'Cash', label: 'Cash', icon: Wallet },
  { id: 'Bank', label: 'Bank', icon: Landmark },
  { id: 'Bkash', label: 'bKash', icon: Smartphone },
  { id: 'Due', label: 'Due to supplier', icon: HandCoins },
];

const LAST_METHOD_KEY = 'officeExpense:lastMethod';
const LAST_CREDIT_KEY = 'officeExpense:lastCreditByMethod';

const inputClass =
  'w-full bg-white border border-stone-200 rounded-lg px-3 h-10 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-forest/15 focus:border-forest transition-colors';
const labelClass = 'block text-xs font-medium text-slate-600 mb-1.5';
const cardClass = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const btnPrimary =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-forest px-3.5 text-sm font-medium text-white transition-colors hover:bg-forest-900 disabled:opacity-60';
const STATUS = {
  approved: {
    label: 'Posted',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    dot: 'bg-emerald-500',
  },
  pending: {
    label: 'Pending',
    badge: 'bg-amber-50 text-amber-700 border-amber-200/70',
    dot: 'bg-amber-500',
  },
  rejected: {
    label: 'Rejected',
    badge: 'bg-rose-50 text-rose-700 border-rose-200/70',
    dot: 'bg-rose-500',
  },
};

// ---------- helpers ----------

function todayStr() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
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
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable, ignore */
  }
}

function readLastCredits() {
  try {
    return JSON.parse(readStore(LAST_CREDIT_KEY, '{}')) || {};
  } catch {
    return {};
  }
}

const money = (v) =>
  Number(v || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = (v) =>
  Number(v || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 });

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Same idea as the server: a supplier is "due", then the name decides cash, bank, or bKash.
function accountKind(account) {
  const name = String(account?.name || '');
  if (/bkash|b-kash|nagad|rocket/i.test(name)) return 'Bkash';
  if (account?.contactType === 'Supplier') return 'Due';
  if (/accounts payable|sundry creditors?|payable/i.test(name)) return 'Due';
  if (/cash/i.test(name) && !/bank/i.test(name)) return 'Cash';
  if (/bank/i.test(name)) return 'Bank';
  return '';
}

function accountsForMethod(method, accounts) {
  const kind = method === 'Cheque' ? 'Bank' : method;
  if (!kind) return accounts || [];
  return (accounts || []).filter((a) => accountKind(a) === kind);
}

function payKindOf(method) {
  if (method === 'Cheque') return 'Bank';
  return method || '';
}

// Finds an account in the loaded Chart of Accounts ignoring case and extra
// spaces, and returns its exact stored name ('' when it is not in the chart).
function chartName(list, name) {
  const norm = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const want = norm(name);
  if (!want || !Array.isArray(list)) return '';
  const hits = list.filter((a) => norm(a.name) === want);
  return hits.length === 1 ? hits[0].name : '';
}

// Server-saved default credit account for a payment channel
function defaultCreditFor(method, defs) {
  if (!defs) return '';
  if (method === 'Cash') return defs.cashAccount || '';
  if (method === 'Cheque') return defs.chequeAccount || defs.bankAccount || '';
  return defs.bankAccount || '';
}

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below100(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ');
}

function amountInWords(value) {
  const n = Math.round(Number(value) * 100) / 100;
  if (!n || n < 0 || n >= 1e9) return '';
  let taka = Math.floor(n);
  const paisa = Math.round((n - taka) * 100);

  const crore = Math.floor(taka / 10000000);
  taka %= 10000000;
  const lakh = Math.floor(taka / 100000);
  taka %= 100000;
  const thousand = Math.floor(taka / 1000);
  taka %= 1000;

  const parts = [];
  if (crore) parts.push(`${below1000(crore)} crore`);
  if (lakh) parts.push(`${below100(lakh)} lakh`);
  if (thousand) parts.push(`${below100(thousand)} thousand`);
  if (taka) parts.push(below1000(taka));

  let words = parts.join(' ');
  if (words) words += ' taka';
  if (paisa) words += `${words ? ' and ' : ''}${below100(paisa)} paisa`;
  if (!words) return '';
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} only`;
}

// ---------- component ----------

export default function OfficeExpensePage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEdit = !!id;
  const isViewMode = isEdit && searchParams.get('mode') === 'view';

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      return null;
    }
  }, []);
  const isAdmin = !!currentUser && ['superadmin', 'admin'].includes(currentUser.role);
  const isAccountant = currentUser?.role === 'accountant';

  const [accounts, setAccounts] = useState([]);
  const [budgetCategories, setBudgetCategories] = useState([]);
  const [lastDrByCategory, setLastDrByCategory] = useState({});
  const [accountDefaults, setAccountDefaults] = useState({
    cashAccount: '',
    bankAccount: '',
    chequeAccount: '',
  });
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);

  const [title, setTitle] = useState('');
  const [budgetCategory, setBudgetCategory] = useState('');
  const [drAccount, setDrAccount] = useState('');
  const [crAccount, setCrAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(todayStr());
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [status, setStatus] = useState('');
  const [addedBy, setAddedBy] = useState('');
  const [createdAt, setCreatedAt] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [billNo, setBillNo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentRef, setPaymentRef] = useState('');

  const [drTouched, setDrTouched] = useState(false);
  const [showDebitEdit, setShowDebitEdit] = useState(false);
  const [drMissing, setDrMissing] = useState(''); // default/last debit name that is not in Chart of Accounts
  const [showAllCredit, setShowAllCredit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [budgetInfo, setBudgetInfo] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [byCheque, setByCheque] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [chartRange, setChartRange] = useState('week');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actingId, setActingId] = useState(null);

  const [todayRows, setTodayRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);

  const methodInitialised = useRef(false);
  const methodTouched = useRef(false);

  const autoApprove = !!(summary?.autoApproveAdmin && isAdmin);

  // Load accounts, categories and the saved credit defaults
  useEffect(() => {
    getChartOfAccounts().then((res) => setAccounts(res?.data ?? res ?? [])).catch(() => {});
    getBudgetCategories().then(setBudgetCategories).catch(() => {});
    getAccountDefaults()
      .then(setAccountDefaults)
      .catch(() => {})
      .finally(() => setDefaultsLoaded(true));
  }, []);

  const loadHistory = useCallback(() => {
    if (isViewMode) return;
    getOfficeExpenses().then((rows) => {
      const list = Array.isArray(rows) ? rows : [];
      setHistoryRows(list);
      const map = {};
      list.forEach((r) => {
        if (r.drAccount && r.budgetCategoryId && !map[r.budgetCategoryId]) {
          map[r.budgetCategoryId] = r.drAccount;
        }
      });
      setLastDrByCategory(map);
    }).catch(() => {});
  }, [isViewMode]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (isEdit) return;
    getNextOfficeExpenseCode().then(setReference).catch(() => {});
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;
    getOfficeExpense(id).then((e) => {
      setTitle(e.title || '');
      setBudgetCategory(e.budgetCategoryId || e.budgetCategory?.id || '');
      setDrAccount(e.drAccount || '');
      setCrAccount(e.crAccount || '');
      setAmount(e.amount ?? '');
      setReference(e.reference || '');
      setDate(e.date ? new Date(e.date).toISOString().slice(0, 10) : '');
      setAttachmentUrl(e.attachment || '');
      setStatus(e.status || '');
      setAddedBy(e.addedBy || '');
      setCreatedAt(e.createdAt || '');
      setPaidTo(e.paidTo || '');
      setBillNo(e.billNo || '');
      setPaymentMethod(e.paymentMethod || '');
      setByCheque(e.paymentMethod === 'Cheque');
      setPaymentRef(e.paymentRef || '');
      setShowExtras(!!(e.paidTo || e.billNo || e.attachment || e.paymentRef));
      setDrTouched(true);
    }).catch((err) => {
      console.error(err);
      setError('Failed to load office expense.');
    });
  }, [id, isEdit]);

  // ----- side data -----

  const loadSideData = useCallback(() => {
    const today = todayStr();
    getOfficeExpenses({ from: today, to: today })
      .then((rows) => setTodayRows(Array.isArray(rows) ? rows : []))
      .catch(() => setTodayRows([]));
    getOfficeExpenseSummary({ date: today }).then(setSummary).catch(() => {});
  }, []);

  useEffect(() => {
    loadSideData();
  }, [loadSideData]);

  const refreshAll = useCallback(() => {
    loadSideData();
    loadHistory();
  }, [loadSideData, loadHistory]);

  // ----- credit / debit defaults -----

  // Credit account: saved default for cash/bank/cheque, then the last account
  // used for this channel, then the only matching account. Several banks or
  // suppliers stay blank until the person picks one.
  function pickCredit(method, accountList, defs) {
    const options = accountsForMethod(method, accountList);
    const remembered = chartName(options, readLastCredits()[method])
      || chartName(accountList, readLastCredits()[method]);
    if (method === 'Cash' || method === 'Bank' || method === 'Cheque') {
      const fromDefault = chartName(accountList, defaultCreditFor(method, defs));
      if (fromDefault) return fromDefault;
    }
    if (remembered && (options.length === 0 || options.some((a) => a.name === remembered))) return remembered;
    if (options.length === 1) return options[0].name;
    return '';
  }

  function applyMethod(method, accountList, defs = accountDefaults, fromUser = false) {
    if (fromUser) methodTouched.current = true;
    setPaymentMethod(method);
    setByCheque(method === 'Cheque');
    writeStore(LAST_METHOD_KEY, method === 'Cheque' ? 'Bank' : method);
    if (method === 'Cash' || method === 'Bkash' || method === 'Due') setPaymentRef('');
    const next = pickCredit(method, accountList, defs);
    setCrAccount((current) => {
      const keepBank = (method === 'Bank' || method === 'Cheque')
        && current
        && accountsForMethod(method, accountList).some((a) => a.name === current);
      return keepBank ? current : next;
    });
  }

  useEffect(() => {
    if (isEdit || methodInitialised.current || accounts.length === 0 || !defaultsLoaded) return;
    methodInitialised.current = true;
    const saved = readStore(LAST_METHOD_KEY, 'Cash');
    const valid = METHODS.some((m) => m.id === saved) || saved === 'Cheque' ? (saved === 'Cheque' ? 'Bank' : saved) : 'Cash';
    applyMethod(valid, accounts, accountDefaults, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, defaultsLoaded, isEdit]);

  // Once a head is chosen, prefer how that head was paid last time.
  // A click on Cash / Bank / bKash / Due wins and is left alone.
  useEffect(() => {
    if (isViewMode || isEdit || methodTouched.current || !budgetCategory) return;
    if (accounts.length === 0 || !defaultsLoaded) return;
    const usual = historyRows.find((r) => (
      String(r.budgetCategoryId || r.budgetCategory?.id) === String(budgetCategory) && r.paymentMethod
    ))?.paymentMethod;
    if (usual && (METHODS.some((m) => m.id === usual) || usual === 'Cheque')) {
      applyMethod(usual, accounts, accountDefaults, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetCategory, historyRows, accounts, defaultsLoaded, isEdit, isViewMode]);

  // Debit account: category default -> parent default -> last used for this category
  useEffect(() => {
    if (isViewMode || isEdit || drTouched || !budgetCategory) return;
    if (accounts.length === 0) return; // wait for the Chart of Accounts to load
    const category = budgetCategories.find((c) => String(c.id) === String(budgetCategory));
    const parent = category?.parentId
      ? budgetCategories.find((c) => String(c.id) === String(category.parentId))
      : null;

    const fromDefault = category?.defaultDrAccount || parent?.defaultDrAccount || '';
    const fromHistory =
      lastDrByCategory[budgetCategory] ||
      (category?.parentId ? lastDrByCategory[category.parentId] : '') ||
      '';

    // Only fill an account that really exists in the Chart of Accounts
    const defaultOk = chartName(accounts, fromDefault);
    const sameNameOk = chartName(accounts, category?.name) || chartName(accounts, parent?.name);
    const historyOk = chartName(accounts, fromHistory);

    if (defaultOk) {
      setDrAccount(defaultOk);
      setDrMissing('');
    } else if (sameNameOk) {
      setDrAccount(sameNameOk);
      setDrMissing(fromDefault || '');
    } else if (historyOk) {
      setDrAccount(historyOk);
      setDrMissing(fromDefault || '');
    } else {
      setDrAccount('');
      setDrMissing(fromDefault || fromHistory || '');
      if (fromDefault || fromHistory) setShowDebitEdit(true);
    }
  }, [budgetCategory, budgetCategories, lastDrByCategory, accounts, drTouched, isViewMode, isEdit]);

  useEffect(() => {
    if (isViewMode || !budgetCategory || !date) {
      setBudgetInfo(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      getOfficeExpenseBudgetStatus({ budgetCategory, date, excludeId: id })
        .then((d) => {
          if (!cancelled) setBudgetInfo(d);
        })
        .catch(() => {
          if (!cancelled) setBudgetInfo(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [budgetCategory, date, id, isViewMode]);

  // ----- derived -----

  const methodAccounts = useMemo(() => accountsForMethod(paymentMethod, accounts), [paymentMethod, accounts]);
  const filteredByMethod = !!paymentMethod && methodAccounts.length > 0;
  const creditOptions = filteredByMethod && !showAllCredit ? methodAccounts : accounts;

  const amt = Number(amount) || 0;
  const words = amountInWords(amt);
  const budgetCategoryName =
    budgetCategories.find((c) => String(c.id) === String(budgetCategory))?.name || '';
  const sameAccount = !!drAccount && drAccount === crAccount;
  const entryReady = !!drAccount && !!crAccount && !sameAccount && amt > 0;
  const creditIsDefault =
    !!crAccount && crAccount === defaultCreditFor(paymentMethod, accountDefaults);
  const statusKey = String(status || '').toLowerCase();
  const payKind = payKindOf(paymentMethod);
  const showPayStep = isEdit || (!!budgetCategory && amt > 0);
  const leavesLabel = payKind === 'Due'
    ? (crAccount ? `Owed to ${crAccount}` : 'Not paid yet')
    : (crAccount || (payKind === 'Bkash' ? 'bKash' : payKind === 'Bank' ? 'A bank' : payKind === 'Cash' ? 'Cash' : ''));

  // Debit/credit are automatic. Only when one cannot be found do we open the
  // Advanced box and explain what to do.
  const chartReady = accounts.length > 0 && defaultsLoaded;
  const drProblem = !isViewMode && chartReady && !!budgetCategory && !drAccount;
  const crProblem = !isViewMode && chartReady && !!paymentMethod && !crAccount;
  const showAdvanced = showDebitEdit || drProblem || crProblem;
  const todayLabel = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const recentRows = useMemo(() => todayRows.slice(0, 6), [todayRows]);

  const frequentCategories = useMemo(() => {
    const counts = new Map();
    historyRows.forEach((r) => {
      if (String(r.status || '').toLowerCase() === 'rejected') return;
      const cid = r.budgetCategoryId || r.budgetCategory?.id;
      const name = r.budgetCategory?.name;
      if (!cid || !name) return;
      const key = String(cid);
      const cur = counts.get(key) || { id: cid, name, n: 0 };
      cur.n += 1;
      counts.set(key, cur);
    });
    return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 6);
  }, [historyRows]);

  const spendSeries = useMemo(() => {
    const now = new Date();
    const start = chartRange === 'month'
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const map = new Map();
    historyRows.forEach((r) => {
      if (String(r.status || '').toLowerCase() === 'rejected') return;
      const d = new Date(r.date);
      if (Number.isNaN(d.getTime()) || d < start || d >= end) return;
      const name = r.budgetCategory?.name || 'Other';
      map.set(name, (map.get(name) || 0) + (Number(r.amount) || 0));
    });
    return [...map.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [historyRows, chartRange]);

  const lastExpense = historyRows.find((r) => r.budgetCategoryId || r.budgetCategory?.id) || null;

  const receiptPreview = useMemo(() => {
    if (!attachmentFile || !String(attachmentFile.type || '').startsWith('image/')) return '';
    return URL.createObjectURL(attachmentFile);
  }, [attachmentFile]);

  useEffect(() => () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
  }, [receiptPreview]);

  // ----- handlers -----

  function resetForm() {
    setError('');
    setNotice('');
    setTitle('');
    setAmount('');
    setPaidTo('');
    setBillNo('');
    setPaymentRef('');
    setAttachmentFile(null);
    setFileKey((k) => k + 1);
    setBudgetCategory('');
    setDrAccount('');
    setDrMissing('');
    setDrTouched(false);
    setShowDebitEdit(false);
    setShowExtras(false);
    setFieldErrors({});
  }

  function handleCategoryChange(value) {
    setBudgetCategory(value);
    if (!isEdit) {
      setDrAccount('');
      setDrMissing('');
      setDrTouched(false);
      if (!methodTouched.current && value) {
        const usual = historyRows.find((r) => (
          String(r.budgetCategoryId || r.budgetCategory?.id) === String(value) && r.paymentMethod
        ))?.paymentMethod;
        if (usual && (METHODS.some((m) => m.id === usual) || usual === 'Cheque')) {
          applyMethod(usual, accounts, accountDefaults, false);
        }
      }
    }
  }

  function repeatLast() {
    if (!lastExpense) return;
    const cat = String(lastExpense.budgetCategoryId || lastExpense.budgetCategory?.id || '');
    if (lastExpense.paymentMethod) applyMethod(lastExpense.paymentMethod, accounts, accountDefaults, true);
    if (cat) handleCategoryChange(cat);
    setTitle(lastExpense.title || '');
    setPaidTo(lastExpense.paidTo || '');
    setAmount('');
    setFieldErrors({});
  }

  function handleDebitChange(value) {
    setDrAccount(value);
    setDrTouched(true);
    setDrMissing('');
  }

  function clearErr(key) {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
  }

  async function submit() {
    setError('');
    setNotice('');

    const errs = {};
    const note = title.trim() || budgetCategoryName || 'Office expense';
    if (!budgetCategory) errs.head = 'Choose what this was spent on.';
    if (!(amt > 0)) errs.amount = 'Enter how much was spent.';
    if (!paymentMethod) errs.pay = 'Choose how it was paid.';
    if (sameAccount) {
      errs.accounts = 'The expense account and the account the money leaves cannot be the same. Change one in Accounting view.';
    } else if (!drAccount) {
      errs.accounts = 'This head has no account yet. Pick one in Accounting view, or ask an admin to set it on the head.';
    } else if (!crAccount) {
      errs.accounts = payKind === 'Due'
        ? 'Choose the supplier this is owed to.'
        : payKind === 'Bank'
          ? 'Choose which bank the money left.'
          : payKind === 'Bkash'
            ? 'Choose the bKash account.'
            : 'Choose how this was paid.';
    } else if (accounts.length > 0 && !chartName(accounts, drAccount)) {
      errs.accounts = `"${drAccount}" is not in Chart of Accounts. Pick another account in Accounting view.`;
    } else if (accounts.length > 0 && !chartName(accounts, crAccount)) {
      errs.accounts = `"${crAccount}" is not in Chart of Accounts. Pick another account in Accounting view.`;
    }
    setFieldErrors(errs);
    const firstKey = ['head', 'amount', 'pay', 'accounts'].find((k) => errs[k]);
    if (firstKey) {
      if (firstKey === 'accounts') setShowDebitEdit(true);
      window.setTimeout(() => {
        document.getElementById(`oe-field-${firstKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 30);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: note,
        budgetCategory,
        drAccount,
        crAccount,
        amount,
        reference,
        date,
        paidTo: paidTo.trim(),
        billNo: billNo.trim(),
        paymentMethod,
        paymentRef: paymentRef.trim(),
        attachmentFile,
      };
      const result = isEdit
        ? await updateOfficeExpense(id, payload)
        : await createOfficeExpense(payload);

      if (paymentMethod && crAccount) {
        writeStore(
          LAST_CREDIT_KEY,
          JSON.stringify({ ...readLastCredits(), [paymentMethod]: crAccount })
        );
      }
      if (result?.budgetWarning) window.alert(result.budgetWarning);

      if (isEdit) {
        navigate('/accounts-module/office-expense-list');
        return;
      }

      const savedRef = result?.reference || reference;
      const posted = String(result?.status || '').toLowerCase() === 'approved';
      resetForm();
      setNotice(
        posted
          ? `${savedRef} saved. The journal entry was posted to the ledger automatically.`
          : `${savedRef} saved. It posts to the ledger automatically once an admin approves it.`
      );
      getNextOfficeExpenseCode().then(setReference).catch(() => {});
      refreshAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save office expense');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submit();
  }

  async function handleDelete(item) {
    const itemApproved = String(item.status || '').toLowerCase() === 'approved';
    if (!isAdmin && itemApproved) {
      window.alert('Approved records cannot be deleted by an Accountant.');
      return;
    }
    if (!window.confirm(`Delete "${item.title || item.reference}"? Its journal entry is removed too.`)) return;
    setActingId(item.id);
    try {
      await deleteOfficeExpense(item.id);
      if (String(item.id) === String(id)) {
        navigate('/accounts-module/office-expense');
      }
      refreshAll();
    } catch (err) {
      window.alert(err?.response?.data?.message || err?.message || 'Failed to delete expense.');
    } finally {
      setActingId(null);
    }
  }

  async function handleStatus(item, newStatus) {
    if (!isAdmin) return;
    const verb = newStatus === 'approved' ? 'approve' : 'reject';
    if (!window.confirm(`Are you sure you want to ${verb} "${item.title || item.reference}" for ৳${money(item.amount)}?`)) return;
    setActingId(item.id);
    try {
      await updateOfficeExpenseStatus(item.id, newStatus);
      if (String(item.id) === String(id)) setStatus(newStatus);
      refreshAll();
    } catch (err) {
      window.alert(err?.response?.data?.message || `Failed to ${verb} expense.`);
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="min-h-screen w-full bg-cream font-sans text-left text-slate-800">
      <Topbar />

      <div className="w-full max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        <Breadcrumb
          items={[
            { label: 'Home', to: '/dashboard' },
            { label: 'Accounts Module', to: '/dashboard' },
            { label: 'Office Budget', to: '/accounts-module/office-budget' },
            {
              label: isViewMode
                ? 'View Office Expense'
                : isEdit
                ? 'Edit Office Expense'
                : 'Daily Expense Entry',
            },
          ]}
        />

        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-slate-500">{todayLabel}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              {isViewMode ? 'Office Expense Voucher' : isEdit ? 'Edit Daily Expense' : 'Daily Expense Entry'}
            </h1>
            <p className="text-sm text-slate-500">
              {isViewMode
                ? 'Read-only voucher and accounting record.'
                : 'Say what it was for and how it was paid. The accounts are filled in for you.'}
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            {isViewMode ? (
              <>
                <button type="button" onClick={() => navigate('/accounts-module/office-expense-list')} className={btnOutline}>
                  <ArrowLeft className="size-4" /> Back to list
                </button>
                {(isAdmin || (isAccountant && statusKey !== 'approved')) && (
                  <button type="button" onClick={() => navigate(`/accounts-module/office-expense/${id}`)} className={btnPrimary}>
                    <Pencil className="size-4" /> Edit voucher
                  </button>
                )}
              </>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-forest/15 focus:border-forest"
                  />
                </div>
                {reference && (
                  <span className="inline-flex h-9 items-center rounded-lg border border-stone-200 bg-white px-3 font-mono text-xs font-semibold text-slate-700">
                    {reference}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => (isEdit ? navigate('/accounts-module/office-expense') : resetForm())}
                  className={btnPrimary}
                >
                  <Plus className="size-4" /> New expense
                </button>
              </>
            )}
          </div>
        </header>

        {error && (
          <div role="alert" className="flex items-center gap-3 rounded-xl border border-rose-100 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            <AlertCircle size={18} className="shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
            <Check size={18} className="shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {/* View Mode Layout */}
        {isViewMode ? (
          <>
            <div className={`${cardClass} overflow-hidden`}>
              <div className="bg-stone-50/80 px-6 py-5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs uppercase tracking-wider font-bold text-slate-400">
                    Payment Voucher
                  </span>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    {reference || '—'}
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <div>
                    <div className="text-xs text-slate-400 font-medium">Voucher Date</div>
                    <div className="text-sm font-semibold text-slate-800">{fmtDate(date)}</div>
                  </div>
                  {status && (
                    <div>
                      <div className="text-xs text-slate-400 font-medium">Status</div>
                      <div className="mt-0.5">
                        <StatusBadge status={status} />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-6 border-b border-stone-100 bg-white">
                <div className="bg-stone-50/70 p-4 rounded-xl border border-stone-100">
                  <span className="text-xs text-slate-500 font-medium block">Total Paid</span>
                  <span className="text-2xl font-bold font-mono text-slate-900">৳ {money(amount)}</span>
                  <span className="text-[11px] text-slate-400 block mt-1 truncate" title={words}>
                    {words}
                  </span>
                </div>
                <div className="bg-stone-50/70 p-4 rounded-xl border border-stone-100">
                  <span className="text-xs text-slate-500 font-medium block">Expense Head</span>
                  <span className="text-base font-semibold text-forest block mt-1 truncate">
                    {budgetCategoryName || '—'}
                  </span>
                </div>
                <div className="bg-stone-50/70 p-4 rounded-xl border border-stone-100">
                  <span className="text-xs text-slate-500 font-medium block">Paid Method</span>
                  <span className="text-base font-semibold text-slate-800 block mt-1">
                    {paymentMethod === 'Cheque' ? 'Bank (cheque)' : paymentMethod === 'Bkash' ? 'bKash' : paymentMethod === 'Due' ? 'Due to supplier' : (paymentMethod || 'Cash')}
                  </span>
                  <span className="text-xs text-slate-400 block truncate">{crAccount}</span>
                </div>
                <div className="bg-stone-50/70 p-4 rounded-xl border border-stone-100">
                  <span className="text-xs text-slate-500 font-medium block">Payee Receiver</span>
                  <span className="text-base font-semibold text-slate-800 block mt-1">
                    {paidTo || '-'}
                  </span>
                  {billNo && <span className="text-xs text-slate-400 block">Bill #{billNo}</span>}
                </div>
              </div>

              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Expense Summary
                  </h3>
                  <div className="space-y-3 text-sm">
                    <div>
                      <label className={labelClass}>Description</label>
                      <p className="text-slate-800 font-medium bg-stone-50 p-3 rounded-xl border border-stone-100">
                        {title}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <ViewField label="Bill / Invoice No." value={billNo} mono />
                      <ViewField label="Transaction / Cheque Ref" value={paymentRef} mono />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <ViewField label="Created By" value={addedBy} />
                      <div>
                        <label className={labelClass}>Receipt Document</label>
                        {attachmentUrl ? (
                          <a
                            href={resolveFileUrl(attachmentUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline mt-1"
                          >
                            <Paperclip size={14} /> Open attachment
                          </a>
                        ) : (
                          <p className="text-sm text-slate-400 mt-1">No file attached</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                    Accounting Double-Entry
                  </h3>
                  <LedgerCard drAccount={drAccount} crAccount={crAccount} amount={amount} />
                </div>
              </div>
            </div>

            <ApprovalPanel
              item={{ id, status, title, reference, amount }}
              createdAt={createdAt}
              isNew={false}
              autoApprove={false}
              isAdmin={isAdmin}
              canEdit={isAdmin || (isAccountant && statusKey !== 'approved')}
              acting={actingId === id}
              onEdit={() => navigate(`/accounts-module/office-expense/${id}`)}
              onDelete={() => handleDelete({ id, status, title, reference })}
              onStatus={handleStatus}
            />
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <section className={`${cardClass} space-y-4 p-5`}>
                  <StepTitle
                    n={1}
                    title="What was this for?"
                    hint="Pick a head you use often, or choose one from the list. Then enter the amount."
                  />

                  {frequentCategories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {frequentCategories.map((c) => {
                        const on = String(budgetCategory) === String(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => { handleCategoryChange(String(c.id)); clearErr('head'); }}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                              on
                                ? 'border-forest bg-forest text-white'
                                : 'border-stone-200 bg-white text-slate-700 hover:bg-stone-50'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <Field label="Spent on" required anchor="head" error={fieldErrors.head}>
                    <select
                      value={budgetCategory}
                      onChange={(e) => { handleCategoryChange(e.target.value); clearErr('head'); }}
                      className={inputClass}
                    >
                      <option value="">Choose an expense head</option>
                      {budgetCategories
                        .filter((c) => !c.parentId)
                        .map((top) => (
                          <optgroup key={top.id} label={top.name}>
                            <option value={top.id}>{top.name}</option>
                            {budgetCategories
                              .filter((c) => c.parentId === top.id)
                              .map((sub) => (
                                <option key={sub.id} value={sub.id}>
                                  {sub.name}
                                </option>
                              ))}
                          </optgroup>
                        ))}
                    </select>
                  </Field>

                  <Field label="Amount" required anchor="amount" error={fieldErrors.amount}>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">৳</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => { setAmount(e.target.value); clearErr('amount'); }}
                        placeholder="0.00"
                        className={`${inputClass} h-12 pl-8 text-lg font-semibold tabular-nums text-slate-900`}
                      />
                    </div>
                  </Field>
                  {words && <p className="-mt-2 text-xs text-slate-500">{words}</p>}

                  <Field label="Note" hint="Optional. If you leave this blank, the head name is used.">
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={255}
                      className={inputClass}
                      placeholder={budgetCategoryName || 'For example, lunch for the site crew'}
                    />
                  </Field>

                  {!isEdit && lastExpense && (
                    <button
                      type="button"
                      onClick={repeatLast}
                      className="text-xs font-medium text-forest hover:underline"
                    >
                      Repeat last time: {lastExpense.budgetCategory?.name || 'last expense'}
                      {lastExpense.paymentMethod ? ` · ${lastExpense.paymentMethod === 'Cheque' ? 'Bank' : lastExpense.paymentMethod === 'Bkash' ? 'bKash' : lastExpense.paymentMethod === 'Due' ? 'Due' : lastExpense.paymentMethod}` : ''}
                    </button>
                  )}
                </section>

                {showPayStep && (
                  <section id="oe-field-pay" className={`${cardClass} space-y-4 p-5`}>
                    <StepTitle n={2} title="How was it paid?" hint="Cash, a bank, bKash, or still owed to a supplier. You do not pick debit or credit." />
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {METHODS.map((m) => {
                        const Icon = m.icon;
                        const on = payKind === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => { applyMethod(m.id, accounts, accountDefaults, true); clearErr('pay'); clearErr('accounts'); }}
                            className={`flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium transition-colors ${
                              on
                                ? 'border-forest bg-forest text-white'
                                : 'border-stone-200 bg-white text-slate-700 hover:bg-stone-50'
                            }`}
                          >
                            <Icon className="size-4" />
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                    {fieldErrors.pay && (
                      <p className="flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertCircle size={12} /> {fieldErrors.pay}
                      </p>
                    )}

                    {payKind === 'Bank' && methodAccounts.length > 1 && (
                      <div>
                        <p className={labelClass}>Which bank?</p>
                        <div className="flex flex-wrap gap-1.5">
                          {methodAccounts.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => { methodTouched.current = true; setCrAccount(a.name); clearErr('accounts'); }}
                              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                                crAccount === a.name
                                  ? 'border-forest bg-forest-50 text-forest'
                                  : 'border-stone-200 bg-white text-slate-700 hover:bg-stone-50'
                              }`}
                            >
                              {a.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {payKind === 'Bank' && (
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={byCheque}
                          onChange={(e) => applyMethod(e.target.checked ? 'Cheque' : 'Bank', accounts, accountDefaults, true)}
                          className="size-4 rounded border-stone-300 text-forest focus:ring-forest/30"
                        />
                        Paid by cheque
                      </label>
                    )}

                    {payKind === 'Bkash' && methodAccounts.length > 1 && (
                      <div>
                        <p className={labelClass}>Which bKash account?</p>
                        <div className="flex flex-wrap gap-1.5">
                          {methodAccounts.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => { methodTouched.current = true; setCrAccount(a.name); clearErr('accounts'); }}
                              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                                crAccount === a.name ? 'border-forest bg-forest-50 text-forest' : 'border-stone-200 bg-white text-slate-700'
                              }`}
                            >
                              {a.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {payKind === 'Due' && (
                      <Field label="Owed to">
                        <select
                          value={crAccount}
                          onChange={(e) => { methodTouched.current = true; setCrAccount(e.target.value); clearErr('accounts'); }}
                          className={inputClass}
                        >
                          <option value="">Choose a supplier</option>
                          {methodAccounts.map((a) => (
                            <option key={a.id} value={a.name}>{a.name}</option>
                          ))}
                          {crAccount && !methodAccounts.some((a) => a.name === crAccount) && (
                            <option value={crAccount}>{crAccount}</option>
                          )}
                        </select>
                      </Field>
                    )}

                    {(payKind === 'Bank' || payKind === 'Bkash') && (
                      <Field label={byCheque ? 'Cheque number' : payKind === 'Bkash' ? 'bKash transaction ID' : 'Bank reference'}>
                        <input
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          className={inputClass}
                          placeholder="Optional"
                        />
                      </Field>
                    )}

                    {crAccount && payKind !== 'Due' && (
                      <p className="text-xs text-slate-500">
                        Money leaves {crAccount}
                        {creditIsDefault ? ' (the saved default)' : ''}.
                      </p>
                    )}
                  </section>
                )}

                {showPayStep && !!paymentMethod && (
                  <section className={`${cardClass} p-5`}>
                    <button
                      type="button"
                      onClick={() => setShowExtras((v) => !v)}
                      className="flex w-full items-center justify-between text-left"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">Receipt, bill, who you paid</span>
                        <span className="block text-xs text-slate-500">Optional. Add these when you have them.</span>
                      </span>
                      <ChevronDown size={16} className={`text-slate-400 transition-transform ${showExtras ? 'rotate-180' : ''}`} />
                    </button>
                    {showExtras && (
                      <div className="mt-4 space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <Field label="Paid to">
                            <input value={paidTo} onChange={(e) => setPaidTo(e.target.value)} className={inputClass} placeholder="Person or shop" />
                          </Field>
                          <Field label="Bill number">
                            <input value={billNo} onChange={(e) => setBillNo(e.target.value)} className={inputClass} placeholder="Optional" />
                          </Field>
                        </div>
                        <div>
                          <label className={labelClass}>Receipt photo</label>
                          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-stone-300 px-4 py-3 hover:border-forest hover:bg-forest-50/60">
                            <Paperclip size={18} className="shrink-0 text-slate-400" />
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-slate-700">
                                {attachmentFile ? 'Replace photo or file' : 'Attach a photo or PDF'}
                              </span>
                              <span className="block text-[11px] text-slate-400">JPG, PNG or PDF</span>
                            </span>
                            <input
                              key={fileKey}
                              type="file"
                              accept="image/*,.pdf"
                              onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                              className="hidden"
                            />
                          </label>
                          {receiptPreview && (
                            <img src={receiptPreview} alt="Receipt" className="mt-3 h-24 w-auto rounded-lg border border-stone-200 object-cover" />
                          )}
                          {attachmentFile && !receiptPreview && (
                            <p className="mt-2 truncate text-xs text-slate-600">{attachmentFile.name}</p>
                          )}
                          {attachmentUrl && !attachmentFile && (
                            <a href={resolveFileUrl(attachmentUrl)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-forest hover:underline">
                              View the file already saved
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500">This expense</p>
                    <p className="text-lg font-semibold tabular-nums leading-tight text-slate-900">৳ {amt > 0 ? money(amt) : '0.00'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {isEdit ? (
                      <button type="button" onClick={() => navigate('/accounts-module/office-expense-list')} className={btnOutline}>
                        Cancel
                      </button>
                    ) : (
                      <button type="button" onClick={resetForm} className={btnOutline}>
                        <RotateCcw size={14} /> Clear
                      </button>
                    )}
                    <button type="submit" disabled={submitting} className={`${btnPrimary} px-5`}>
                      {submitting ? 'Saving...' : isEdit ? 'Update expense' : 'Save and add another'}
                    </button>
                  </div>
                </div>
              </div>

              <aside className="space-y-4 lg:sticky lg:top-4 lg:col-span-5">
                <section className={`${cardClass} space-y-3 p-5`}>
                  <h2 className="text-sm font-semibold text-slate-900">This entry</h2>
                  <dl className="space-y-2 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-500">Spent on</dt>
                      <dd className="text-right font-medium text-slate-900">{budgetCategoryName || '—'}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-500">{payKind === 'Due' ? 'Still unpaid' : 'Money goes out of'}</dt>
                      <dd className="max-w-[60%] text-right font-medium text-slate-900">{leavesLabel || '—'}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-3 border-t border-stone-100 pt-2">
                      <dt className="text-slate-500">Amount</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">৳ {amt > 0 ? money(amt) : '0.00'}</dd>
                    </div>
                  </dl>
                  {title.trim() && <p className="text-xs text-slate-500">{title.trim()}</p>}
                  <BudgetMeter info={budgetInfo} amount={amt} />

                  <div id="oe-field-accounts" className="border-t border-stone-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowDebitEdit((v) => !v)}
                      className="flex w-full items-center justify-between text-left"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <SlidersHorizontal size={13} /> Accounting view
                      </span>
                      <ChevronDown size={14} className={`text-slate-400 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                    </button>
                    {!showAdvanced && entryReady && (
                      <p className="mt-2 text-xs text-slate-500">
                        {drAccount} is charged. {payKind === 'Due' ? 'Owed on' : 'Paid from'} {crAccount}.
                      </p>
                    )}
                    {(drProblem || crProblem || fieldErrors.accounts) && (
                      <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200/70 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        <AlertCircle size={14} className="mt-0.5 shrink-0" />
                        <p>
                          {fieldErrors.accounts || (drProblem
                            ? (drMissing
                              ? `The account saved for this head ("${drMissing}") is not in Chart of Accounts.`
                              : 'This head has no account yet.')
                            : 'The payment account could not be chosen on its own.')}
                          {isAdmin && drProblem && (
                            <>
                              {' '}Set it once in{' '}
                              <Link to="/accounts-module/budget-categories" className="font-semibold underline">Budget Categories</Link>.
                            </>
                          )}
                        </p>
                      </div>
                    )}
                    {showAdvanced && (
                      <div className="mt-3 space-y-3">
                        <JournalTable drAccount={drAccount} crAccount={crAccount} amount={amt} />
                        <p className="text-[11px] text-slate-400">
                          {autoApprove
                            ? 'Saving posts this to the ledger.'
                            : 'An admin approves it, then it posts to the ledger. The two sides stay equal.'}
                        </p>
                        <Field label="Expense account">
                          <select
                            value={drAccount}
                            onChange={(e) => { handleDebitChange(e.target.value); clearErr('accounts'); }}
                            className={inputClass}
                          >
                            <option value="">Choose account</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.name}>{a.name}</option>
                            ))}
                          </select>
                        </Field>
                        <div>
                          <div className="flex items-center justify-between">
                            <label className={labelClass}>Paid from account</label>
                            {filteredByMethod && (
                              <button
                                type="button"
                                onClick={() => setShowAllCredit((v) => !v)}
                                className="mb-1.5 text-[11px] font-medium text-forest hover:underline"
                              >
                                {showAllCredit ? 'Matching accounts' : 'All accounts'}
                              </button>
                            )}
                          </div>
                          <select
                            value={crAccount}
                            onChange={(e) => { methodTouched.current = true; setCrAccount(e.target.value); clearErr('accounts'); }}
                            className={inputClass}
                          >
                            <option value="">Choose account</option>
                            {creditOptions.map((a) => (
                              <option key={a.id} value={a.name}>{a.name}</option>
                            ))}
                            {crAccount && !creditOptions.some((a) => a.name === crAccount) && (
                              <option value={crAccount}>{crAccount}</option>
                            )}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <section className={`${cardClass} p-5`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">Spent today</p>
                      <p className="text-xl font-semibold tabular-nums text-slate-900">
                        {summary ? `৳${money0(summary.today.total)}` : '—'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {summary?.today?.count ? `${summary.today.count} saved today` : 'Nothing saved today yet'}
                        {summary ? ` · ৳${money0(summary.month.total)} this month` : ''}
                      </p>
                    </div>
                    <div className="inline-flex rounded-full bg-stone-100 p-1 text-[11px] font-medium">
                      {['week', 'month'].map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setChartRange(key)}
                          className={`rounded-full px-2.5 py-1 ${chartRange === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
                        >
                          {key === 'week' ? 'This week' : 'This month'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 h-36">
                    {spendSeries.length === 0 ? (
                      <p className="flex h-full items-center justify-center text-xs text-slate-400">No spending in this period yet.</p>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={spendSeries} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                          <XAxis type="number" hide />
                          <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 11, fill: '#475160' }} />
                          <Tooltip formatter={(value) => [`৳${money0(value)}`, 'Spent']} />
                          <Bar dataKey="total" fill="#0d5965" radius={[0, 4, 4, 0]} barSize={12} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </section>

                <section className={`${cardClass} p-5`}>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Today</h2>
                    <Link to="/accounts-module/office-expense-list" className="text-xs font-semibold text-forest hover:underline">
                      Full list
                    </Link>
                  </div>
                  {recentRows.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">Nothing entered today.</p>
                  ) : (
                    <ul className="divide-y divide-stone-100">
                      {recentRows.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/accounts-module/office-expense/${r.id}?mode=view`)}
                            className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-stone-50"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-slate-800">{r.budgetCategory?.name || r.title || 'Expense'}</span>
                              <span className="block truncate text-[11px] text-slate-400">{r.paymentMethod || 'Cash'} · {r.paidTo || r.title || '—'}</span>
                            </span>
                            <span className="shrink-0 text-right">
                              <span className="block text-sm font-semibold tabular-nums text-slate-900">৳{money0(r.amount)}</span>
                              <StatusBadge status={r.status} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ---------- UI Components ----------

function StatusBadge({ status }) {
  const key = String(status || '').toLowerCase();
  const conf = STATUS[key] || STATUS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium border ${conf.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${conf.dot}`} />
      {conf.label}
    </span>
  );
}

function JournalTable({ drAccount, crAccount, amount }) {
  return (
    <div className="rounded-xl border border-stone-200 overflow-hidden text-xs">
      <table className="w-full text-left">
        <thead>
          <tr className="bg-stone-50 text-[11px] font-semibold text-slate-500">
            <th className="py-2 px-3">Account Head</th>
            <th className="py-2 px-3 text-right">Debit (৳)</th>
            <th className="py-2 px-3 text-right">Credit (৳)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 text-slate-800">
          <tr>
            <td className="py-2.5 px-3 truncate max-w-[200px]">{drAccount || 'Debit account not selected'}</td>
            <td className="py-2.5 px-3 text-right font-mono">{amount > 0 ? money0(amount) : '-'}</td>
            <td className="py-2.5 px-3 text-right font-mono text-slate-400">-</td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 truncate max-w-[200px] pl-6">{crAccount || 'Credit account not selected'}</td>
            <td className="py-2.5 px-3 text-right font-mono text-slate-400">-</td>
            <td className="py-2.5 px-3 text-right font-mono">{amount > 0 ? money0(amount) : '-'}</td>
          </tr>
          <tr className="bg-stone-50 font-semibold">
            <td className="py-2.5 px-3">Total</td>
            <td className="py-2.5 px-3 text-right font-mono">{amount > 0 ? money0(amount) : '-'}</td>
            <td className="py-2.5 px-3 text-right font-mono">{amount > 0 ? money0(amount) : '-'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// Approval stepper + quick actions. There is no manual "post" step: approval
// posts the journal entry on the server.
function ApprovalPanel({
  item,
  createdAt,
  isNew,
  autoApprove,
  isAdmin,
  canEdit,
  acting,
  onEdit,
  onDelete,
  onStatus,
  compact,
}) {
  const s = String(item.status || '').toLowerCase();

  let states;
  if (isNew) states = ['current', 'todo', 'todo', 'todo'];
  else if (s === 'approved') states = ['done', 'done', 'done', 'done'];
  else if (s === 'rejected') states = ['done', 'rejected', 'todo', 'todo'];
  else states = ['done', 'current', 'todo', 'todo'];

  const steps = [
    { label: 'Entry Created', sub: isNew ? 'When you save' : fmtDateTime(createdAt) },
    {
      label: s === 'rejected' ? 'Rejected' : 'Pending Approval',
      sub: isNew && autoApprove ? 'Skipped for admin' : s === 'rejected' ? 'Not posted' : 'Admin review',
    },
    { label: 'Posted', sub: 'Journal entry' },
    { label: 'Ledger Updated', sub: 'Reports pick it up' },
  ];

  const dotClass = {
    done: 'bg-emerald-500 text-white',
    current: 'bg-lime-200 text-forest',
    rejected: 'bg-rose-500 text-white',
    todo: 'bg-slate-200 text-slate-400',
  };

  const hasId = !!item.id && !isNew;
  const pending = s === 'pending';

  return (
    <div className={`${cardClass} p-5 space-y-4`}>
      <h2 className="text-sm font-semibold text-slate-900">Approval Workflow</h2>

      <div className="flex items-start">
        {steps.map((step, i) => (
          <div key={step.label} className="flex-1 min-w-0 relative">
            {i > 0 && (
              <div
                className={`absolute top-3.5 right-1/2 w-full h-0.5 ${
                  states[i] === 'todo' ? 'bg-slate-200' : states[i] === 'rejected' ? 'bg-rose-300' : 'bg-emerald-300'
                }`}
              />
            )}
            <div className="relative flex flex-col items-center text-center px-1">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center z-10 ${dotClass[states[i]]}`}>
                {states[i] === 'done' ? (
                  <Check size={14} strokeWidth={3} />
                ) : states[i] === 'rejected' ? (
                  <XCircle size={14} />
                ) : states[i] === 'current' ? (
                  <Clock size={14} />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                )}
              </div>
              <p className="mt-1.5 text-[11px] font-semibold text-slate-800 leading-tight">{step.label}</p>
              <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{step.sub}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-stone-100 pt-3">
        <h3 className="text-sm font-bold text-slate-900 mb-2">Quick Actions</h3>
        {!hasId ? (
          <p className="text-xs text-slate-500">Actions appear here once the expense is saved.</p>
        ) : (
          <div className={`grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {isAdmin && pending ? (
              <button
                type="button"
                disabled={acting}
                onClick={() => onStatus(item, 'approved')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-forest hover:bg-forest-900 disabled:opacity-50 transition"
              >
                <Check size={14} /> Approve
              </button>
            ) : (
              <span className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 bg-stone-50 border border-stone-200">
                <Lock size={13} /> {s === 'approved' ? 'Posted' : s === 'rejected' ? 'Rejected' : 'Awaiting admin'}
              </span>
            )}
            <button
              type="button"
              disabled={!canEdit}
              onClick={onEdit}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-stone-200 hover:bg-stone-50 disabled:opacity-40 transition"
            >
              <Pencil size={13} /> Edit
            </button>
            <button
              type="button"
              disabled={!canEdit || acting}
              onClick={onDelete}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-stone-200 hover:bg-stone-50 disabled:opacity-40 transition"
            >
              <Trash2 size={13} /> Delete
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-stone-200 hover:bg-stone-50 transition"
            >
              <Printer size={13} /> Print
            </button>
          </div>
        )}
        {hasId && isAdmin && pending && (
          <button
            type="button"
            disabled={acting}
            onClick={() => onStatus(item, 'rejected')}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
          >
            <XCircle size={13} /> Reject this expense
          </button>
        )}
      </div>
    </div>
  );
}

function LedgerCard({ drAccount, crAccount, amount, children }) {
  return (
    <div className="bg-stone-50/90 rounded-xl p-3.5 border border-stone-200/80 font-mono text-xs space-y-2">
      <div className="flex items-center justify-between pb-1.5 border-b border-stone-200/60">
        <span className="text-slate-400 font-bold">TYPE / ACCOUNT</span>
        <span className="text-slate-400 font-bold">AMOUNT</span>
      </div>
      <div className="flex items-center justify-between text-slate-800">
        <div className="flex items-center gap-2 truncate">
          <span className="font-bold text-amber-700 bg-amber-50 px-1 rounded">Dr</span>
          <span className="truncate">{drAccount || 'Debit Account not selected'}</span>
        </div>
        <span className="font-bold text-slate-900 shrink-0 ml-2">৳ {money(amount)}</span>
      </div>
      <div className="flex items-center justify-between text-slate-800">
        <div className="flex items-center gap-2 truncate pl-2">
          <span className="font-bold text-emerald-700 bg-emerald-50 px-1 rounded">Cr</span>
          <span className="truncate">{crAccount || 'Credit Account not selected'}</span>
        </div>
        <span className="font-bold text-slate-900 shrink-0 ml-2">৳ {money(amount)}</span>
      </div>
      {children}
    </div>
  );
}

function BudgetMeter({ info, amount }) {
  if (!info) return null;

  if (!info.hasBudget || !(info.allocated > 0)) {
    return (
      <div className="p-3 bg-stone-50 border border-stone-200/70 rounded-xl text-xs text-slate-500 flex items-center gap-2">
        <HelpCircle size={15} className="text-slate-400 shrink-0" />
        <span>No budget cap set for this category in this month.</span>
      </div>
    );
  }

  const { allocated, spent } = info;
  const after = spent + amount;
  const over = after > allocated;
  const spentPct = Math.min(100, (spent / allocated) * 100);
  const thisPct = Math.max(0, Math.min(100 - spentPct, (amount / allocated) * 100));
  const monthLabel = new Date(info.year, info.month - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="bg-stone-50 border border-stone-200/80 rounded-xl p-3.5 space-y-2">
      <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
        <span className="flex items-center gap-1.5">
          <TrendingUp size={14} className="text-forest" />
          Budget Status ({monthLabel})
        </span>
        <span className={over ? 'text-rose-600' : 'text-slate-600'}>
          {over
            ? `Exceeds by ৳${money0(after - allocated)}`
            : `৳${money0(allocated - after)} remaining`}
        </span>
      </div>

      <div className="h-2 rounded-full bg-slate-200 overflow-hidden flex">
        <div className="bg-slate-400" style={{ width: `${spentPct}%` }} />
        <div
          className={over ? 'bg-rose-500 animate-pulse' : 'bg-forest'}
          style={{ width: `${thisPct}%` }}
        />
      </div>

      <div className="flex justify-between text-[11px] text-slate-500">
        <span>Spent: ৳{money0(spent)}</span>
        <span>Allocated: ৳{money0(allocated)}</span>
      </div>

      {info.budgetStatus && info.budgetStatus !== 'Approved' && (
        <p className="text-[11px] text-amber-700 font-medium">
          Note: This month's budget is {String(info.budgetStatus).toLowerCase()}, pending final
          approval.
        </p>
      )}
    </div>
  );
}

function Field({ label, required, error, anchor, hint, children }) {
  return (
    <div id={anchor ? `oe-field-${anchor}` : undefined}>
      <label className={labelClass}>
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
      {error && (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600">
          <AlertCircle size={12} className="shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}

function StepTitle({ n, title, hint, right }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-forest text-[11px] font-semibold text-lime-200">
          {n}
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

function ViewField({ label, value, mono, capitalize }) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      <p
        className={`text-sm text-slate-800 ${mono ? 'font-mono' : ''} ${
          capitalize ? 'capitalize' : ''
        }`}
      >
        {value || '-'}
      </p>
    </div>
  );
}