const router = require('express').Router();
const { Op, fn, col, literal } = require('sequelize');
const auth = require('../middleware/auth');
const Project = require('../models/Project');
const Expense = require('../models/Expense');
const Voucher = require('../models/Voucher');
const VoucherApproval = require('../models/VoucherApproval');
const BankAccount = require('../models/BankAccount');
const Property = require('../models/Property');
const Party = require('../models/Party');
const { Comment, CommentAttachment, BudgetCategory, MonthlyBudget, OfficeExpense, EmployeeAdvance } = require('../models/associations');
const ChartOfAccount = require('../models/ChartOfAccount');
const Sale = require('../models/Sale');
const Purchase = require('../models/Purchase');
const MaterialRequisition = require('../models/MaterialRequisition');
const ServiceRequisition = require('../models/ServiceRequisition');
const MaterialUsage = require('../models/MaterialUsage');
const Task = require('../models/Task');

// Helper: date range for a TimeFilterTabs-style range key
function getRangeBounds(range) {
  const now = new Date();
  const start = new Date(now);
  switch (range) {
    case 'weekly':
      start.setDate(now.getDate() - 7);
      break;
    case 'monthly':
      start.setMonth(now.getMonth() - 1);
      break;
    case 'yearly':
      start.setFullYear(now.getFullYear() - 1);
      break;
    case 'all':
      return null; // no lower bound
    case 'today':
    default:
      start.setHours(0, 0, 0, 0);
      break;
  }
  return { [Op.gte]: start };
}

// Maps the main dashboard's 30d/6m/12m range toggle to a month window.
// Kept separate from getRangeBounds() above, which uses a different
// vocabulary (today/weekly/monthly/yearly/all) for the Accounts dashboard.
function monthsForRange(range) {
  switch (range) {
    case '30d': return 1;
    case '6m': return 6;
    case '12m':
    default: return 12;
  }
}

// Prefer ?range=30d|6m|12m; fall back to ?months=1|6|12 (what the main
// dashboard sends). monthsForRange() defaults to 12, so it must only be used
// when a range was actually given, or ?months would always be ignored.
function monthsFromQuery(query = {}) {
  if (query.range) return monthsForRange(query.range);
  const m = Number(query.months);
  return Number.isFinite(m) && m > 0 ? Math.min(m, 60) : 12;
}

// Read-only helpers so a missing table/column returns 0 instead of a 500.
const safeCount = (Model, options) => (Model ? Model.count(options).catch(() => 0) : Promise.resolve(0));
const safeSum = (Model, field, options) =>
  (Model ? Model.sum(field, options).then((v) => Number(v) || 0).catch(() => 0) : Promise.resolve(0));

// Last N calendar months as 'YYYY-MM' keys plus short labels, oldest first.
function lastMonths(n) {
  const keys = [];
  const labels = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    labels.push(d.toLocaleString('en-US', { month: 'short' }));
  }
  return { keys, labels };
}

// Sums `field` per createdAt month for the last N months.
async function monthlyTotals(Model, field, n) {
  const { keys } = lastMonths(n);
  const since = new Date();
  since.setMonth(since.getMonth() - (n - 1), 1);
  since.setHours(0, 0, 0, 0);
  const rows = await Model.findAll({
    attributes: [
      [fn('DATE_FORMAT', col('createdAt'), '%Y-%m'), 'month'],
      [fn('SUM', col(field)), 'total'],
    ],
    where: { createdAt: { [Op.gte]: since } },
    group: [literal('month')],
    raw: true,
  }).catch(() => []);
  const byMonth = Object.fromEntries(rows.map((r) => [r.month, Number(r.total) || 0]));
  return keys.map((k) => byMonth[k] || 0);
}

// Top stat cards: Expenses / Material Req / Service Req / Sales / Purchases / Receipt
router.get('/summary', auth, async (req, res) => {
  try {
    const [expenses, receipt, materialReq, serviceReq, sales, purchases] = await Promise.all([
      Expense.sum('amount').then((v) => v || 0),
      Voucher.sum('amount', { where: { type: 'Receipt' } }).then((v) => v || 0),
      safeCount(MaterialRequisition),
      safeCount(ServiceRequisition),
      safeSum(Sale, 'grandTotal'),
      safeSum(Purchase, 'grandTotal'),
    ]);

    res.json({ expenses, materialReq, serviceReq, sales, purchases, receipt });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Accounts module dashboard stat cards:
// Total Expense (sum) / Payment / Sales / Purchases / Receipt / Journal (counts)
// Accepts ?range=today|weekly|monthly|yearly|all (defaults to today, matches the
// Today/Weekly/Monthly/Yearly/All tabs in the UI).
router.get('/accounts-summary', auth, async (req, res) => {
  try {
    const dateFilter = getRangeBounds(req.query.range);
    const dateWhere = dateFilter ? { date: dateFilter } : {};

    const totalExpense = await Expense.sum('amount', { where: dateWhere }) || 0;
    const payment = await Voucher.count({ where: { type: 'Payment', ...dateWhere } });
    const receipt = await Voucher.count({ where: { type: 'Receipt', ...dateWhere } });
    const journal = await Voucher.count({ where: { type: 'Journal', ...dateWhere } });

    // NOTE: Sale/Purchase models weren't shared with this task, so if their date
    // column isn't literally `date`, adjust dateWhere's key below to match.
    const sales = await Sale.count({ where: dateWhere }).catch(() => 0);
    const purchases = await Purchase.count({ where: dateWhere }).catch(() => 0);

    res.json({ totalExpense, payment, sales, purchases, receipt, journal });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Project progress cards
router.get('/projects', auth, async (req, res) => {
  try {
    const projects = await Project.findAll({ order: [['createdAt', 'DESC']], limit: 10 });
    const result = projects.map((p) => ({
      _id: p.id,
      name: p.name,
      image: p.image || null,
      location: p.location || '',
      status: p.status === 'Active' ? 'ON TRACK' : p.status,
      percentComplete: p.totalTask > 0 ? Math.round((p.completeTask / p.totalTask) * 100) : 0,
      months: 0, // TODO: no start/end month calc source yet
      totalTasks: p.totalTask || 0,
      completedTasks: p.completeTask || 0,
      workers: 0,     // TODO: no workers/assignment count source yet
      dueDate: p.endDate || null,
    }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Expense donut chart. Accepts ?months=1|6|12 (defaults to 12) so the
// dashboard's 30 Days / 6 Months / 12 Months toggle actually changes the window.
router.get('/expense-chart', auth, async (req, res) => {
  try {
    const months = monthsFromQuery(req.query);
    const since = new Date();
    since.setMonth(since.getMonth() - months);

    const rows = await Expense.findAll({
      attributes: [
        [fn('DATE_FORMAT', col('date'), '%Y-%m'), 'month'],
        [fn('SUM', col('amount')), 'total'],
      ],
      where: { date: { [Op.gte]: since } },
      group: [literal('month')],
      order: [[literal('month'), 'ASC']],
    });

    // `name`/`value` are aliases for the frontend's expense-breakdown legend,
    // which reads c.name ?? c.category and c.value ?? c.amount — neither of
    // which matched `month`/`total` before, so the legend/percentages were
    // silently blank. Kept `month`/`total` too, in case anything else reads them.
    res.json(rows.map((r) => {
      const month = r.get('month');
      const total = Number(r.get('total')) || 0;
      return { month, total, name: month, value: total };
    }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Inflow vs Outflow bar chart. Accepts ?months=1|6|12 (defaults to 12).
router.get('/inflow-outflow', auth, async (req, res) => {
  try {
    const months = monthsFromQuery(req.query);
    const since = new Date();
    since.setMonth(since.getMonth() - months);

    const inflowRows = await Voucher.findAll({
      attributes: [
        [fn('DATE_FORMAT', col('date'), '%Y-%m'), 'month'],
        [fn('SUM', col('amount')), 'total'],
      ],
      where: { type: 'Receipt', date: { [Op.gte]: since } },
      group: [literal('month')],
      order: [[literal('month'), 'ASC']],
    });
    const outflowRows = await Voucher.findAll({
      attributes: [
        [fn('DATE_FORMAT', col('date'), '%Y-%m'), 'month'],
        [fn('SUM', col('amount')), 'total'],
      ],
      where: { type: 'Payment', date: { [Op.gte]: since } },
      group: [literal('month')],
      order: [[literal('month'), 'ASC']],
    });

    const labels = [...new Set([...inflowRows, ...outflowRows].map((r) => r.get('month')))].sort();
    const inflow = labels.map((m) => Number(inflowRows.find((r) => r.get('month') === m)?.get('total')) || 0);
    const outflow = labels.map((m) => Number(outflowRows.find((r) => r.get('month') === m)?.get('total')) || 0);

    res.json({ labels, inflow, outflow });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Cash Bank Balance table
router.get('/bank-balances', auth, async (req, res) => {
  try {
    const accounts = await BankAccount.findAll({ order: [['lastUpdated', 'DESC']] });
    const total = accounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
    res.json({ accounts, total });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Pending Cheque table (from vouchers with a bank + cheque date, awaiting reconciliation)
router.get('/pending-cheques', auth, async (req, res) => {
  try {
    const cheques = await Voucher.findAll({
      where: {
        chequeDate: { [Op.ne]: null },
        reconciliationStatus: 'Pending',
      },
      include: [{ model: BankAccount, as: 'bank', attributes: ['id', 'name'] }],
      order: [['chequeDate', 'DESC']],
    });

    res.json(cheques.map((c) => ({
      _id: c.id,
      voucherNo: c.voucherNo,
      description: c.narration,
      bank: c.bank?.name || c.bankId || '-',
      date: c.date,
      chequeDate: c.chequeDate,
      amount: c.amount,
      status: c.reconciliationStatus,
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Unsold Property list
router.get('/unsold-properties', auth, async (req, res) => {
  try {
    const properties = await Property.findAll({ where: { sold: false } });
    res.json(properties);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Pending Voucher/Invoice feed
router.get('/pending-vouchers', auth, async (req, res) => {
  try {
    const vouchers = await Voucher.findAll({
      where: { status: 'pending' },
      include: [
        { model: Project, as: 'project', attributes: ['id', 'name'] },
        { model: Party, as: 'contact', attributes: ['id', 'name'] },
        { model: VoucherApproval },
      ],
      order: [['createdAt', 'DESC']],
      limit: 10,
    });

    const result = vouchers.map((v) => ({
      _id: v.id,
      type: v.type,
      amount: v.amount,
      project: v.project?.name || '-',
      contact: v.contact?.name || '',
      description: v.narration || `${v.type} — ${v.contact?.name || v.project?.name || v.voucherNo}`,
      reference: v.voucherNo,
      addedBy: v.addedBy,
      date: v.date,
      // NOTE: VoucherApproval field names weren't shared with this task -
      // adjust `name`/`approved` below to match its actual columns.
      approvals: (v.VoucherApprovals || []).map((a) => ({
        name: a.approverName || a.name || 'Approver',
        approved: a.status === 'approved' || a.approved === true,
      })),
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approve a pending voucher — marks it approved so it drops off the pending
// feed. Uses the same `status: 'pending'` field the feed above filters on,
// rather than VoucherApproval (whose exact columns weren't confirmed), so
// this works regardless of how per-approver approval rows are structured.
router.patch('/pending-vouchers/:id/approve', auth, async (req, res) => {
  try {
    const voucher = await Voucher.findByPk(req.params.id);
    if (!voucher) return res.status(404).json({ message: 'Not found' });
    if (voucher.status !== 'pending') {
      return res.status(400).json({ message: 'This voucher is not pending' });
    }
    voucher.status = 'approved';
    await voucher.save();
    res.json({ approved: true, id: voucher.id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Latest Comments
router.get('/comments', auth, async (req, res) => {
  try {
    const comments = await Comment.findAll({
      include: [{ model: CommentAttachment }],
      order: [['createdAt', 'DESC']],
      limit: 10,
    });
    res.json(comments);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Office & Payroll overview panel: current-month office budget totals
// (allocated / spent / remaining, across all top-level BudgetCategory rows),
// the "Payroll" category's own allocation for the month (matched by name —
// requires a top-level Budget Category literally named containing "payroll"),
// total disbursed employee advances/loans, and vendor/customer counts.
router.get('/office-overview', auth, async (req, res) => {
  try {
    const now = new Date();
    const year = Number(req.query.year) || now.getFullYear();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 1);

    const allCategories = await BudgetCategory.findAll();
    const topCategories = allCategories.filter((c) => !c.parentId);
    const subsByParent = {};
    allCategories.forEach((c) => {
      if (c.parentId) (subsByParent[c.parentId] = subsByParent[c.parentId] || []).push(c);
    });

    const budgets = await MonthlyBudget.findAll({ where: { year, month } });
    const budgetByCategory = Object.fromEntries(budgets.map((b) => [b.budgetCategoryId, b]));

    async function spentFor(categoryId) {
      const spent = await OfficeExpense.sum('amount', {
        where: { budgetCategoryId: categoryId, status: 'approved', date: { [Op.gte]: startDate, [Op.lt]: endDate } },
      });
      return Number(spent) || 0;
    }

    let allocatedTotal = 0;
    let spentTotal = 0;
    let payroll = null;

    for (const cat of topCategories) {
      const subs = subsByParent[cat.id] || [];
      const ownSpent = await spentFor(cat.id);
      let subSpentTotal = 0;
      for (const s of subs) {
        subSpentTotal += await spentFor(s.id);
      }
      const spentAmount = ownSpent + subSpentTotal;
      const budget = budgetByCategory[cat.id];
      const allocatedAmount = budget ? Number(budget.allocatedAmount) : 0;

      allocatedTotal += allocatedAmount;
      spentTotal += spentAmount;

      // "Payroll" or "Salary" top-level category feeds the payroll figure.
      if (cat.name && /payroll|salary/i.test(cat.name)) {
        payroll = {
          categoryName: cat.name,
          allocatedAmount,
          spentAmount,
          remainingAmount: allocatedAmount - spentAmount,
        };
      }
    }

    const disbursedAdvances = await EmployeeAdvance.sum('amount', {
      where: { status: { [Op.in]: ['Disbursed', 'Completed'] } },
    }).catch(() => 0) || 0;

    const vendors = await ChartOfAccount.count({ where: { contactType: 'Supplier' } });
    const customers = await ChartOfAccount.count({ where: { contactType: 'Customer' } });

    res.json({
      year,
      month,
      officeTotals: {
        allocatedAmount: allocatedTotal,
        spentAmount: spentTotal,
        remainingAmount: allocatedTotal - spentTotal,
      },
      payroll, // null if no "Payroll" category exists yet
      disbursedAdvances,
      vendors,
      customers,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// --- Project module dashboard endpoints ---

router.get('/project-summary', auth, async (req, res) => {
  try {
    const [totalProject, runningProject, unsoldFlatLand, materialReq, serviceReq, task] = await Promise.all([
      Project.count(),
      Project.count({ where: { status: 'Active' } }),
      Property.count({ where: { sold: false } }),
      safeCount(MaterialRequisition),
      safeCount(ServiceRequisition),
      safeCount(Task),
    ]);

    res.json({ totalProject, runningProject, materialReq, serviceReq, task, unsoldFlatLand });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/project-status-summary', auth, async (req, res) => {
  try {
    const total = await Project.count();
    const onTrack = await Project.count({ where: { status: 'Active' } });
    const atRisk = 0;   // TODO: no delay-tracking field yet
    const inTrouble = 0; // TODO
    res.json({ total, onTrack, atRisk, inTrouble });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/project-progress', auth, async (req, res) => {
  try {
    const projects = await Project.findAll();
    const result = projects.map((p) => ({
      name: p.name,
      runningProgress: p.totalTask > 0 ? Math.round((p.completeTask / p.totalTask) * 100) : 0,
      financialProgress: 0, // TODO: needs cost-vs-budget calc like project.js reports
    }));
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// --- Inventory module dashboard endpoints ---

router.get('/inventory-summary', auth, async (req, res) => {
  try {
    const [customers, suppliers, materialReq, serviceReq, purchases, sales] = await Promise.all([
      ChartOfAccount.count({ where: { contactType: 'Customer' } }),
      ChartOfAccount.count({ where: { contactType: 'Supplier' } }),
      safeCount(MaterialRequisition),
      safeCount(ServiceRequisition),
      safeCount(Purchase),
      safeCount(Sale),
    ]);

    res.json({ customers, suppliers, materialReq, serviceReq, purchases, sales });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/overflow-material', auth, async (req, res) => {
  res.json([]); // TODO: no Materials/BOQ usage model yet
});

// Purchase grand total per month (by createdAt) for the last 12 months.
router.get('/purchase-chart', auth, async (req, res) => {
  try {
    const { labels } = lastMonths(12);
    const values = await monthlyTotals(Purchase, 'grandTotal', 12);
    if (!values.some((v) => v > 0)) return res.json({ labels: [], values: [] });
    res.json({ labels, values });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Purchases vs material usage (grand totals per createdAt month, last 6 months).
router.get('/purchase-vs-consumption', auth, async (req, res) => {
  try {
    const { labels } = lastMonths(6);
    const [purchase, consumption] = await Promise.all([
      monthlyTotals(Purchase, 'grandTotal', 6),
      monthlyTotals(MaterialUsage, 'grandTotal', 6),
    ]);
    if (![...purchase, ...consumption].some((v) => v > 0)) {
      return res.json({ labels: [], purchase: [], consumption: [] });
    }
    res.json({ labels, purchase, consumption });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ===== Executive dashboard (/dashboard) — read-only aggregates =====
// Added for the admin overview page; existing endpoints above are unchanged
// because the Accounts / Project / Inventory dashboards still use them.
const ReceiptVoucher = require('../models/ReceiptVoucher');
const PaymentVoucher = require('../models/PaymentVoucher');
const Flat = require('../models/Flat');
const ActivityLog = require('../models/ActivityLog');

// Rows that still count (pending or approved), i.e. not rejected.
const notRejected = () => ({
  [Op.or]: [{ status: null }, { status: { [Op.notIn]: ['rejected', 'Rejected'] } }],
});

// Chart buckets: 30 daily buckets for a 1-month window, else calendar months.
function flowBuckets(months) {
  const now = new Date();
  const pad = (v) => String(v).padStart(2, '0');
  const keys = [];
  const labels = [];
  if (months <= 1) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    for (let i = 0; i < 30; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
      labels.push(`${d.getDate()} ${d.toLocaleString('en-US', { month: 'short' })}`);
    }
    return { start, fmt: '%Y-%m-%d', keys, labels };
  }
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  for (let i = 0; i < months; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    labels.push(`${d.toLocaleString('en-US', { month: 'short' })} '${String(d.getFullYear()).slice(2)}`);
  }
  return { start, fmt: '%Y-%m', keys, labels };
}

// ---- Custom date window (?from=YYYY-MM-DD&to=YYYY-MM-DD) ----
// `end` is exclusive (the day after `to`), so a whole last day is included.
const dateWindow = (start, end) => (end ? { [Op.gte]: start, [Op.lt]: end } : { [Op.gte]: start });

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ymdParse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

// Returns { from, to, days } for a valid window, null when no window was
// asked for, and { error } when it is invalid (so the API answers 400).
function parseWindow(query = {}) {
  if (!query.from && !query.to) return null;
  const { from, to } = query;
  if (!YMD.test(String(from)) || !YMD.test(String(to))) return { error: 'from and to must be YYYY-MM-DD' };
  const a = ymdParse(from);
  const b = ymdParse(to);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || ymdOf(a) !== from || ymdOf(b) !== to) {
    return { error: 'from and to must be real dates' };
  }
  if (b < a) return { error: 'to must be on or after from' };
  const days = Math.round((b - a) / 86400000) + 1;
  if (days > 1830) return { error: 'The date range is too long (max 5 years)' };
  return { from, to, days };
}

// Chart buckets for a window: one per day up to 62 days, else per calendar month.
function windowBuckets({ from, to, days }) {
  const a = ymdParse(from);
  const b = ymdParse(to);
  const pad = (v) => String(v).padStart(2, '0');
  const keys = [];
  const labels = [];
  const end = ymdOf(new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1));
  if (days <= 62) {
    for (let i = 0; i < days; i += 1) {
      const d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i);
      keys.push(ymdOf(d));
      labels.push(`${d.getDate()} ${d.toLocaleString('en-US', { month: 'short' })}`);
    }
    return { start: from, end, fmt: '%Y-%m-%d', keys, labels };
  }
  const first = new Date(a.getFullYear(), a.getMonth(), 1);
  const last = new Date(b.getFullYear(), b.getMonth(), 1);
  for (let d = first; d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    labels.push(`${d.toLocaleString('en-US', { month: 'short' })} '${String(d.getFullYear()).slice(2)}`);
  }
  return { start: from, end, fmt: '%Y-%m', keys, labels };
}

async function bucketSums(Model, where, fmt, start, end) {
  if (!Model) return {};
  const rows = await Model.findAll({
    attributes: [[fn('DATE_FORMAT', col('date'), fmt), 'k'], [fn('SUM', col('amount')), 't']],
    where: { ...where, date: dateWindow(start, end) },
    group: [literal('k')],
    raw: true,
  }).catch(() => []);
  return Object.fromEntries(rows.map((r) => [r.k, Number(r.t) || 0]));
}

// GET /dashboard/executive?months=1|6|12  or  ?from=YYYY-MM-DD&to=YYYY-MM-DD
// receipts / expenses: all-time totals, or totals inside from..to when a
//   window is given (rejected excluded). `allTime` always carries the all-time pair.
//   receipts = ledger Receipt vouchers + Receipt Voucher module
//   expenses = general Expense + Office Expense
// cashflow: every bucket in the window (zeros included), inflow = receipts,
//   outflow = ledger Payment vouchers + Payment Voucher module.
// expenseMix: window spend by category (office expenses rolled up to their
//   top-level budget category, general expenses by their category).
router.get('/executive', auth, async (req, res) => {
  try {
    // Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD drives every figure; without it
    // the old ?months=1|6|12 behaviour is unchanged.
    const win = parseWindow(req.query);
    if (win && win.error) return res.status(400).json({ message: win.error });
    const months = monthsFromQuery(req.query);
    const b = win ? windowBuckets(win) : flowBuckets(months);
    const inWindow = win ? { date: dateWindow(b.start, b.end) } : {};
    const [vIn, rvIn, vOut, pvOut, vReceipts, rvReceipts, expTotal, oeTotal, oeRows, expRows, cats] = await Promise.all([
      bucketSums(Voucher, { type: 'Receipt', ...notRejected() }, b.fmt, b.start, b.end),
      bucketSums(ReceiptVoucher, notRejected(), b.fmt, b.start, b.end),
      bucketSums(Voucher, { type: 'Payment', ...notRejected() }, b.fmt, b.start, b.end),
      bucketSums(PaymentVoucher, notRejected(), b.fmt, b.start, b.end),
      safeSum(Voucher, 'amount', { where: { type: 'Receipt', ...notRejected() } }),
      safeSum(ReceiptVoucher, 'amount', { where: notRejected() }),
      safeSum(Expense, 'amount', { where: notRejected() }),
      safeSum(OfficeExpense, 'amount', { where: notRejected() }),
      OfficeExpense.findAll({
        attributes: ['budgetCategoryId', [fn('SUM', col('amount')), 't']],
        where: { ...notRejected(), date: dateWindow(b.start, b.end) },
        group: ['budgetCategoryId'],
        raw: true,
      }).catch(() => []),
      Expense.findAll({
        attributes: ['category', [fn('SUM', col('amount')), 't']],
        where: { ...notRejected(), date: dateWindow(b.start, b.end) },
        group: ['category'],
        raw: true,
      }).catch(() => []),
      BudgetCategory.findAll({ raw: true }).catch(() => []),
    ]);

    // Totals for the chosen window (all-time totals above stay as `allTime`).
    let period = null;
    if (win) {
      const [pv, prv, pe, poe] = await Promise.all([
        safeSum(Voucher, 'amount', { where: { type: 'Receipt', ...notRejected(), ...inWindow } }),
        safeSum(ReceiptVoucher, 'amount', { where: { ...notRejected(), ...inWindow } }),
        safeSum(Expense, 'amount', { where: { ...notRejected(), ...inWindow } }),
        safeSum(OfficeExpense, 'amount', { where: { ...notRejected(), ...inWindow } }),
      ]);
      period = { receipts: pv + prv, expenses: pe + poe };
    }

    const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
    const topName = (id) => {
      let c = catById[id];
      for (let i = 0; c && c.parentId && catById[c.parentId] && i < 10; i += 1) c = catById[c.parentId];
      return (c && c.name) || 'Office budget';
    };
    const mix = {};
    oeRows.forEach((r) => {
      const name = topName(r.budgetCategoryId);
      mix[name] = (mix[name] || 0) + (Number(r.t) || 0);
    });
    expRows.forEach((r) => {
      const name = String(r.category || '').trim() || 'General';
      mix[name] = (mix[name] || 0) + (Number(r.t) || 0);
    });

    const allTime = { receipts: vReceipts + rvReceipts, expenses: expTotal + oeTotal };
    res.json({
      months,
      ...(win ? { from: win.from, to: win.to, days: win.days, bucket: b.fmt === '%Y-%m-%d' ? 'day' : 'month' } : {}),
      receipts: period ? period.receipts : allTime.receipts,
      expenses: period ? period.expenses : allTime.expenses,
      allTime,
      cashflow: {
        labels: b.labels,
        inflow: b.keys.map((k) => (vIn[k] || 0) + (rvIn[k] || 0)),
        outflow: b.keys.map((k) => (vOut[k] || 0) + (pvOut[k] || 0)),
      },
      expenseMix: Object.entries(mix)
        .filter(([, v]) => v > 0)
        .map(([name, value]) => ({ name, value }))
        .sort((x, y) => y.value - x.value),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /dashboard/recent-activity — activity log + comments, newest first.
router.get('/recent-activity', auth, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 10, 30);
    const [logs, comments] = await Promise.all([
      ActivityLog.findAll({ where: { module: { [Op.ne]: 'Auth' } }, order: [['createdAt', 'DESC']], limit, raw: true }).catch(() => []),
      Comment.findAll({ order: [['createdAt', 'DESC']], limit, raw: true }).catch(() => []),
    ]);
    const items = [
      ...logs.map((l) => ({
        _id: `log-${l.id}`,
        user: l.performedBy || 'System',
        type: l.action || '',
        message: l.message || '',
        module: l.module || '',
        amount: l.amount ?? null,
        createdAt: l.createdAt,
      })),
      ...comments.map((c) => ({
        _id: `comment-${c.id}`,
        user: c.user || 'User',
        type: 'Comment',
        message: [c.title, c.comment].filter(Boolean).join(' \u2014 '),
        module: '',
        amount: null,
        createdAt: c.createdAt,
      })),
    ]
      .sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))
      .slice(0, limit);
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /dashboard/unsold-units — flats / land not sold yet (Inventory > Flat).
router.get('/unsold-units', auth, async (req, res) => {
  try {
    const flats = await Flat.findAll({ where: { status: { [Op.ne]: 'Sold' } }, order: [['id', 'DESC']], raw: true });
    const ids = [...new Set(flats.map((f) => f.projectId).filter(Boolean))];
    const projects = ids.length ? await Project.findAll({ where: { id: ids }, attributes: ['id', 'name'], raw: true }) : [];
    const projectName = Object.fromEntries(projects.map((p) => [p.id, p.name]));
    res.json(flats.map((f) => ({
      _id: f.id,
      unit: f.unit || f.flatLandNo || f.code || `Unit ${f.id}`,
      project: projectName[f.projectId] || '',
      type: [f.size ? `${f.size} sft` : '', f.bedroom ? `${f.bedroom} bed` : ''].filter(Boolean).join(' \u00b7 '),
      price: Number(f.grandTotal) || Number(f.price) || 0,
      status: f.status || 'Available',
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Module dashboards only (Project, Inventory, Accounts). The company overview
// keeps using the handlers above and does not read these.
const { inventoryBoard, accountsBoard, projectBoard } = require('../utils/moduleDash');

router.get('/inventory-board', auth, async (req, res) => {
  try {
    res.json(await inventoryBoard(req.query.range));
  } catch (err) {
    console.error('GET /dashboard/inventory-board failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/accounts-board', auth, async (req, res) => {
  try {
    res.json(await accountsBoard(req.query.range));
  } catch (err) {
    console.error('GET /dashboard/accounts-board failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/project-board', auth, async (req, res) => {
  try {
    res.json(await projectBoard(req.query.range));
  } catch (err) {
    console.error('GET /dashboard/project-board failed:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;