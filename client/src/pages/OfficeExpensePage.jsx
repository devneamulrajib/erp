import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Pencil,
  Paperclip,
  Check,
  AlertCircle,
  X,
  Receipt,
  FileText,
  ArrowLeft,
  HelpCircle,
  TrendingUp,
  Plus,
  Eye,
  Trash2,
  Printer,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Lock,
  RotateCcw,
  ChevronDown,
  SlidersHorizontal,
  Wallet,
  Landmark,
  BookOpen,
} from 'lucide-react';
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
  { id: 'Cash', label: 'Cash' },
  { id: 'Bank', label: 'Bank Transfer' },
  { id: 'Cheque', label: 'Cheque' },
];

const LAST_METHOD_KEY = 'officeExpense:lastMethod';
const LAST_CREDIT_KEY = 'officeExpense:lastCreditByMethod';
const LIST_PREVIEW_ROWS = 10;

const inputClass =
  'w-full bg-white border border-stone-200 rounded-lg px-3 h-10 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-forest/15 focus:border-forest transition-colors';
const labelClass = 'block text-xs font-medium text-slate-600 mb-1.5';
const cardClass = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const btnPrimary =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-forest px-3.5 text-sm font-medium text-white transition-colors hover:bg-forest-900 disabled:opacity-60';
const filterInput =
  'h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-forest/15 focus:border-forest';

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

function accountsForMethod(method, accounts) {
  if (!method) return accounts;
  const pattern = method === 'Cash' ? /cash/i : /bank/i;
  return accounts.filter((a) => pattern.test(a.name || ''));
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
  const [drSource, setDrSource] = useState(''); // '' | 'default' | 'history' | 'manual'
  const [showDebitEdit, setShowDebitEdit] = useState(false);
  const [drMissing, setDrMissing] = useState(''); // default/last debit name that is not in Chart of Accounts
  const [showAllCredit, setShowAllCredit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [budgetInfo, setBudgetInfo] = useState(null);
  const [fileKey, setFileKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actingId, setActingId] = useState(null);

  // Side panels: today's entries, summary tiles, daily list
  const [todayRows, setTodayRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [listRows, setListRows] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listFrom, setListFrom] = useState(todayStr());
  const [listTo, setListTo] = useState(todayStr());
  const [listCategory, setListCategory] = useState('');
  const [listStatus, setListStatus] = useState('all');
  const [listSearch, setListSearch] = useState('');

  const methodInitialised = useRef(false);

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

  useEffect(() => {
    if (isViewMode) return;
    getOfficeExpenses().then((rows) => {
      const map = {};
      (Array.isArray(rows) ? rows : []).forEach((r) => {
        if (r.drAccount && r.budgetCategoryId && !map[r.budgetCategoryId]) {
          map[r.budgetCategoryId] = r.drAccount;
        }
      });
      setLastDrByCategory(map);
    }).catch(() => {});
  }, [isViewMode]);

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
      setPaymentRef(e.paymentRef || '');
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

  const loadList = useCallback(async () => {
    setListLoading(true);
    try {
      const rows = await getOfficeExpenses({ from: listFrom || undefined, to: listTo || undefined });
      setListRows(Array.isArray(rows) ? rows : []);
    } catch {
      setListRows([]);
    } finally {
      setListLoading(false);
    }
  }, [listFrom, listTo]);

  useEffect(() => {
    loadSideData();
  }, [loadSideData]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const refreshAll = useCallback(() => {
    loadSideData();
    loadList();
  }, [loadSideData, loadList]);

  // ----- credit / debit defaults -----

  // Credit account: saved default for the channel -> last used -> first match
  function applyMethod(method, accountList, defs = accountDefaults) {
    setPaymentMethod(method);
    writeStore(LAST_METHOD_KEY, method);
    if (method === 'Cash') setPaymentRef('');

    const saved = defaultCreditFor(method, defs);
    const fromDefault = chartName(accountList, saved);
    const options = accountsForMethod(method, accountList);
    const remembered = chartName(options, readLastCredits()[method]);
    const fromHistory = remembered;
    const pick = fromDefault || fromHistory || options[0]?.name;
    if (pick) setCrAccount(pick);
  }

  useEffect(() => {
    if (isEdit || methodInitialised.current || accounts.length === 0 || !defaultsLoaded) return;
    methodInitialised.current = true;
    const saved = readStore(LAST_METHOD_KEY, 'Cash');
    const valid = METHODS.some((m) => m.id === saved) ? saved : 'Cash';
    applyMethod(valid, accounts, accountDefaults);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, defaultsLoaded, isEdit]);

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
      setDrSource('default');
      setDrMissing('');
    } else if (sameNameOk) {
      setDrAccount(sameNameOk);
      setDrSource('name');
      setDrMissing(fromDefault || '');
    } else if (historyOk) {
      setDrAccount(historyOk);
      setDrSource('history');
      setDrMissing(fromDefault || '');
    } else {
      setDrAccount('');
      setDrSource('');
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
  const creditLabel =
    paymentMethod === 'Cash'
      ? 'Cash Ledger'
      : paymentMethod === 'Cheque'
      ? 'Bank Cheque Account'
      : 'Bank Account';

  const amt = Number(amount) || 0;
  const words = amountInWords(amt);
  const budgetCategoryName =
    budgetCategories.find((c) => String(c.id) === String(budgetCategory))?.name || '-';
  const sameAccount = !!drAccount && drAccount === crAccount;
  const entryReady = !!drAccount && !!crAccount && !sameAccount && amt > 0;
  const needsRef = paymentMethod === 'Bank' || paymentMethod === 'Cheque';
  const creditIsDefault =
    !!crAccount && crAccount === defaultCreditFor(paymentMethod, accountDefaults);
  const statusKey = String(status || '').toLowerCase();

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

  const recentRows = useMemo(() => todayRows.slice(0, 5), [todayRows]);

  const listCategoryOptions = useMemo(() => {
    const set = new Set();
    listRows.forEach((r) => {
      if (r.budgetCategory?.name) set.add(r.budgetCategory.name);
    });
    return Array.from(set).sort();
  }, [listRows]);

  const filteredList = useMemo(() => {
    const term = listSearch.trim().toLowerCase();
    return listRows.filter((r) => {
      if (listCategory && r.budgetCategory?.name !== listCategory) return false;
      if (listStatus !== 'all' && String(r.status || '').toLowerCase() !== listStatus) return false;
      if (!term) return true;
      return `${r.reference || ''} ${r.title || ''} ${r.paidTo || ''} ${r.budgetCategory?.name || ''}`
        .toLowerCase()
        .includes(term);
    });
  }, [listRows, listCategory, listStatus, listSearch]);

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
    setDrSource('');
    setDrMissing('');
    setDrTouched(false);
    setShowDebitEdit(false);
    setFieldErrors({});
  }

  function handleCategoryChange(value) {
    setBudgetCategory(value);
    if (!isEdit) {
      // New category -> let its default debit account take over
      setDrAccount('');
      setDrSource('');
      setDrMissing('');
      setDrTouched(false);
    }
  }

  function handleDebitChange(value) {
    setDrAccount(value);
    setDrTouched(true);
    setDrSource('manual');
    setDrMissing('');
  }

  function clearErr(key) {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
  }

  async function submit() {
    setError('');
    setNotice('');

    const errs = {};
    if (!budgetCategory) errs.head = 'Choose an expense head.';
    if (!title.trim()) errs.title = 'Write a short description.';
    if (!(amt > 0)) errs.amount = 'Enter an amount greater than 0.';
    if (sameAccount) {
      errs.accounts = 'Debit and credit accounts must be different. Change one in Advanced.';
    } else if (!drAccount) {
      errs.accounts = 'Choose a debit account in Advanced. This head has none that is in Chart of Accounts.';
    } else if (!crAccount) {
      errs.accounts = 'Choose the account the money is paid from in Advanced.';
    } else if (accounts.length > 0 && !chartName(accounts, drAccount)) {
      errs.accounts = `Debit account "${drAccount}" is not in Chart of Accounts. Choose one in Advanced.`;
    } else if (accounts.length > 0 && !chartName(accounts, crAccount)) {
      errs.accounts = `Credit account "${crAccount}" is not in Chart of Accounts. Choose one in Advanced.`;
    }
    setFieldErrors(errs);
    const firstKey = ['head', 'title', 'amount', 'accounts'].find((k) => errs[k]);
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
        title: title.trim(),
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

  const canEditRow = (item) => {
    const approved = String(item.status || '').toLowerCase() === 'approved';
    return isAdmin || (!approved && isAccountant);
  };

  function renderRowActions(r) {
    return (
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          title="View"
          onClick={() => navigate(`/accounts-module/office-expense/${r.id}?mode=view`)}
          className="flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-stone-100 hover:text-slate-900"
        >
          <Eye size={15} />
        </button>
        {canEditRow(r) ? (
          <>
            <button
              type="button"
              title="Edit"
              onClick={() => navigate(`/accounts-module/office-expense/${r.id}`)}
              className="flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-forest-50 hover:text-forest"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              title="Delete"
              disabled={actingId === r.id}
              onClick={() => handleDelete(r)}
              className="flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
            >
              <Trash2 size={15} />
            </button>
          </>
        ) : (
          <span
            title="Posted records cannot be changed by an Accountant"
            className="flex size-8 cursor-not-allowed items-center justify-center rounded-lg text-slate-300"
          >
            <Lock size={14} />
          </span>
        )}
      </div>
    );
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
                : 'Pick the head, enter the amount and save. Debit and credit fill in automatically.'}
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
                    {budgetCategoryName}
                  </span>
                </div>
                <div className="bg-stone-50/70 p-4 rounded-xl border border-stone-100">
                  <span className="text-xs text-slate-500 font-medium block">Paid Method</span>
                  <span className="text-base font-semibold text-slate-800 block mt-1">
                    {paymentMethod || 'Cash'}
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
          <>
            {/* Today at a glance */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <KpiCard
                icon={<FileText className="size-[18px]" />}
                label="Spent today"
                value={summary ? `৳ ${money0(summary.today.total)}` : '—'}
                hint={summary?.today?.count != null ? `${summary.today.count} entries` : ''}
              />
              <KpiCard
                icon={<TrendingUp className="size-[18px]" />}
                label="This month"
                value={summary ? `৳ ${money0(summary.month.total)}` : '—'}
              />
              <KpiCard
                icon={<Clock className="size-[18px]" />}
                label="Pending approval"
                value={summary ? `৳ ${money0(summary.pending.total)}` : '—'}
                hint={summary?.pending?.count != null ? `${summary.pending.count} waiting` : ''}
              />
            </div>

            {/* Entry form + today's panels */}
            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT: entry form in simple steps */}
                <div className="lg:col-span-7 space-y-4">
                  <section className={`${cardClass} p-5 sm:p-6 space-y-4`}>
                    <StepTitle n={1} title="What is this expense for?" hint="Choose the expense head. The accounts fill in by themselves." />
                    <Field label="Expense Head" required anchor="head" error={fieldErrors.head}>
                      <select
                        value={budgetCategory}
                        onChange={(e) => { handleCategoryChange(e.target.value); clearErr('head'); }}
                        className={inputClass}
                      >
                        <option value="">Select expense head</option>
                        {budgetCategories
                          .filter((c) => !c.parentId)
                          .map((top) => (
                            <optgroup key={top.id} label={top.name}>
                              <option value={top.id}>{top.name}</option>
                              {budgetCategories
                                .filter((c) => c.parentId === top.id)
                                .map((sub) => (
                                  <option key={sub.id} value={sub.id}>
                                    — {sub.name}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                      </select>
                    </Field>
                    <Field label="Description" required anchor="title" error={fieldErrors.title}>
                      <textarea
                        value={title}
                        onChange={(e) => { setTitle(e.target.value); clearErr('title'); }}
                        maxLength={255}
                        rows={3}
                        className={`${inputClass} h-auto py-2.5 resize-none`}
                        placeholder="e.g. Monthly electricity bill for head office"
                      />
                    </Field>
                  </section>

                  <section className={`${cardClass} p-5 sm:p-6 space-y-4`}>
                    <StepTitle n={2} title="How much, and how was it paid?" />
                    <Field label="Amount (৳)" required anchor="amount" error={fieldErrors.amount}>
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
                    {words && (
                      <p className="-mt-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-600">In words:</span> {words}
                      </p>
                    )}

                    <Field label="Payment method" required>
                      <div className="grid grid-cols-3 gap-2">
                        {METHODS.map((m) => {
                          const Icon = m.id === 'Cash' ? Wallet : m.id === 'Bank' ? Landmark : BookOpen;
                          const on = paymentMethod === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => applyMethod(m.id, accounts)}
                              className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                                on
                                  ? 'border-forest bg-forest text-white'
                                  : 'border-stone-200 bg-white text-slate-700 hover:bg-stone-50'
                              }`}
                            >
                              <Icon className="size-4" /> {m.id === 'Bank' ? 'Bank' : m.label}
                            </button>
                          );
                        })}
                      </div>
                    </Field>

                    {needsRef && (
                      <Field label={paymentMethod === 'Cheque' ? 'Cheque leaf number' : 'Transaction ref / ID'}>
                        <input
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          className={inputClass}
                          placeholder={paymentMethod === 'Cheque' ? 'e.g. CQ-9920141' : 'Bank txn ID'}
                        />
                      </Field>
                    )}

                    <BudgetMeter info={budgetInfo} amount={amt} />
                  </section>

                  <section className={`${cardClass} p-5 sm:p-6 space-y-4`}>
                    <StepTitle n={3} title="Details" hint="Optional, but helps when someone checks the voucher later." />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Paid to (vendor)">
                        <input
                          value={paidTo}
                          onChange={(e) => setPaidTo(e.target.value)}
                          className={inputClass}
                          placeholder="Vendor, contractor, or person"
                        />
                      </Field>
                      <Field label="Bill / invoice no.">
                        <input
                          value={billNo}
                          onChange={(e) => setBillNo(e.target.value)}
                          className={inputClass}
                          placeholder="e.g. INV-2026-081"
                        />
                      </Field>
                    </div>

                    <div>
                      <label className={labelClass}>Receipt / bill</label>
                      <label className="flex items-center gap-3 rounded-lg border border-dashed border-stone-300 px-4 py-3 cursor-pointer transition-colors hover:border-forest hover:bg-forest-50/60">
                        <Paperclip size={18} className="shrink-0 text-slate-400" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-700">
                            {attachmentFile ? 'Replace file' : 'Upload receipt or bill'}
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
                      {attachmentFile && (
                        <span className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-slate-700">
                          <FileText size={12} className="shrink-0 text-forest" />
                          <span className="truncate">{attachmentFile.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachmentFile(null);
                              setFileKey((k) => k + 1);
                            }}
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X size={13} />
                          </button>
                        </span>
                      )}
                      {attachmentUrl && !attachmentFile && (
                        <a
                          href={resolveFileUrl(attachmentUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-block text-xs font-semibold text-forest hover:underline"
                        >
                          View existing file
                        </a>
                      )}
                    </div>
                  </section>

                  {/* Accounts: automatic, with an Advanced box to change them */}
                  <section id="oe-field-accounts" className={`${cardClass} p-5 sm:p-6 space-y-4`}>
                    <StepTitle
                      n={4}
                      title="Where it is posted"
                      hint="Debit comes from the expense head, credit from the payment method."
                      right={
                        <button
                          type="button"
                          onClick={() => setShowDebitEdit((v) => !v)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-stone-50"
                        >
                          <SlidersHorizontal size={13} /> Advanced
                          <ChevronDown size={13} className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                        </button>
                      }
                    />

                    {drAccount && crAccount ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                        <div className="rounded-lg bg-stone-50 px-3.5 py-2.5 min-w-0">
                          <p className="text-[11px] font-medium text-slate-500">Debit (expense)</p>
                          <p className="truncate font-medium text-slate-800">{drAccount}</p>
                        </div>
                        <div className="rounded-lg bg-stone-50 px-3.5 py-2.5 min-w-0">
                          <p className="text-[11px] font-medium text-slate-500">Credit (paid from)</p>
                          <p className="truncate font-medium text-slate-800">{crAccount}</p>
                        </div>
                      </div>
                    ) : (
                      !drProblem && !crProblem && (
                        <p className="text-sm text-slate-500">Pick an expense head and the accounts will show here.</p>
                      )
                    )}

                    {drProblem && (
                      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200/70 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        <p>
                          {drMissing
                            ? `This head's debit account "${drMissing}" is not in Chart of Accounts.`
                            : 'This head has no debit account yet.'}{' '}
                          Choose one below for now.
                          {isAdmin ? (
                            <>
                              {' '}To fix it once for all, set it in{' '}
                              <Link to="/accounts-module/budget-categories" className="font-semibold underline">Budget Categories</Link>.
                            </>
                          ) : (
                            ' Ask an admin to set it once in Budget Categories.'
                          )}
                        </p>
                      </div>
                    )}
                    {crProblem && (
                      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200/70 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        <p>
                          No {paymentMethod.toLowerCase()} account is set as the default. Choose one below
                          {isAdmin ? ', or set it in Budget Categories under Default payment accounts.' : '. Ask an admin to set the default.'}
                        </p>
                      </div>
                    )}
                    {fieldErrors.accounts && (
                      <p className="flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertCircle size={12} className="shrink-0" /> {fieldErrors.accounts}
                      </p>
                    )}
                    {drSource === 'default' && drAccount && !showAdvanced && (
                      <p className="text-xs text-slate-400">Debit taken from the head's default account.</p>
                    )}
                    {drSource === 'name' && drAccount && !showAdvanced && (
                      <p className="text-xs text-slate-400">Debit taken from the account named like the head.</p>
                    )}
                    {drSource === 'history' && drAccount && !showAdvanced && (
                      <p className="text-xs text-slate-400">Debit taken from your last expense in this head.</p>
                    )}

                    {showAdvanced && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-stone-200/80 bg-stone-50/60 p-4">
                        <Field label="Debit account (expense, charge to)">
                          <select
                            value={drAccount}
                            onChange={(e) => { handleDebitChange(e.target.value); clearErr('accounts'); }}
                            className={inputClass}
                          >
                            <option value="">Select expense account</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.name}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <div>
                          <div className="flex items-center justify-between">
                            <label className={labelClass}>{creditLabel} (paid from)</label>
                            {filteredByMethod && (
                              <button
                                type="button"
                                onClick={() => setShowAllCredit((v) => !v)}
                                className="text-[11px] font-medium text-forest hover:underline mb-1.5"
                              >
                                {showAllCredit ? 'Filter by method' : 'Show all accounts'}
                              </button>
                            )}
                          </div>
                          <select
                            value={crAccount}
                            onChange={(e) => { setCrAccount(e.target.value); clearErr('accounts'); }}
                            className={inputClass}
                          >
                            <option value="">Select account</option>
                            {creditOptions.map((a) => (
                              <option key={a.id} value={a.name}>
                                {a.name}
                              </option>
                            ))}
                            {crAccount && !creditOptions.some((a) => a.name === crAccount) && (
                              <option value={crAccount}>{crAccount}</option>
                            )}
                          </select>
                          {creditIsDefault && (
                            <p className="mt-1 text-[11px] font-medium text-forest">
                              Default {paymentMethod.toLowerCase()} account.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Action bar */}
                  <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/95 px-4 py-3 shadow-[0_6px_20px_rgba(16,24,40,0.08)] backdrop-blur">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-500">Total</p>
                      <p className="text-lg font-semibold tabular-nums leading-tight text-slate-900">৳ {amt > 0 ? money(amt) : '0.00'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isEdit ? (
                        <button type="button" onClick={() => navigate('/accounts-module/office-expense-list')} className={btnOutline}>
                          Cancel
                        </button>
                      ) : (
                        <button type="button" onClick={resetForm} className={btnOutline}>
                          <RotateCcw size={14} /> Reset
                        </button>
                      )}
                      <button type="submit" disabled={submitting} className={`${btnPrimary} px-5`}>
                        {submitting ? 'Saving...' : isEdit ? 'Update expense' : 'Save expense'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* RIGHT: Recent expenses + quick summary */}
                <div className="lg:col-span-5 space-y-5">
                  <div className={`${cardClass} p-5`}>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-sm font-semibold text-slate-900">Recent Expenses (Today)</h2>
                      <Link
                        to="/accounts-module/office-expense-list"
                        className="text-xs font-semibold text-forest hover:underline"
                      >
                        View All
                      </Link>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-stone-50 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 px-3 rounded-l-lg">#</th>
                            <th className="py-2 px-3">Expense Head</th>
                            <th className="py-2 px-3 text-right">Amount (৳)</th>
                            <th className="py-2 px-3">Paid To</th>
                            <th className="py-2 px-3 rounded-r-lg">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {recentRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-6 text-center text-slate-400">
                                No expenses recorded today.
                              </td>
                            </tr>
                          ) : (
                            recentRows.map((r, i) => (
                              <tr key={r.id}>
                                <td className="py-2.5 px-3 text-slate-500">{i + 1}</td>
                                <td className="py-2.5 px-3 text-slate-800">{r.budgetCategory?.name || '—'}</td>
                                <td className="py-2.5 px-3 text-right font-mono text-slate-900">{money0(r.amount)}</td>
                                <td className="py-2.5 px-3 text-slate-600 truncate max-w-[110px]">{r.paidTo || '—'}</td>
                                <td className="py-2.5 px-3"><StatusBadge status={r.status} /></td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>
              </div>
            </form>

            {/* Daily expense list */}
            <div className={`${cardClass} overflow-hidden`}>
              <div className="p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-stone-100">
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-lg bg-forest text-lime-200 flex items-center justify-center shrink-0">
                    <Receipt size={18} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Daily Expense List</h2>
                    <p className="text-xs text-slate-500">View, manage and track all daily expenses.</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">From</label>
                    <input
                      type="date"
                      value={listFrom}
                      onChange={(e) => setListFrom(e.target.value)}
                      className={filterInput}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">To</label>
                    <input
                      type="date"
                      value={listTo}
                      onChange={(e) => setListTo(e.target.value)}
                      className={filterInput}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Expense Head</label>
                    <select
                      value={listCategory}
                      onChange={(e) => setListCategory(e.target.value)}
                      className={filterInput}
                    >
                      <option value="">All</option>
                      {listCategoryOptions.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
                    <select
                      value={listStatus}
                      onChange={(e) => setListStatus(e.target.value)}
                      className={filterInput}
                    >
                      <option value="all">All</option>
                      <option value="approved">Posted</option>
                      <option value="pending">Pending</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder="Search..."
                      className={`${filterInput} w-40 pl-8 placeholder-slate-400`}
                    />
                  </div>
                </div>
              </div>

              {/* Mobile: one card per expense */}
              <div className="md:hidden divide-y divide-stone-100">
                {listLoading ? (
                  <p className="py-10 text-center text-xs text-slate-400">Loading expenses...</p>
                ) : filteredList.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">No expenses found for this period.</p>
                ) : (
                  filteredList.slice(0, LIST_PREVIEW_ROWS).map((r) => (
                    <div key={r.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{r.budgetCategory?.name || '—'}</p>
                          <p className="truncate text-xs text-slate-500">{r.paidTo || r.title || '—'}</p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">৳ {money0(r.amount)}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{fmtDate(r.date)}</span>
                          <span>·</span>
                          <span>{r.paymentMethod || '—'}</span>
                          <span className="font-mono text-forest">{r.reference || ''}</span>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="flex justify-end">{renderRowActions(r)}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[860px] text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-stone-50 text-[11px] font-semibold text-slate-500">
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Expense Head</th>
                      <th className="py-3 px-4">Paid To</th>
                      <th className="py-3 px-4 text-right">Amount (৳)</th>
                      <th className="py-3 px-4">Payment Method</th>
                      <th className="py-3 px-4">Voucher ID</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {listLoading ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-400 text-xs">
                          Loading expenses...
                        </td>
                      </tr>
                    ) : filteredList.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-400 text-xs">
                          No expenses found for this period.
                        </td>
                      </tr>
                    ) : (
                      filteredList.slice(0, LIST_PREVIEW_ROWS).map((r, i) => (
                        <tr key={r.id} className="hover:bg-stone-50/70 transition">
                          <td className="py-3 px-4 text-slate-500">{i + 1}</td>
                          <td className="py-3 px-4 whitespace-nowrap text-slate-600">{fmtDate(r.date)}</td>
                          <td className="py-3 px-4 text-slate-800">{r.budgetCategory?.name || '—'}</td>
                          <td className="py-3 px-4 text-slate-600">{r.paidTo || '—'}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                            {money0(r.amount)}
                          </td>
                          <td className="py-3 px-4 text-slate-600">{r.paymentMethod || '—'}</td>
                          <td className="py-3 px-4 font-mono text-xs text-forest">{r.reference || '—'}</td>
                          <td className="py-3 px-4"><StatusBadge status={r.status} /></td>
                          <td className="py-3 px-4">{renderRowActions(r)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {!listLoading && filteredList.length > LIST_PREVIEW_ROWS && (
                <div className="px-5 py-3 border-t border-stone-100 text-xs text-slate-500 flex items-center justify-between">
                  <span>
                    Showing {LIST_PREVIEW_ROWS} of {filteredList.length} expenses.
                  </span>
                  <Link
                    to="/accounts-module/office-expense-list"
                    className="font-semibold text-forest hover:underline"
                  >
                    Open full list
                  </Link>
                </div>
              )}
            </div>

            {/* Journal entry + approval workflow */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className={`lg:col-span-7 ${cardClass} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Journal Entry (Auto Generated)</h2>
                    <p className="text-xs text-slate-500">Based on the expense entry. Nothing to post by hand.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDebitEdit(true);
                      document.getElementById('oe-field-accounts')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="text-xs font-medium text-forest hover:underline"
                  >
                    Change accounts
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                  <div className="md:col-span-3">
                    <JournalTable drAccount={drAccount} crAccount={crAccount} amount={amt} />
                  </div>
                  <div className="md:col-span-2 bg-forest-50 border border-forest-100 rounded-xl p-3.5 text-xs text-slate-700 space-y-1.5">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-forest" /> Accounting Note
                    </p>
                    {sameAccount ? (
                      <p className="text-rose-600 font-semibold flex items-center gap-1.5">
                        <AlertCircle size={13} /> Debit and credit accounts cannot be identical.
                      </p>
                    ) : entryReady ? (
                      <>
                        <p>Debit: {drAccount} (৳{money0(amt)})</p>
                        <p>Credit: {crAccount} (৳{money0(amt)})</p>
                        <p className="text-emerald-700 font-medium">
                          {isEdit && statusKey !== 'approved'
                            ? 'Posts to the ledger automatically once an admin approves it.'
                            : autoApprove
                            ? 'Posts to the ledger automatically when you save.'
                            : 'Posts to the ledger automatically once an admin approves it.'}
                        </p>
                      </>
                    ) : (
                      <p className="text-slate-500">Choose an expense head and enter an amount to see the entry.</p>
                    )}
                    {drSource === 'default' && (
                      <p className="text-emerald-700">Debit filled from the head's default account.</p>
                    )}
                    {drSource === 'history' && (
                      <p className="text-slate-500">Debit filled from your last expense in this head.</p>
                    )}
                    {budgetCategory && !drAccount && !isEdit && drMissing && (
                      <p className="text-amber-700">
                        The saved debit account "{drMissing}" is not in Chart of Accounts, so it was not filled in.
                        Choose a debit account above. To skip this step next time, set a valid default for this head in Budget Categories.
                      </p>
                    )}
                    {budgetCategory && !drAccount && !isEdit && !drMissing && (
                      <p className="text-amber-700">
                        No default debit account for this head. Set one in Budget Categories to skip this step.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <ApprovalPanel
                  item={{ id, status, title, reference, amount }}
                  createdAt={createdAt}
                  isNew={!isEdit}
                  autoApprove={autoApprove}
                  isAdmin={isAdmin}
                  canEdit={isAdmin || (isAccountant && statusKey !== 'approved')}
                  acting={actingId === id}
                  onEdit={() => navigate(`/accounts-module/office-expense/${id}`)}
                  onDelete={() => handleDelete({ id, status, title, reference })}
                  onStatus={handleStatus}
                  compact
                />
              </div>
            </div>
          </>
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

function KpiCard({ icon, label, value, hint }) {
  return (
    <div className={`${cardClass} p-4 flex items-center gap-3.5 min-w-0`}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-slate-600">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        <p className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight text-slate-900 truncate">{value}</p>
        {hint && <p className="text-xs text-slate-400 truncate">{hint}</p>}
      </div>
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