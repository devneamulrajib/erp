import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Pencil,
  Paperclip,
  Check,
  AlertCircle,
  X,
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
  ChevronDown,
  SlidersHorizontal,
  Wallet,
  Landmark,
  BookOpen,
  Smartphone,
  Clock3,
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
import { getProjects } from '../api/project';
import { dhakaDayKey, dhakaToday, formatDhakaDate, isIgnorableLoadError } from '../utils/officeExpenseDate';
import {
  categoryBelongsToDepartment,
  departmentIdForCategory,
  departmentNameForExpense,
} from '../utils/officeExpenseDepartments';
import {
  findNamedRow,
  departmentClashMessage,
  categoryClashMessage,
} from '../utils/accountNames';
import { getContacts } from '../api/contactAccounts';
import {
  getBudgetCategories,
  getAccountDefaults,
  createOfficeExpenseHead,
  getOfficeExpenseHeadGroups,
  createOfficeExpenseGroup,
} from '../api/budgetCategory';

const METHODS = [
  { id: 'Cash', label: 'Cash' },
  { id: 'Bank', label: 'Bank Transfer' },
  { id: 'Cheque', label: 'Cheque' },
  { id: 'MFS', label: 'MFS' },
  { id: 'Pay later', label: 'Pay later' },
];

const METHOD_STYLE = {
  Cash: { idle: 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-50', on: 'border-emerald-600 bg-emerald-600 text-white' },
  Bank: { idle: 'border-sky-200 bg-sky-50/70 text-sky-800 hover:border-sky-300 hover:bg-sky-50', on: 'border-sky-700 bg-sky-700 text-white' },
  Cheque: { idle: 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white', on: 'border-slate-700 bg-slate-700 text-white' },
  MFS: { idle: 'border-pink-200 bg-pink-50/70 text-pink-800 hover:border-pink-300 hover:bg-pink-50', on: 'border-pink-600 bg-pink-600 text-white' },
  'Pay later': { idle: 'border-amber-200 bg-amber-50/80 text-amber-900 hover:border-amber-300 hover:bg-amber-50', on: 'border-amber-600 bg-amber-600 text-white' },
};

const LAST_METHOD_KEY = 'officeExpense:lastMethod';
const LAST_CREDIT_KEY = 'officeExpense:lastCreditByMethod';
const LIST_PREVIEW_ROWS = 10;

const inputClass =
  'h-11 w-full rounded-lg border border-stone-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-forest/40 focus:ring-4 focus:ring-forest/10';
const labelClass = 'mb-2 block text-[13px] font-medium text-slate-700';
const cardClass = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:border-stone-300 hover:bg-stone-50 active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60';
const btnPrimary =
  'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white transition hover:bg-forest-900 active:bg-forest-900 disabled:cursor-not-allowed disabled:opacity-60';
const filterInput =
  'h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-forest/40 focus:ring-4 focus:ring-forest/10 md:w-auto';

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
  return dhakaToday();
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
  return formatDhakaDate(value);
}

function fmtInputDate(value) {
  return formatDhakaDate(value);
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
  if (method === 'MFS') return accounts.filter((a) => /bkash|nagad|mfs|rocket|upay/i.test(a.name || ''));
  if (method === 'Pay later') {
    return accounts.filter((a) => /payable|accrued|due|creditor|liabilit/i.test(`${a.name || ''} ${a.chartOfGroup?.name || ''} ${a.chartOfGroup?.section || ''}`));
  }
  const pattern = method === 'Cash' ? /cash/i : /bank/i;
  return accounts.filter((a) => pattern.test(a.name || ''));
}

function paymentLabel(row) {
  const method = row?.paymentMethod || '';
  if (method === 'MFS') return row?.mfsProvider ? `MFS · ${row.mfsProvider}` : 'MFS';
  if (method === 'Pay later') return 'Pay later (due)';
  return method || '—';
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

function normalizeName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.data)) return res.data;
  return [];
}

// Listed vendors are Supplier contacts in Chart of Accounts. Match a typed
// Paid to value to one of those names so the side dropdown can stay in sync.
function vendorIdForPaidTo(vendors, paidTo) {
  const want = normalizeName(paidTo);
  if (!want || !Array.isArray(vendors)) return '';
  const hits = vendors.filter((v) => normalizeName(v.name) === want);
  return hits.length ? String(hits[0].id ?? hits[0]._id ?? '') : '';
}

// Server-saved default credit account for a payment channel
function defaultCreditFor(method, defs) {
  if (!defs) return '';
  if (method === 'Cash') return defs.cashAccount || '';
  if (method === 'Cheque') return defs.chequeAccount || defs.bankAccount || '';
  if (method === 'Bank') return defs.bankAccount || '';
  if (method === 'Pay later') return 'Office Expense Payable';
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
  const [vendors, setVendors] = useState([]);
  const [projects, setProjects] = useState([]);
  const [budgetCategories, setBudgetCategories] = useState([]);
  const [lastDrByCategory, setLastDrByCategory] = useState({});
  const [accountDefaults, setAccountDefaults] = useState({
    cashAccount: '',
    bankAccount: '',
    chequeAccount: '',
  });
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);

  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [budgetCategory, setBudgetCategory] = useState('');
  const [projectId, setProjectId] = useState('');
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
  const [mfsProvider, setMfsProvider] = useState('bKash');
  const [mfsAccount, setMfsAccount] = useState('');

  const [drTouched, setDrTouched] = useState(false);
  const [drSource, setDrSource] = useState(''); // '' | 'default' | 'history' | 'manual'
  const [showDebitEdit, setShowDebitEdit] = useState(false);
  const [drMissing, setDrMissing] = useState(''); // default/last debit name that is not in Chart of Accounts
  const [showAllCredit, setShowAllCredit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [budgetInfo, setBudgetInfo] = useState(null);
  const [fileKey, setFileKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [creatingHead, setCreatingHead] = useState(false);
  const [headCreateOpen, setHeadCreateOpen] = useState(false);
  const [headGroups, setHeadGroups] = useState([]);
  const [defaultHeadGroupId, setDefaultHeadGroupId] = useState('');
  const [newHeadName, setNewHeadName] = useState('');
  const [newHeadGroupId, setNewHeadGroupId] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [inlineClash, setInlineClash] = useState('');
  const inlineClashTimer = useRef(null);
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
    getProjects()
      .then((res) => {
        const rows = unwrapList(res?.data ?? res);
        setProjects(rows.filter((p) => p?.name).sort((a, b) => String(a.name).localeCompare(String(b.name))));
      })
      .catch(() => setProjects([]));
    // Listed vendors are Supplier contacts, the same source Purchase uses.
    getContacts('Supplier')
      .then((res) => {
        const rows = unwrapList(res)
          .filter((v) => v?.name)
          .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }));
        setVendors(rows);
      })
      .catch(() => setVendors([]));
    getBudgetCategories().then(setBudgetCategories).catch(() => {});
    getOfficeExpenseHeadGroups()
      .then((data) => {
        const groups = Array.isArray(data?.groups) ? data.groups : [];
        setHeadGroups(groups);
        const fallback = data?.defaultGroupId ? String(data.defaultGroupId) : (groups[0] ? String(groups[0].id) : '');
        setDefaultHeadGroupId(fallback);
        setNewHeadGroupId((current) => current || fallback);
      })
      .catch(() => {});
    getAccountDefaults()
      .then(setAccountDefaults)
      .catch(() => {})
      .finally(() => setDefaultsLoaded(true));
  }, []);

  useEffect(() => {
    function refreshHeads() {
      getBudgetCategories().then(setBudgetCategories).catch(() => {});
      getChartOfAccounts().then((res) => setAccounts(res?.data ?? res ?? [])).catch(() => {});
      getOfficeExpenseHeadGroups()
        .then((data) => {
          const groups = Array.isArray(data?.groups) ? data.groups : [];
          setHeadGroups(groups);
          if (data?.defaultGroupId) setDefaultHeadGroupId(String(data.defaultGroupId));
        })
        .catch(() => {});
    }
    window.addEventListener('focus', refreshHeads);
    return () => window.removeEventListener('focus', refreshHeads);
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
      setDepartmentId(e.departmentId ? String(e.departmentId) : '');
      setProjectId(e.projectId ? String(e.projectId) : '');
      setDrAccount(e.drAccount || '');
      setCrAccount(e.crAccount || '');
      setAmount(e.amount ?? '');
      setReference(e.reference || '');
      setDate(e.date ? dhakaDayKey(e.date) : '');
      setAttachmentUrl(e.attachment || '');
      setStatus(e.status || '');
      setAddedBy(e.addedBy || '');
      setCreatedAt(e.createdAt || '');
      setPaidTo(e.paidTo || '');
      setBillNo(e.billNo || '');
      setPaymentMethod(e.paymentMethod || '');
      setPaymentRef(e.paymentRef || '');
      setMfsProvider(e.mfsProvider || 'bKash');
      setMfsAccount(e.mfsAccount || '');
      setDrTouched(true);
    }).catch((err) => {
      console.error(err);
      setError('Failed to load office expense.');
    });
  }, [id, isEdit]);

  useEffect(() => {
    if (!isEdit || departmentId || !budgetCategory || !accounts.length) return;
    const category = budgetCategories.find((c) => String(c.id) === String(budgetCategory));
    const next = departmentIdForCategory(category, accounts);
    if (next) setDepartmentId(next);
  }, [isEdit, departmentId, budgetCategory, budgetCategories, accounts]);

  // ----- side data -----

  const loadSideData = useCallback((signal) => {
    const today = todayStr();
    getOfficeExpenses({ from: today, to: today }, { signal })
      .then((rows) => {
        if (signal?.aborted) return;
        setTodayRows(Array.isArray(rows) ? rows : (rows?.rows || []));
      })
      .catch((err) => {
        if (signal?.aborted || isIgnorableLoadError(err)) return;
        setTodayRows([]);
        setError(err.response?.data?.message || 'Could not load today\'s expenses.');
      });
    getOfficeExpenseSummary({ date: today }, { signal }).then((data) => {
      if (!signal?.aborted) setSummary(data);
    }).catch(() => {});
  }, []);

  const loadList = useCallback(async (signal) => {
    setListLoading(true);
    try {
      const rows = await getOfficeExpenses({ from: listFrom || undefined, to: listTo || undefined }, { signal });
      if (signal?.aborted) return;
      setListRows(Array.isArray(rows) ? rows : (rows?.rows || []));
    } catch (err) {
      if (signal?.aborted || isIgnorableLoadError(err)) return;
      setListRows([]);
      setError(err.response?.data?.message || 'Could not load expense history.');
    } finally {
      if (!signal?.aborted) setListLoading(false);
    }
  }, [listFrom, listTo]);

  useEffect(() => {
    const controller = new AbortController();
    loadSideData(controller.signal);
    return () => controller.abort();
  }, [loadSideData]);

  useEffect(() => {
    const controller = new AbortController();
    loadList(controller.signal);
    return () => controller.abort();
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
    if (method !== 'MFS') {
      setMfsAccount('');
    }

    const saved = method === 'MFS' ? mfsProvider : defaultCreditFor(method, defs);
    const fromDefault = chartName(accountList, saved);
    const options = accountsForMethod(method, accountList);
    const remembered = chartName(options, readLastCredits()[method]);
    const fromHistory = remembered;
    const pick = fromDefault || fromHistory || options[0]?.name || (method === 'MFS' ? mfsProvider : '') || (method === 'Pay later' ? 'Office Expense Payable' : '');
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
      : paymentMethod === 'MFS'
      ? `${mfsProvider || 'MFS'} account`
      : paymentMethod === 'Pay later'
      ? 'Payable / accrued account'
      : 'Bank Account';

  const amt = Number(amount) || 0;
  const words = amountInWords(amt);
  const budgetCategoryName =
    budgetCategories.find((c) => String(c.id) === String(budgetCategory))?.name || '-';
  const sameAccount = !!drAccount && drAccount === crAccount;
  const entryReady = !!drAccount && !!crAccount && !sameAccount && amt > 0;
  const needsRef = paymentMethod === 'Bank' || paymentMethod === 'Cheque' || paymentMethod === 'MFS';
  const creditIsDefault =
    !!crAccount && crAccount === defaultCreditFor(paymentMethod, accountDefaults);
  const statusKey = String(status || '').toLowerCase();

  // Debit/credit are automatic. Only when one cannot be found do we open the
  // Advanced box and explain what to do.
  const chartReady = accounts.length > 0 && defaultsLoaded;
  const drProblem = !isViewMode && chartReady && !!budgetCategory && !drAccount;
  const crProblem = !isViewMode && chartReady && !!paymentMethod && !crAccount;
  const showAdvanced = showDebitEdit || drProblem || crProblem;

  const departmentOptions = useMemo(
    () => [...headGroups]
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
      .map((g) => ({
        value: String(g.id),
        label: g.name,
        group: g.underId ? (headGroups.find((p) => String(p.id) === String(g.underId))?.name || '') : '',
      })),
    [headGroups],
  );

  const departmentName =
    headGroups.find((g) => String(g.id) === String(departmentId))?.name || '';

  const headOptions = useMemo(() => {
    const opts = [];
    const visible = budgetCategories.filter((c) =>
      categoryBelongsToDepartment(c, departmentId, headGroups, accounts),
    );
    visible.filter((c) => !c.parentId).forEach((top) => {
      const dept = departmentIdForCategory(top, accounts);
      const groupName = headGroups.find((g) => String(g.id) === String(dept))?.name || top.name;
      opts.push({ value: String(top.id), label: top.name, group: groupName });
      visible.filter((c) => c.parentId === top.id).forEach((sub) => {
        opts.push({ value: String(sub.id), label: sub.name, group: groupName, child: true });
      });
    });
    visible.filter((c) => c.parentId && !visible.some((top) => top.id === c.parentId)).forEach((sub) => {
      opts.push({ value: String(sub.id), label: sub.name });
    });
    return opts;
  }, [budgetCategories, departmentId, headGroups, accounts]);

  const projectOptions = useMemo(
    () => [
      { value: 'head-office', label: 'Head Office' },
      ...projects.map((p) => ({ value: String(p.id), label: p.name })),
    ],
    [projects],
  );
  const projectName = projectId
    ? (projects.find((p) => String(p.id) === String(projectId))?.name || 'Project')
    : 'Head Office';

  const accountOptions = useMemo(
    () => accounts.map((a) => ({ value: a.name, label: a.name })),
    [accounts],
  );

  const vendorOptions = useMemo(
    () => vendors.map((v) => ({
      value: String(v.id ?? v._id),
      label: v.name,
    })),
    [vendors],
  );
  const selectedVendorId = vendorIdForPaidTo(vendors, paidTo);

  const creditPickerOptions = useMemo(() => {
    const opts = creditOptions.map((a) => ({ value: a.name, label: a.name }));
    if (crAccount && !opts.some((o) => o.value === crAccount)) {
      opts.push({ value: crAccount, label: crAccount });
    }
    return opts;
  }, [creditOptions, crAccount]);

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
    setMfsAccount('');
    setAttachmentFile(null);
    setFileKey((k) => k + 1);
    setBudgetCategory('');
    setDepartmentId('');
    setProjectId('');
    setDrAccount('');
    setDrSource('');
    setDrMissing('');
    setDrTouched(false);
    setShowDebitEdit(false);
    setFieldErrors({});
  }

  function handleDepartmentChange(value) {
    setDepartmentId(value);
    if (budgetCategory) {
      const category = budgetCategories.find((c) => String(c.id) === String(budgetCategory));
      if (category && value && !categoryBelongsToDepartment(category, value, headGroups, accounts)) {
        setBudgetCategory('');
        if (!isEdit) {
          setDrAccount('');
          setDrSource('');
          setDrMissing('');
          setDrTouched(false);
        }
      }
    }
  }

  function handleCategoryChange(value) {
    setBudgetCategory(value);
    const category = budgetCategories.find((c) => String(c.id) === String(value));
    const nextDepartment = departmentIdForCategory(category, accounts);
    if (nextDepartment) setDepartmentId(nextDepartment);
    if (!isEdit) {
      // New category -> let its default debit account take over
      setDrAccount('');
      setDrSource('');
      setDrMissing('');
      setDrTouched(false);
    }
  }

  async function handleCreateDepartmentInline(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) {
      setFieldErrors((prev) => ({ ...prev, department: 'Enter a name for the new department.' }));
      return;
    }
    const existing = findNamedRow(headGroups, clean);
    if (existing) {
      const message = departmentClashMessage(existing.name);
      setFieldErrors((prev) => ({ ...prev, department: message }));
      setError(message);
      throw new Error(message);
    }
    setCreatingHead(true);
    setError('');
    try {
      const created = await createOfficeExpenseGroup({
        name: clean,
        underId: departmentId || defaultHeadGroupId || undefined,
      });
      const data = await getOfficeExpenseHeadGroups();
      const groups = Array.isArray(data?.groups) ? data.groups : [];
      setHeadGroups(groups);
      if (created?.id) setDepartmentId(String(created.id));
      clearErr('department');
      setNotice(`"${created?.name || clean}" is saved as a department.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not create that department.');
      throw err;
    } finally {
      setCreatingHead(false);
    }
  }

  async function handleCreateCategoryInline(name) {
    const clean = String(name || '').trim();
    if (!departmentId) {
      setFieldErrors((prev) => ({ ...prev, department: 'Choose a department before creating a category.' }));
      throw new Error('Choose a department first');
    }
    if (!clean) {
      setFieldErrors((prev) => ({ ...prev, head: 'Enter a name for the new expense category.' }));
      throw new Error('Category name required');
    }
    const existingCategory = findNamedRow(budgetCategories, clean) || findNamedRow(accounts, clean);
    if (existingCategory) {
      const message = categoryClashMessage(existingCategory.name);
      setFieldErrors((prev) => ({ ...prev, head: message }));
      setError(message);
      throw new Error(message);
    }
    setCreatingHead(true);
    setError('');
    try {
      const created = await createOfficeExpenseHead({
        name: clean,
        chartOfGroupId: departmentId,
      });
      const [categories, chart, groupData] = await Promise.all([
        getBudgetCategories(),
        getChartOfAccounts(),
        getOfficeExpenseHeadGroups(),
      ]);
      setBudgetCategories(Array.isArray(categories) ? categories : []);
      setAccounts(chart?.data ?? chart ?? []);
      setHeadGroups(Array.isArray(groupData?.groups) ? groupData.groups : []);
      if (created?.id) handleCategoryChange(String(created.id));
      clearErr('head');
      setNotice(`"${created?.name || clean}" is ready to use as an expense category.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not create that expense category.');
      throw err;
    } finally {
      setCreatingHead(false);
    }
  }

  function openHeadCreate(prefill) {
    setHeadCreateOpen(true);
    setCreatingGroup(false);
    setNewHeadName(String(prefill || '').trim());
    setNewGroupName('');
    setNewHeadGroupId(departmentId || defaultHeadGroupId || (headGroups[0] ? String(headGroups[0].id) : ''));
    setError('');
  }

  async function handleCreateGroup() {
    const clean = newGroupName.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setFieldErrors((prev) => ({ ...prev, head: 'Enter a name for the new expense group.' }));
      return;
    }
    const existing = findNamedRow(headGroups, clean);
    if (existing) {
      const message = departmentClashMessage(existing.name);
      setFieldErrors((prev) => ({ ...prev, department: message }));
      setError(message);
      return;
    }
    setCreatingHead(true);
    setError('');
    try {
      const created = await createOfficeExpenseGroup({
        name: clean,
        underId: newHeadGroupId || defaultHeadGroupId || undefined,
      });
      const data = await getOfficeExpenseHeadGroups();
      const groups = Array.isArray(data?.groups) ? data.groups : [];
      setHeadGroups(groups);
      if (created?.id) setNewHeadGroupId(String(created.id));
      setCreatingGroup(false);
      setNewGroupName('');
      clearErr('head');
      setNotice(`"${created?.name || clean}" is saved as a department.`);
      if (created?.id) setDepartmentId(String(created.id));
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not create that expense group.');
    } finally {
      setCreatingHead(false);
    }
  }

  async function handleCreateHead(e) {
    e?.preventDefault?.();
    const clean = newHeadName.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setFieldErrors((prev) => ({ ...prev, head: 'Enter a name for the new expense category.' }));
      return;
    }
    const existingCategory = findNamedRow(budgetCategories, clean) || findNamedRow(accounts, clean);
    if (existingCategory) {
      const message = categoryClashMessage(existingCategory.name);
      setFieldErrors((prev) => ({ ...prev, head: message }));
      setError(message);
      return;
    }
    setCreatingHead(true);
    setError('');
    try {
      const created = await createOfficeExpenseHead({
        name: clean,
        chartOfGroupId: newHeadGroupId || departmentId || defaultHeadGroupId || undefined,
      });
      const [categories, chart, groupData] = await Promise.all([
        getBudgetCategories(),
        getChartOfAccounts(),
        getOfficeExpenseHeadGroups(),
      ]);
      setBudgetCategories(Array.isArray(categories) ? categories : []);
      setAccounts(chart?.data ?? chart ?? []);
      setHeadGroups(Array.isArray(groupData?.groups) ? groupData.groups : []);
      if (newHeadGroupId) setDepartmentId(String(newHeadGroupId));
      if (created?.id) handleCategoryChange(String(created.id));
      clearErr('head');
      setHeadCreateOpen(false);
      setNewHeadName('');
      setNotice(`"${created?.name || clean}" is ready to use as an expense category.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not create that expense category.');
    } finally {
      setCreatingHead(false);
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
    if (!departmentId) errs.department = 'Choose a department.';
    if (!budgetCategory) errs.head = 'Choose an expense category.';
    if (!title.trim()) errs.title = 'Write a short description.';
    if (!(amt > 0)) errs.amount = 'Enter an amount greater than 0.';
    if (sameAccount) {
      errs.accounts = 'The expense account and paid-from account must be different. Change one in Advanced.';
    } else if (!drAccount) {
      errs.accounts = 'Choose an expense account in Advanced. This category has none that is in Chart of Accounts.';
    } else if (!crAccount) {
      errs.accounts = paymentMethod === 'Pay later'
        ? 'A payable account is needed for Pay later. Save again after the payable ledger is created, or pick one in Advanced.'
        : 'Choose the account the money is paid from in Advanced.';
    } else if (paymentMethod === 'MFS' && !mfsProvider) {
      errs.accounts = 'Choose bKash or Nagad.';
    } else if (accounts.length > 0 && !chartName(accounts, drAccount)) {
      errs.accounts = `Expense account "${drAccount}" is not in Chart of Accounts. Choose one in Advanced.`;
    } else if (accounts.length > 0 && !chartName(accounts, crAccount) && paymentMethod !== 'MFS' && paymentMethod !== 'Pay later') {
      errs.accounts = `Paid-from account "${crAccount}" is not in Chart of Accounts. Choose one in Advanced.`;
    }
    setFieldErrors(errs);
    const firstKey = ['department', 'head', 'title', 'amount', 'accounts'].find((k) => errs[k]);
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
        mfsProvider: paymentMethod === 'MFS' ? mfsProvider : '',
        mfsAccount: paymentMethod === 'MFS' ? mfsAccount.trim() : '',
        projectId: projectId || '',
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
          ? `${savedRef} saved. The ledger was posted automatically.`
          : `${savedRef} saved. It posts to the ledger automatically once an admin approves it.`
      );
      getNextOfficeExpenseCode().then(setReference).catch(() => {});
      refreshAll();
      getChartOfAccounts().then((res) => setAccounts(res?.data ?? res ?? [])).catch(() => {});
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
    if (!window.confirm(`Delete "${item.title || item.reference}"? Its ledger posting is removed too.`)) return;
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

  const pageTitle = isEdit && !isViewMode ? 'Edit office expense' : 'Office expense';
  const pageDescription = isViewMode
    ? 'Read-only voucher and accounting record.'
    : isEdit
    ? 'Update this voucher. Accounts and posting stay on the same rules.'
    : 'Record a daily office payment.';

  return (
    <div className="min-h-screen w-full bg-cream font-sans text-left text-slate-800">
      <Topbar />

      <div className={`mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 ${isViewMode ? '' : 'pb-28'}`}>
        <div className="-mx-4">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/dashboard' },
              { label: 'Accounts Module', to: '/dashboard' },
              { label: 'Office Budget', to: '/accounts-module/office-budget' },
              { label: pageTitle },
            ]}
          />
        </div>

        <header className="flex flex-col gap-4 border-b border-stone-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight text-slate-950">{pageTitle}</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">{pageDescription}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
            ) : isEdit ? (
              <button
                type="button"
                onClick={() => navigate('/accounts-module/office-expense')}
                className={btnPrimary}
              >
                <Plus className="size-4" /> New expense
              </button>
            ) : (
              <>
                <Link to="/accounts-module/office-expense-list" className={btnOutline}>
                  View all expenses
                </Link>
                <button type="button" onClick={resetForm} className={btnOutline}>
                  Reset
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
          <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
            <Check size={18} className="shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {isViewMode ? (
          <>
            <article className={`${cardClass} overflow-hidden`}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Voucher</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-slate-950">{reference || '—'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <p className="text-[11px] font-medium text-slate-400">Date</p>
                    <p className="text-sm font-semibold text-slate-800">{fmtDate(date)}</p>
                  </div>
                  {status && <StatusBadge status={status} />}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-stone-100 p-4 md:grid-cols-3 md:p-5">
                <FactTile label="Total paid" value={`৳ ${money(amount)}`} hint={words} />
                <FactTile label="Department" value={departmentName || '—'} />
                <FactTile label="Expense category" value={budgetCategoryName} accent />
                <FactTile label="Project / Cost center" value={projectName} />
                <FactTile label="Paid method" value={paymentLabel({ paymentMethod, mfsProvider })} hint={crAccount} />
                <FactTile label="Paid to" value={paidTo || '-'} hint={billNo ? `Bill #${billNo}` : ''} />
              </div>

              <div className="grid grid-cols-1 gap-6 p-5 md:grid-cols-2">
                <div className="space-y-4">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Expense summary</h2>
                  <div>
                    <p className={labelClass}>Description</p>
                    <p className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2.5 text-sm font-medium text-slate-800">{title}</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <ViewField label="Bill / Invoice No." value={billNo} mono />
                    <ViewField label="Transaction / Cheque Ref" value={paymentRef} mono />
                    <ViewField label="Created By" value={addedBy} />
                    <div>
                      <p className={labelClass}>Receipt Document</p>
                      {attachmentUrl ? (
                        <a
                          href={resolveFileUrl(attachmentUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline"
                        >
                          <Paperclip size={14} /> Open attachment
                        </a>
                      ) : (
                        <p className="text-sm text-slate-400">No file attached</p>
                      )}
                    </div>
                  </div>
                </div>
                <div>
                  <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Accounting double-entry</h2>
                  <LedgerCard drAccount={drAccount} crAccount={crAccount} amount={amount} />
                </div>
              </div>
            </article>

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
            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className={`${cardClass} overflow-hidden border-t-4 border-t-forest lg:col-span-8`}>
                  <section className="bg-forest-50/30 px-5 py-6 sm:px-7">
                    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-950">New Expense Entry</h2>
                        <p className="mt-0.5 text-xs text-slate-500">Date, amount, department, category, project, and how it was paid.</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-medium text-slate-500">Voucher no.</p>
                        <p className="font-mono text-sm font-semibold text-slate-800">{reference || '—'}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-x-5 gap-y-5 md:grid-cols-2">
                      <Field label="Expense date">
                        <input
                          type="date"
                          value={date}
                          onChange={(e) => setDate(e.target.value)}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Expense amount (৳)" required anchor="amount" error={fieldErrors.amount}>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">৳</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={amount}
                            onChange={(e) => { setAmount(e.target.value); clearErr('amount'); }}
                            placeholder="0.00"
                            className={`${inputClass} pl-8 font-semibold tabular-nums text-slate-950 ${fieldErrors.amount ? 'border-rose-300' : ''}`}
                          />
                        </div>
                      </Field>
                      <Field label="Department" required anchor="department" error={fieldErrors.department}>
                        <Picker
                          value={departmentId}
                          onChange={(value) => { handleDepartmentChange(value); clearErr('department'); }}
                          options={departmentOptions}
                          placeholder="Select department"
                          invalid={!!fieldErrors.department}
                          createLabel="+ Create new"
                          creating={creatingHead}
                          onCreate={handleCreateDepartmentInline}
                          existingRows={headGroups}
                          clashMessage={departmentClashMessage}
                        />
                      </Field>
                      <Field label="Expense category" required anchor="head" error={fieldErrors.head}>
                        <Picker
                          value={budgetCategory}
                          onChange={(value) => { handleCategoryChange(value); clearErr('head'); }}
                          options={headOptions}
                          placeholder={departmentId ? 'Select expense category' : 'Select a category or department'}
                          invalid={!!fieldErrors.head}
                          createLabel="+ Create new"
                          creating={creatingHead}
                          onCreate={handleCreateCategoryInline}
                          existingRows={[...budgetCategories, ...accounts]}
                          clashMessage={categoryClashMessage}
                        />
                      </Field>
                      <Field label="Project / Cost center">
                        <Picker
                          value={projectId || 'head-office'}
                          onChange={(value) => setProjectId(!value || value === 'head-office' ? '' : value)}
                          options={projectOptions}
                          placeholder="Head Office"
                        />
                      </Field>
                      <Field label="Payment method">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                          {METHODS.map((m) => {
                            const Icon = m.id === 'Cash' ? Wallet : m.id === 'Bank' ? Landmark : m.id === 'MFS' ? Smartphone : m.id === 'Pay later' ? Clock3 : BookOpen;
                            const on = paymentMethod === m.id;
                            const tone = METHOD_STYLE[m.id] || METHOD_STYLE.Cheque;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => applyMethod(m.id, accounts)}
                                className={`flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors active:scale-[0.99] ${
                                  on ? tone.on : tone.idle
                                }`}
                              >
                                <Icon className="size-3.5 shrink-0" />
                                <span className="truncate">{m.id === 'Bank' ? 'Bank' : m.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </Field>
                    </div>
                    <div className="mt-5 grid grid-cols-1 gap-x-5 gap-y-5 md:grid-cols-2">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-slate-700">{creditLabel} (paid from)</p>
                          {filteredByMethod && (
                            <button
                              type="button"
                              onClick={() => setShowAllCredit((v) => !v)}
                              className="text-[11px] font-medium text-forest hover:underline"
                            >
                              {showAllCredit ? 'Filter by method' : 'Show all accounts'}
                            </button>
                          )}
                        </div>
                        <Picker
                          value={crAccount}
                          onChange={(value) => { setCrAccount(value); clearErr('accounts'); }}
                          options={creditPickerOptions}
                          placeholder="Select account"
                          invalid={!!fieldErrors.accounts}
                        />
                        {creditIsDefault && (
                          <p className="mt-1 text-[11px] font-medium text-forest">
                            Default {paymentMethod.toLowerCase()} account.
                          </p>
                        )}
                      </div>
                      {paymentMethod === 'MFS' && (
                        <>
                          <Field label="MFS provider" required>
                            <div className="grid grid-cols-2 gap-2">
                              {['bKash', 'Nagad'].map((provider) => {
                                const on = mfsProvider === provider;
                                return (
                                  <button
                                    key={provider}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => {
                                      setMfsProvider(provider);
                                      const match = chartName(accounts, provider);
                                      if (match) setCrAccount(match);
                                      else setCrAccount(provider);
                                    }}
                                    className={`flex h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition-colors ${
                                      on
                                        ? 'border-pink-600 bg-pink-600 text-white'
                                        : 'border-pink-200 bg-white text-pink-800 hover:bg-pink-50'
                                    }`}
                                  >
                                    {provider}
                                  </button>
                                );
                              })}
                            </div>
                          </Field>
                          <Field label="MFS account / number">
                            <input
                              value={mfsAccount}
                              onChange={(e) => setMfsAccount(e.target.value)}
                              className={inputClass}
                              placeholder="Optional wallet or mobile number"
                            />
                          </Field>
                        </>
                      )}
                      {paymentMethod === 'Pay later' && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 md:col-span-2">
                          This expense is bought now and paid later. It is marked due and posts to a payable account, not cash.
                        </p>
                      )}
                      {needsRef && (
                        <Field label={paymentMethod === 'Cheque' ? 'Cheque leaf number' : paymentMethod === 'MFS' ? 'Transaction ID' : 'Transaction ref / ID'}>
                          <input
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                            className={inputClass}
                            placeholder={paymentMethod === 'Cheque' ? 'e.g. CQ-9920141' : paymentMethod === 'MFS' ? 'MFS transaction ID' : 'Bank txn ID'}
                          />
                        </Field>
                      )}
                      {words && (
                        <p className="text-xs text-slate-500 md:col-span-2">
                          <span className="font-medium text-slate-600">In words:</span> {words}
                        </p>
                      )}
                      <div className="md:col-span-2">
                        <BudgetMeter info={budgetInfo} amount={amt} />
                      </div>
                    </div>
                    {headCreateOpen && (
                      <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                        <p className="mb-2 text-[12px] font-medium text-slate-600">New expense category</p>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          <input
                            value={newHeadName}
                            onChange={(e) => {
                              const name = e.target.value;
                              setNewHeadName(name);
                              window.clearTimeout(inlineClashTimer.current);
                              inlineClashTimer.current = window.setTimeout(() => {
                                const clash = findNamedRow(budgetCategories, name) || findNamedRow(accounts, name);
                                setInlineClash(clash ? categoryClashMessage(clash.name) : '');
                              }, 250);
                            }}
                            placeholder="Category name"
                            autoComplete="off"
                            className={inputClass}
                          />
                          <select
                            value={newHeadGroupId}
                            onChange={(e) => setNewHeadGroupId(e.target.value)}
                            className={inputClass}
                          >
                            <option value="">Select department</option>
                            {headGroups.map((g) => (
                              <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                          </select>
                        </div>
                        {creatingGroup ? (
                          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                            <input
                              value={newGroupName}
                              onChange={(e) => {
                                const name = e.target.value;
                                setNewGroupName(name);
                                window.clearTimeout(inlineClashTimer.current);
                                inlineClashTimer.current = window.setTimeout(() => {
                                  const clash = findNamedRow(headGroups, name);
                                  setInlineClash(clash ? departmentClashMessage(clash.name) : '');
                                }, 250);
                              }}
                              placeholder="New department name"
                              autoComplete="off"
                              className={`${inputClass} min-w-0 sm:flex-1`}
                            />
                            <button
                              type="button"
                              onClick={handleCreateGroup}
                              disabled={creatingHead || !newGroupName.trim()}
                              className={btnPrimary}
                            >
                              {creatingHead ? 'Saving…' : 'Save department'}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setCreatingGroup(false); setNewGroupName(''); }}
                              className={btnOutline}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCreatingGroup(true)}
                            className="mt-2 text-[12px] font-semibold text-forest hover:underline"
                          >
                            + Create new department
                          </button>
                        )}
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleCreateHead}
                            disabled={creatingHead || !newHeadName.trim()}
                            className={btnPrimary}
                          >
                            {creatingHead ? 'Saving…' : 'Add category'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setHeadCreateOpen(false); setCreatingGroup(false); }}
                            className={btnOutline}
                          >
                            Cancel
                          </button>
                        </div>
                        {inlineClash && (
                          <p className="mt-2 text-xs font-medium text-rose-600">{inlineClash}</p>
                        )}
                        <p className="mt-2 text-[11px] text-slate-500">
                          Saved in Chart of Accounts under the selected department, with a unique code assigned automatically.
                        </p>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openHeadCreate('')}
                      className="mt-3 text-[12px] font-semibold text-forest hover:underline"
                    >
                      Create category under another department
                    </button>
                  </section>

                  <section className="border-t border-stone-100 bg-amber-50/30 px-5 py-6 sm:px-7">
                    <div className="mb-5">
                      <h2 className="text-base font-semibold text-slate-950">Supporting Information</h2>
                      <p className="mt-0.5 text-xs text-slate-500">Vendor, bill number, description, and the receipt file.</p>
                    </div>
                    <Field label="Paid to / Vendor">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
                        <input
                          value={paidTo}
                          onChange={(e) => setPaidTo(e.target.value)}
                          className={`${inputClass} min-w-0 w-full sm:flex-1`}
                          placeholder="Supplier / person name"
                          autoComplete="off"
                        />
                        <VendorSideDropdown
                          value={selectedVendorId}
                          options={vendorOptions}
                          onSelect={(vendorId) => {
                            const vendor = vendors.find((v) => String(v.id ?? v._id) === String(vendorId));
                            if (vendor?.name) setPaidTo(vendor.name);
                          }}
                        />
                      </div>
                    </Field>
                    <div className="mt-5 grid grid-cols-1 gap-x-5 gap-y-5 md:grid-cols-2">
                      <Field label="Bill / Invoice number">
                        <input
                          value={billNo}
                          onChange={(e) => setBillNo(e.target.value)}
                          className={inputClass}
                          placeholder="Bill reference number"
                        />
                      </Field>
                      <div>
                        <p className={labelClass}>Bill, invoice, or money receipt</p>
                        <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-stone-300 px-3.5 transition-colors hover:border-forest hover:bg-forest-50/50">
                          <Paperclip size={15} className="shrink-0 text-slate-400" />
                          <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                            {attachmentFile ? 'Replace file' : 'Upload image or PDF'}
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400">JPG, PNG, PDF</span>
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
                              aria-label="Remove file"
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
                    </div>
                    <Field label="Description" required anchor="title" error={fieldErrors.title} className="mt-5">
                      <textarea
                        value={title}
                        onChange={(e) => { setTitle(e.target.value); clearErr('title'); }}
                        maxLength={255}
                        rows={3}
                        className={`${inputClass} h-auto min-h-[5.5rem] resize-none py-3 ${fieldErrors.title ? 'border-rose-300' : ''}`}
                        placeholder="Write a short description of this expense"
                      />
                    </Field>
                  </section>

                  <section id="oe-field-accounts" className="border-t border-stone-100 px-5 py-6 sm:px-7">
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900">Accounting</h2>
                        <p className="mt-0.5 text-xs text-slate-500">Filled automatically from the expense category and payment method.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDebitEdit((v) => !v)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-stone-50"
                      >
                        <SlidersHorizontal size={13} /> Advanced
                        <ChevronDown size={13} className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                      </button>
                    </div>

                    {drAccount && crAccount ? (
                      <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                        <div className="min-w-0 rounded-lg bg-stone-50 px-3.5 py-2.5">
                          <p className="text-[11px] font-medium text-slate-500">Spent on</p>
                          <p className="truncate font-medium text-slate-800">{drAccount}</p>
                        </div>
                        <div className="min-w-0 rounded-lg bg-stone-50 px-3.5 py-2.5">
                          <p className="text-[11px] font-medium text-slate-500">Paid from</p>
                          <p className="truncate font-medium text-slate-800">{crAccount}</p>
                        </div>
                      </div>
                    ) : (
                      !drProblem && !crProblem && (
                        <p className="text-sm text-slate-500">Pick an expense category and the accounts will show here.</p>
                      )
                    )}

                    {drProblem && (
                      <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-200/70 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        <p>
                          {drMissing
                            ? `This head's expense account "${drMissing}" is not in Chart of Accounts.`
                            : 'This head has no expense account yet.'}{' '}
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
                      <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-200/70 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" />
                        <p>
                          No {paymentMethod.toLowerCase()} account is set as the default. Choose one below
                          {isAdmin ? ', or set it in Budget Categories under Default payment accounts.' : '. Ask an admin to set the default.'}
                        </p>
                      </div>
                    )}
                    {fieldErrors.accounts && (
                      <p className="mt-3 flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertCircle size={12} className="shrink-0" /> {fieldErrors.accounts}
                      </p>
                    )}
                    {drSource === 'default' && drAccount && !showAdvanced && (
                      <p className="mt-2 text-xs text-slate-400">Expense account taken from the head's default.</p>
                    )}
                    {drSource === 'name' && drAccount && !showAdvanced && (
                      <p className="mt-2 text-xs text-slate-400">Expense account taken from the account named like the head.</p>
                    )}
                    {drSource === 'history' && drAccount && !showAdvanced && (
                      <p className="mt-2 text-xs text-slate-400">Expense account taken from your last expense in this head.</p>
                    )}

                    {showAdvanced && (
                      <div className="mt-3 grid grid-cols-1 gap-4 rounded-xl border border-stone-200/80 bg-stone-50/70 p-4 sm:grid-cols-2">
                        <Field label="Spent on (expense account)">
                          <Picker
                            value={drAccount}
                            onChange={(value) => { handleDebitChange(value); clearErr('accounts'); }}
                            options={accountOptions}
                            placeholder="Select expense account"
                            invalid={!!fieldErrors.accounts}
                          />
                        </Field>
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium text-slate-700">{creditLabel} (paid from)</p>
                            {filteredByMethod && (
                              <button
                                type="button"
                                onClick={() => setShowAllCredit((v) => !v)}
                                className="text-[11px] font-medium text-forest hover:underline"
                              >
                                {showAllCredit ? 'Filter by method' : 'Show all accounts'}
                              </button>
                            )}
                          </div>
                          <Picker
                            value={crAccount}
                            onChange={(value) => { setCrAccount(value); clearErr('accounts'); }}
                            options={creditPickerOptions}
                            placeholder="Select account"
                            invalid={!!fieldErrors.accounts}
                          />
                          {creditIsDefault && (
                            <p className="mt-1 text-[11px] font-medium text-forest">
                              Default {paymentMethod.toLowerCase()} account.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                </div>

                <aside className="space-y-4 lg:sticky lg:top-28 lg:col-span-4 lg:self-start">
                  <div className="border border-black bg-white px-5 py-5 font-mono text-black shadow-none">
                    <div className="border-b border-black pb-3 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.22em]">Office expense receipt</p>
                      <p className="mt-1 text-xs">Voucher {reference || '—'}</p>
                      <p className="text-xs">{fmtInputDate(date)}</p>
                    </div>
                    <dl className="mt-3 space-y-1.5 text-xs">
                      <div className="flex justify-between gap-3"><dt>Department</dt><dd className="text-right">{departmentName || '—'}</dd></div>
                      <div className="flex justify-between gap-3"><dt>Paid to</dt><dd className="text-right">{paidTo || '—'}</dd></div>
                      <div className="flex justify-between gap-3"><dt>Project</dt><dd className="text-right">{projectName}</dd></div>
                      <div className="flex justify-between gap-3"><dt>Payment</dt><dd className="text-right">{paymentLabel({ paymentMethod, mfsProvider }) || '—'}</dd></div>
                      {paymentMethod === 'MFS' && mfsAccount && (
                        <div className="flex justify-between gap-3"><dt>MFS no.</dt><dd className="text-right">{mfsAccount}</dd></div>
                      )}
                      {paymentRef && (
                        <div className="flex justify-between gap-3"><dt>Txn / ref</dt><dd className="text-right">{paymentRef}</dd></div>
                      )}
                    </dl>
                    <div className="mt-3 border-y border-dashed border-black py-2 text-xs">
                      <div className="mb-1 flex justify-between font-semibold uppercase tracking-wide">
                        <span>Item</span>
                        <span>Amount</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{budgetCategory ? budgetCategoryName : 'Expense category'}</span>
                        <span>{amt > 0 ? money(amt) : '0.00'}</span>
                      </div>
                      {title && <p className="mt-1 text-[11px]">{title}</p>}
                    </div>
                    <div className="mt-3 space-y-1 text-xs">
                      <div className="flex justify-between gap-3"><span>Debit</span><span className="truncate">{drAccount || '—'}</span></div>
                      <div className="flex justify-between gap-3"><span>Credit</span><span className="truncate">{crAccount || '—'}</span></div>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between border-t border-black pt-3">
                      <span className="text-xs font-semibold uppercase tracking-wide">Total</span>
                      <span className="text-lg font-semibold tabular-nums">৳ {amt > 0 ? money(amt) : '0.00'}</span>
                    </div>
                    {words && <p className="mt-2 text-[11px] leading-snug">{words}</p>}
                    {paymentMethod === 'Pay later' && (
                      <p className="mt-2 border border-black px-2 py-1 text-center text-[11px] font-semibold uppercase tracking-wide">Unpaid / due</p>
                    )}
                    {sameAccount && (
                      <p className="mt-2 text-[11px]">The expense account and paid-from account cannot be the same.</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
                    <SpendStat label="Today" value={summary ? `৳${money0(summary.today.total)}` : '—'} hint={summary?.today?.count != null ? `${summary.today.count} entries` : ''} />
                    <SpendStat label="This Month" value={summary ? `৳${money0(summary.month.total)}` : '—'} />
                    <SpendStat label="Pending" value={summary ? `৳${money0(summary.pending.total)}` : '—'} hint={summary?.pending?.count != null ? `${summary.pending.count} waiting` : ''} />
                    <SpendStat label="Due" value={summary ? `৳${money0(summary.due?.total || 0)}` : '—'} hint={summary?.due?.count != null ? `${summary.due.count} unpaid` : ''} />
                  </div>
                  {summary?.byMethod && (
                    <div className={`${cardClass} px-4 py-3 text-xs text-slate-600`}>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Today by payment</p>
                      <div className="grid grid-cols-2 gap-2">
                        {['Cash', 'Bank', 'Cheque', 'MFS', 'Pay later'].map((method) => (
                          <div key={method} className="flex justify-between gap-2">
                            <span>{method}</span>
                            <span className="tabular-nums font-medium text-slate-800">৳{money0(summary.byMethod?.[method]?.total || 0)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className={`${cardClass} px-5 py-4`}>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">Today&apos;s expenses</h2>
                      <Link to="/accounts-module/office-expense-list" className="text-xs font-semibold text-forest hover:underline">
                        View all
                      </Link>
                    </div>
                    {recentRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">No expenses recorded today.</p>
                    ) : (
                      <ul className="divide-y divide-stone-100">
                        {recentRows.map((r, i) => (
                          <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-900">
                                <span className="mr-1.5 text-xs tabular-nums text-slate-400">{i + 1}</span>
                                {r.budgetCategory?.name || '—'}
                              </p>
                              <p className="truncate pl-4 text-xs text-slate-500">{fmtDate(r.date)}{r.paidTo ? ` · ${r.paidTo}` : ''}</p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold tabular-nums text-slate-950">৳ {money0(r.amount)}</p>
                              <div className="mt-1 flex justify-end"><StatusBadge status={r.status} /></div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </aside>
              </div>

              <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/90 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(12,16,22,0.06)] backdrop-blur print:hidden sm:px-6">
                <div className="mx-auto flex w-full max-w-[1440px] items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/accounts-module/office-expense-list')}
                    className={`${btnOutline} min-w-[96px]`}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting} className={`${btnPrimary} min-w-[140px]`}>
                    {submitting ? 'Saving...' : isEdit ? 'Update expense' : 'Save expense'}
                  </button>
                </div>
              </div>
            </form>

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className={`lg:col-span-7 ${cardClass} p-5`}>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Automatic posting</h2>
                    <p className="text-xs text-slate-500">Based on the expense entry. Nothing to post by hand.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowDebitEdit(true);
                      document.getElementById('oe-field-accounts')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="shrink-0 text-xs font-medium text-forest hover:underline"
                  >
                    Change accounts
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
                  <div className="md:col-span-3">
                    <JournalTable drAccount={drAccount} crAccount={crAccount} amount={amt} />
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-forest-100 bg-forest-50 p-3.5 text-xs text-slate-700 md:col-span-2">
                    <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <CheckCircle2 size={14} className="text-forest" /> Accounting Note
                    </p>
                    {sameAccount ? (
                      <p className="flex items-center gap-1.5 font-semibold text-rose-600">
                        <AlertCircle size={13} /> The expense account and paid-from account cannot be the same.
                      </p>
                    ) : entryReady ? (
                      <>
                        <p>Spent on: {drAccount} (৳{money0(amt)})</p>
                        <p>Paid from: {crAccount} (৳{money0(amt)})</p>
                        <p className="font-medium text-emerald-700">
                          {isEdit && statusKey !== 'approved'
                            ? 'Posts to the ledger automatically once an admin approves it.'
                            : autoApprove
                            ? 'Posts to the ledger automatically when you save.'
                            : 'Posts to the ledger automatically once an admin approves it.'}
                        </p>
                      </>
                    ) : (
                      <p className="text-slate-500">Choose an expense category and enter an amount to see the entry.</p>
                    )}
                    {drSource === 'default' && (
                      <p className="text-emerald-700">Expense account filled from the head's default.</p>
                    )}
                    {drSource === 'history' && (
                      <p className="text-slate-500">Expense account filled from your last expense in this head.</p>
                    )}
                    {budgetCategory && !drAccount && !isEdit && drMissing && (
                      <p className="text-amber-700">
                        The saved expense account "{drMissing}" is not in Chart of Accounts, so it was not filled in.
                        Choose an expense account above. To skip this step next time, set a valid default for this head in Budget Categories.
                      </p>
                    )}
                    {budgetCategory && !drAccount && !isEdit && !drMissing && (
                      <p className="text-amber-700">
                        No default expense account for this head. Set one in Budget Categories to skip this step.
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

            <section className={`${cardClass} overflow-hidden`}>
              <div className="flex flex-col gap-4 border-b border-stone-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Daily expenses</h2>
                  <p className="text-xs text-slate-500">
                    {listLoading ? 'Loading expenses...' : `${filteredList.length} in this range`}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-end">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500">From</span>
                    <input type="date" value={listFrom} onChange={(e) => setListFrom(e.target.value)} className={filterInput} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500">To</span>
                    <input type="date" value={listTo} onChange={(e) => setListTo(e.target.value)} className={filterInput} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500">Expense category</span>
                    <select value={listCategory} onChange={(e) => setListCategory(e.target.value)} className={filterInput}>
                      <option value="">All</option>
                      {listCategoryOptions.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500">Status</span>
                    <select value={listStatus} onChange={(e) => setListStatus(e.target.value)} className={filterInput}>
                      <option value="all">All</option>
                      <option value="approved">Posted</option>
                      <option value="pending">Pending</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </label>
                  <label className="col-span-2 block md:col-span-1">
                    <span className="mb-1 block text-[11px] font-medium text-slate-500">Search</span>
                    <span className="relative block">
                      <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={listSearch}
                        onChange={(e) => setListSearch(e.target.value)}
                        placeholder="Reference, payee, head"
                        className={`${filterInput} pl-8 md:w-44`}
                      />
                    </span>
                  </label>
                </div>
              </div>

              <div className="divide-y divide-stone-100 md:hidden">
                {listLoading ? (
                  <p className="py-10 text-center text-xs text-slate-400">Loading expenses...</p>
                ) : filteredList.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">No expenses found for this period.</p>
                ) : (
                  filteredList.slice(0, LIST_PREVIEW_ROWS).map((r) => (
                    <div key={r.id} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{r.budgetCategory?.name || '—'}</p>
                          <p className="truncate text-xs text-slate-500">{r.departmentName || departmentNameForExpense(r, accounts, headGroups) || '—'}{r.paidTo ? ` · ${r.paidTo}` : ''}</p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-950">৳ {money0(r.amount)}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{fmtDate(r.date)}</span>
                          <span>·</span>
                          <span>{paymentLabel(r)}</span>
                          <span className="font-mono text-forest">{r.reference || ''}</span>
                        </div>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="flex justify-end">{renderRowActions(r)}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-100 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2.5 font-semibold">#</th>
                      <th className="px-4 py-2.5 font-semibold">Date</th>
                      <th className="px-4 py-2.5 font-semibold">Department</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold">Paid to</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount (৳)</th>
                      <th className="px-4 py-2.5 font-semibold">Method</th>
                      <th className="px-4 py-2.5 font-semibold">Voucher</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {listLoading ? (
                      <tr>
                        <td colSpan={10} className="py-10 text-center text-xs text-slate-400">Loading expenses...</td>
                      </tr>
                    ) : filteredList.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-10 text-center text-xs text-slate-400">No expenses found for this period.</td>
                      </tr>
                    ) : (
                      filteredList.slice(0, LIST_PREVIEW_ROWS).map((r, i) => (
                        <tr key={r.id} className="transition hover:bg-stone-50/80">
                          <td className="px-4 py-2.5 tabular-nums text-slate-400">{i + 1}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{fmtDate(r.date)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{r.departmentName || departmentNameForExpense(r, accounts, headGroups) || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-800">{r.budgetCategory?.name || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-600">{r.paidTo || '—'}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-950">{money0(r.amount)}</td>
                          <td className="px-4 py-2.5 text-slate-600">{paymentLabel(r)}</td>
                          <td className="px-4 py-2.5 font-mono text-xs text-forest">{r.reference || '—'}</td>
                          <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                          <td className="px-4 py-2.5">{renderRowActions(r)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {!listLoading && filteredList.length > LIST_PREVIEW_ROWS && (
                <div className="flex items-center justify-between border-t border-stone-100 px-5 py-3 text-xs text-slate-500">
                  <span>Showing {LIST_PREVIEW_ROWS} of {filteredList.length} expenses.</span>
                  <Link to="/accounts-module/office-expense-list" className="font-semibold text-forest hover:underline">
                    Open full list
                  </Link>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function VendorSideDropdown({ value, options, onSelect }) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const selected = options.find((o) => String(o.value) === String(value ?? '') && String(value ?? '') !== '');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => String(o.label || '').toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return undefined;
    function onDoc(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setDropUp(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open, filtered]);

  function close() {
    setOpen(false);
    setDropUp(false);
    setQuery('');
  }

  function choose(opt) {
    onSelect(opt.value);
    close();
  }

  function openMenu() {
    const idx = options.findIndex((o) => String(o.value) === String(value ?? ''));
    setActive(idx >= 0 ? idx : 0);
    const rect = rootRef.current?.getBoundingClientRect();
    const spaceBelow = rect ? window.innerHeight - rect.bottom : 999;
    // Leave room for the sticky Cancel / Save bar on small screens.
    setDropUp(spaceBelow < 280);
    setOpen(true);
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    }
  }

  return (
    <div ref={rootRef} className={`relative w-full shrink-0 sm:w-64 ${open ? 'z-50' : ''}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Listed vendor"
        onClick={() => (open ? close() : openMenu())}
        className={`flex h-11 w-full items-center gap-1.5 rounded-lg border bg-white px-3.5 text-left text-sm transition ${
          open ? 'border-forest/40 ring-4 ring-forest/10' : 'border-stone-200 hover:border-forest/30'
        }`}
      >
        <span className={`min-w-0 flex-1 truncate ${selected ? 'text-slate-800' : 'text-slate-400'}`}>
          {selected ? selected.label : 'Listed vendor'}
        </span>
        <ChevronDown size={15} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`absolute left-0 right-0 z-50 w-full overflow-hidden rounded-lg border border-stone-200 bg-white shadow-lg sm:left-auto sm:w-64 ${
          dropUp ? 'bottom-full mb-1' : 'top-full mt-1'
        }`}>
          <div className="relative border-b border-stone-100">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKey}
              placeholder="Search vendors"
              autoComplete="off"
              className="h-10 w-full bg-transparent pl-9 pr-3 text-sm outline-none placeholder:text-slate-400"
            />
          </div>
          <div ref={listRef} role="listbox" aria-label="Listed vendors" className="max-h-48 overflow-y-auto overscroll-contain py-1 sm:max-h-56">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-slate-400">
                {options.length === 0 ? 'No listed vendors' : 'No matches'}
              </p>
            ) : (
              filtered.map((opt, i) => {
                const isSelected = String(opt.value) === String(value ?? '');
                const isActive = i === active;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-active={isActive ? 'true' : 'false'}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(opt)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                      isSelected
                        ? 'bg-forest-50 font-medium text-forest'
                        : isActive
                        ? 'bg-stone-50 text-slate-800'
                        : 'text-slate-700'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check size={14} className="shrink-0 text-forest" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Picker({
  value, onChange, options, placeholder, invalid, createLabel, creating, onCreate, onStartCreate,
  existingRows, clashMessage,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [createWarning, setCreateWarning] = useState('');
  const clashTimer = useRef(null);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const createRef = useRef(null);
  const listRef = useRef(null);

  const selected = options.find((o) => String(o.value) === String(value ?? '') && String(value ?? '') !== '');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label || ''} ${o.group || ''}`.toLowerCase().includes(q));
  }, [options, query]);

  const groupsWithChildren = useMemo(() => {
    const set = new Set();
    options.forEach((o) => {
      if (o.child && o.group) set.add(o.group);
    });
    return set;
  }, [options]);

  useEffect(() => {
    if (!open) return undefined;
    function onDoc(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
        setCreatingOpen(false);
        setNewName('');
      }
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open, filtered]);

  function close() {
    setOpen(false);
    setQuery('');
    setCreatingOpen(false);
    setNewName('');
    setCreateWarning('');
  }

  function choose(opt) {
    onChange(opt.value);
    close();
  }

  function openMenu() {
    const idx = options.findIndex((o) => String(o.value) === String(value ?? ''));
    setActive(idx >= 0 ? idx : 0);
    setOpen(true);
  }

  function startCreate() {
    if (onStartCreate) {
      close();
      onStartCreate(query.trim());
      return;
    }
    setCreatingOpen(true);
    setNewName(query.trim());
    setCreateWarning('');
    window.setTimeout(() => createRef.current?.focus(), 0);
  }

  function scheduleClashCheck(name) {
    window.clearTimeout(clashTimer.current);
    clashTimer.current = window.setTimeout(() => {
      const rows = existingRows || options.map((opt) => ({ id: opt.value, name: opt.label }));
      const clash = findNamedRow(rows, name);
      setCreateWarning(clash && clashMessage ? clashMessage(clash.name) : '');
    }, 250);
  }

  async function submitCreate(e) {
    e?.preventDefault?.();
    if (!onCreate || creating) return;
    const rows = existingRows || options.map((opt) => ({ id: opt.value, name: opt.label }));
    const clash = findNamedRow(rows, newName);
    if (clash && clashMessage) {
      setCreateWarning(clashMessage(clash.name));
      return;
    }
    try {
      await onCreate(newName);
      close();
    } catch {
      /* the page already shows the error */
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[active]) choose(filtered[active]);
      else if (onCreate || onStartCreate) startCreate();
    }
  }

  return (
    <div ref={rootRef} className={`relative ${open ? 'z-40' : ''}`}>
      <div className={`flex h-11 w-full items-center rounded-lg border bg-white transition ${
        invalid ? 'border-rose-300' : open ? 'border-forest/40 ring-4 ring-forest/10' : 'border-stone-200'
      }`}
      >
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => (open ? close() : openMenu())}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center px-3 text-left text-sm"
        >
          <span className={`truncate ${selected ? 'text-slate-800' : 'text-slate-400'}`}>
            {selected ? selected.label : placeholder}
          </span>
        </button>
        {selected && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => { onChange(''); close(); }}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-stone-100 hover:text-slate-600"
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          aria-label={open ? 'Close list' : 'Open list'}
          onClick={() => (open ? close() : openMenu())}
          className="flex h-full shrink-0 items-center pr-2.5 text-slate-400"
        >
          <ChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-lg">
          <div className="relative border-b border-stone-100">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKey}
              placeholder="Search"
              autoComplete="off"
              className="h-10 w-full bg-transparent pl-9 pr-3 text-sm outline-none placeholder:text-slate-400"
            />
          </div>
          <div ref={listRef} role="listbox" className="max-h-56 overflow-y-auto overscroll-contain py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-slate-400">No matches</p>
            ) : (
              filtered.map((opt, i) => {
                const prev = filtered[i - 1];
                const showGroup = Boolean(opt.group) && opt.group !== prev?.group && groupsWithChildren.has(opt.group);
                const isSelected = String(opt.value) === String(value ?? '');
                const isActive = i === active;
                return (
                  <div key={`${opt.group || ''}-${opt.value}-${i}`}>
                    {showGroup && (
                      <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                        {opt.group}
                      </p>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-active={isActive ? 'true' : 'false'}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(opt)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                        opt.child ? 'pl-6' : ''
                      } ${
                        isSelected
                          ? 'bg-forest-50 font-medium text-forest'
                          : isActive
                          ? 'bg-stone-50 text-slate-800'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check size={14} className="shrink-0 text-forest" />}
                    </button>
                  </div>
                );
              })
            )}
          </div>
          {(onCreate || onStartCreate) && (
            <div className="border-t border-stone-100 p-2">
              {creatingOpen ? (
                <div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={createRef}
                      value={newName}
                      onChange={(e) => {
                        setNewName(e.target.value);
                        scheduleClashCheck(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          submitCreate(e);
                        }
                      }}
                      placeholder="New name"
                      autoComplete="off"
                      className="h-9 min-w-0 flex-1 rounded-md border border-stone-200 px-2.5 text-sm outline-none focus:border-forest/40 focus:ring-4 focus:ring-forest/10"
                    />
                    <button
                      type="button"
                      onClick={submitCreate}
                      disabled={creating || !newName.trim() || !!createWarning}
                      className="inline-flex h-9 cursor-pointer items-center rounded-md bg-forest px-3 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {creating ? 'Saving…' : 'Add'}
                    </button>
                  </div>
                  {createWarning && (
                    <p className="mt-1.5 text-xs font-medium text-rose-600">{createWarning}</p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startCreate}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm font-semibold text-forest hover:bg-forest-50"
                >
                  <Plus size={14} />
                  {String(createLabel || 'Create new head').replace(/^\+\s*/, '')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const key = String(status || '').toLowerCase();
  const conf = STATUS[key] || STATUS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${conf.badge}`}>
      <span className={`size-1.5 rounded-full ${conf.dot}`} />
      {conf.label}
    </span>
  );
}

function JournalTable({ drAccount, crAccount, amount }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 text-xs">
      <table className="w-full text-left">
        <thead>
          <tr className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <th className="px-3 py-2 font-semibold">Account head</th>
            <th className="px-3 py-2 text-right font-semibold">Spent on (৳)</th>
            <th className="px-3 py-2 text-right font-semibold">Paid from (৳)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 text-slate-800">
          <tr>
            <td className="max-w-[200px] truncate px-3 py-2.5">{drAccount || 'Expense account not selected'}</td>
            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{amount > 0 ? money0(amount) : '-'}</td>
            <td className="px-3 py-2.5 text-right font-mono text-slate-400">-</td>
          </tr>
          <tr>
            <td className="max-w-[200px] truncate px-3 py-2.5 pl-6">{crAccount || 'Paid-from account not selected'}</td>
            <td className="px-3 py-2.5 text-right font-mono text-slate-400">-</td>
            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{amount > 0 ? money0(amount) : '-'}</td>
          </tr>
          <tr className="bg-stone-50 font-semibold">
            <td className="px-3 py-2.5">Total</td>
            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{amount > 0 ? money0(amount) : '-'}</td>
            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{amount > 0 ? money0(amount) : '-'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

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
    <div className={`${cardClass} space-y-4 p-5`}>
      <h2 className="text-sm font-semibold text-slate-900">Approval workflow</h2>

      <div className="flex items-start">
        {steps.map((step, i) => (
          <div key={step.label} className="relative min-w-0 flex-1">
            {i > 0 && (
              <div
                className={`absolute right-1/2 top-3.5 h-0.5 w-full ${
                  states[i] === 'todo' ? 'bg-slate-200' : states[i] === 'rejected' ? 'bg-rose-300' : 'bg-emerald-300'
                }`}
              />
            )}
            <div className="relative flex flex-col items-center px-1 text-center">
              <div className={`z-10 flex size-7 items-center justify-center rounded-full ${dotClass[states[i]]}`}>
                {states[i] === 'done' ? (
                  <Check size={14} strokeWidth={3} />
                ) : states[i] === 'rejected' ? (
                  <XCircle size={14} />
                ) : states[i] === 'current' ? (
                  <Clock size={14} />
                ) : (
                  <span className="size-1.5 rounded-full bg-slate-400" />
                )}
              </div>
              <p className="mt-1.5 text-[11px] font-semibold leading-tight text-slate-800">{step.label}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-slate-400">{step.sub}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-stone-100 pt-3">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Quick actions</h3>
        {!hasId ? (
          <p className="text-xs text-slate-500">Actions appear here once the expense is saved.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {isAdmin && pending ? (
              <button
                type="button"
                disabled={acting}
                onClick={() => onStatus(item, 'approved')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white transition hover:bg-forest-900 disabled:opacity-50"
              >
                <Check size={14} /> Approve
              </button>
            ) : (
              <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-slate-500">
                <Lock size={13} /> {s === 'approved' ? 'Posted' : s === 'rejected' ? 'Rejected' : 'Awaiting admin'}
              </span>
            )}
            <button
              type="button"
              disabled={!canEdit}
              onClick={onEdit}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50 disabled:opacity-40"
            >
              <Pencil size={13} /> Edit
            </button>
            <button
              type="button"
              disabled={!canEdit || acting}
              onClick={onDelete}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50 disabled:opacity-40"
            >
              <Trash2 size={13} /> Delete
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50"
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
    <div className="space-y-2 rounded-xl border border-stone-200/80 bg-stone-50/90 p-3.5 font-mono text-xs">
      <div className="flex items-center justify-between border-b border-stone-200/60 pb-1.5">
        <span className="font-bold text-slate-400">TYPE / ACCOUNT</span>
        <span className="font-bold text-slate-400">AMOUNT</span>
      </div>
      <div className="flex items-center justify-between text-slate-800">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-amber-50 px-1 font-bold text-amber-700">On</span>
          <span className="truncate">{drAccount || 'Expense account not selected'}</span>
        </div>
        <span className="ml-2 shrink-0 font-bold text-slate-900">৳ {money(amount)}</span>
      </div>
      <div className="flex items-center justify-between text-slate-800">
        <div className="flex min-w-0 items-center gap-2 pl-2">
          <span className="rounded bg-emerald-50 px-1 font-bold text-emerald-700">From</span>
          <span className="truncate">{crAccount || 'Paid-from account not selected'}</span>
        </div>
        <span className="ml-2 shrink-0 font-bold text-slate-900">৳ {money(amount)}</span>
      </div>
      {children}
    </div>
  );
}

function BudgetMeter({ info, amount }) {
  if (!info) return null;

  if (!info.hasBudget || !(info.allocated > 0)) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-stone-200/80 bg-stone-50 px-3 py-2.5 text-xs text-slate-500">
        <HelpCircle size={15} className="shrink-0 text-slate-400" />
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
    <div className="space-y-2 rounded-lg border border-stone-200/80 bg-stone-50 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
        <span className="flex items-center gap-1.5">
          <TrendingUp size={14} className="text-forest" />
          Budget status ({monthLabel})
        </span>
        <span className={over ? 'text-rose-600' : 'text-slate-600'}>
          {over
            ? `Exceeds by ৳${money0(after - allocated)}`
            : `৳${money0(allocated - after)} remaining`}
        </span>
      </div>

      <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div className="bg-slate-400" style={{ width: `${spentPct}%` }} />
        <div
          className={over ? 'animate-pulse bg-rose-500' : 'bg-forest'}
          style={{ width: `${thisPct}%` }}
        />
      </div>

      <div className="flex justify-between text-[11px] text-slate-500">
        <span>Spent: ৳{money0(spent)}</span>
        <span>Allocated: ৳{money0(allocated)}</span>
      </div>

      {info.budgetStatus && info.budgetStatus !== 'Approved' && (
        <p className="text-[11px] font-medium text-amber-700">
          Note: This month's budget is {String(info.budgetStatus).toLowerCase()}, pending final
          approval.
        </p>
      )}
    </div>
  );
}

function Field({ label, required, error, anchor, hint, children, className = '' }) {
  return (
    <div id={anchor ? `oe-field-${anchor}` : undefined} className={className}>
      <label className={labelClass}>
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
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

function FactTile({ label, value, hint, accent }) {
  return (
    <div className="min-w-0 rounded-xl border border-stone-100 bg-stone-50/80 px-3.5 py-3">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-base font-semibold ${accent ? 'text-forest' : 'text-slate-950'}`}>{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-slate-400" title={hint}>{hint}</p>}
    </div>
  );
}

function SpendStat({ label, value, hint }) {
  return (
    <div className={`${cardClass} min-w-0 px-3.5 py-3.5`}>
      <p className="truncate text-[11px] font-medium text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold tabular-nums tracking-tight text-slate-950">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function ViewField({ label, value, mono, capitalize }) {
  return (
    <div>
      <p className={labelClass}>{label}</p>
      <p className={`text-sm text-slate-800 ${mono ? 'font-mono' : ''} ${capitalize ? 'capitalize' : ''}`}>
        {value || '-'}
      </p>
    </div>
  );
}
