// Figures for the Project, Inventory, Accounts, HRM and CRM dashboards.
// The company overview (/dashboard) and Live Control Center do not call this.
const { Op } = require('sequelize');
const T = require('./dhakaTime');

const num = (v) => Number(v) || 0;
const notRejected = () => ({
  [Op.or]: [{ status: null }, { status: { [Op.notIn]: ['rejected', 'Rejected'] } }],
});

function rangeWindow(range) {
  const today = T.todayStr();
  const key = String(range || 'all').toLowerCase();
  if (key === 'today') return { range: 'today', from: today, to: today, label: 'Today' };
  if (key === 'weekly') return { range: 'weekly', from: T.addDays(today, -6), to: today, label: 'Last 7 days' };
  if (key === 'monthly') return { range: 'monthly', from: `${today.slice(0, 7)}-01`, to: today, label: 'This month' };
  if (key === 'yearly') return { range: 'yearly', from: `${today.slice(0, 4)}-01-01`, to: today, label: 'This year' };
  return { range: 'all', from: null, to: null, label: 'All time' };
}

// DATETIME columns: [start, end) of the Dhaka calendar days in the window.
function dateWhere(from, to) {
  if (!from && !to) return {};
  const start = from ? T.dayBounds(from).start : new Date(0);
  const end = to ? T.dayBounds(to).end : new Date('2100-01-01T00:00:00+06:00');
  return { date: { [Op.gte]: start, [Op.lt]: end } };
}

// Document dates stored as YYYY-MM-DD strings (purchases, sales, usage).
function ymdWhere(from, to) {
  if (!from && !to) return {};
  const date = {};
  if (from) date[Op.gte] = from;
  if (to) date[Op.lte] = to;
  return { date };
}

function ymdOf(value) {
  if (!value) return '';
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}/.test(s) && s.indexOf('T') === -1 && s.indexOf(' ') === -1) return s.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: T.TIMEZONE });
}

function daySpan(from, to) {
  if (!from || !to) return 999;
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

// Chart buckets. All-time charts show the last 12 months; a year or longer
// window is monthly; shorter windows are one bar per day.
function chartBuckets(win) {
  const today = T.todayStr();
  let from = win.from;
  let to = win.to || today;
  let note = win.label;
  if (!from) {
    const [y, m] = today.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1 - 11, 1));
    from = start.toISOString().slice(0, 10);
    to = today;
    note = 'Last 12 months';
  }
  const monthly = win.range === 'all' || win.range === 'yearly' || daySpan(from, to) > 62;
  const keys = [];
  const labels = [];
  if (monthly) {
    const [y0, m0] = from.split('-').map(Number);
    const [y1, m1] = to.split('-').map(Number);
    for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m += 1) {
      if (m > 12) { m = 1; y += 1; }
      const key = `${y}-${String(m).padStart(2, '0')}`;
      keys.push(key);
      const d = new Date(Date.UTC(y, m - 1, 1));
      labels.push(d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }));
    }
  } else {
    for (let i = 0; i < daySpan(from, to); i += 1) {
      const key = T.addDays(from, i);
      keys.push(key);
      const d = new Date(`${key}T00:00:00Z`);
      labels.push(d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }));
    }
  }
  return { from, to, note, monthly, keys, labels };
}

function bucket(rows, buckets, pick) {
  const totals = Object.fromEntries(buckets.keys.map((k) => [k, 0]));
  rows.forEach((row) => {
    const day = ymdOf(row.date);
    if (!day) return;
    const key = buckets.monthly ? day.slice(0, 7) : day;
    if (totals[key] !== undefined) totals[key] += pick(row);
  });
  return buckets.keys.map((k) => Math.round(totals[k] * 100) / 100);
}

async function datedRows(Model, where, fields) {
  if (!Model) return [];
  return Model.findAll({ attributes: fields, where, raw: true }).catch(() => []);
}

function money(n) {
  return Math.round(num(n) * 100) / 100;
}

async function pendingVouchers(from, to) {
  const Voucher = require('../models/Voucher');
  const Project = require('../models/Project');
  const Party = require('../models/Party');
  const where = { status: 'pending', ...dateWhere(from, to) };
  const [count, rows] = await Promise.all([
    Voucher.count({ where }).catch(() => 0),
    Voucher.findAll({
      where,
      include: [
        { model: Project, as: 'project', attributes: ['id', 'name'], required: false },
        { model: Party, as: 'contact', attributes: ['id', 'name'], required: false },
      ],
      order: [['date', 'DESC'], ['id', 'DESC']],
      limit: 15,
    }).catch(() => []),
  ]);
  return {
    count,
    rows: rows.map((v) => ({
      id: v.id,
      type: v.type,
      amount: money(v.amount),
      project: v.project?.name || '',
      contact: v.contact?.name || '',
      reference: v.voucherNo || v.reference || '',
      date: ymdOf(v.date),
      status: v.status,
    })),
  };
}

async function inventoryBoard(range) {
  const Purchase = require('../models/Purchase');
  const Sale = require('../models/Sale');
  const MaterialUsage = require('../models/MaterialUsage');
  const { buildStockReport } = require('./stockReport');
  const win = rangeWindow(range);
  const chart = chartBuckets(win);
  const purchaseWhere = ymdWhere(win.from, win.to);
  const chartWhere = ymdWhere(chart.from, chart.to);

  const [purchaseRows, saleRows, usageRows, chartPurchases, chartUsage, chartSales, purchaseCount, saleCount, usageCount, vouchers, stock] = await Promise.all([
    datedRows(Purchase, purchaseWhere, ['date', 'grandTotal']),
    datedRows(Sale, purchaseWhere, ['date', 'grandTotal']),
    datedRows(MaterialUsage, purchaseWhere, ['date', 'grandTotal']),
    datedRows(Purchase, chartWhere, ['date', 'grandTotal']),
    datedRows(MaterialUsage, chartWhere, ['date', 'grandTotal']),
    datedRows(Sale, chartWhere, ['date', 'grandTotal']),
    Purchase.count({ where: purchaseWhere }).catch(() => 0),
    Sale.count({ where: purchaseWhere }).catch(() => 0),
    MaterialUsage.count({ where: purchaseWhere }).catch(() => 0),
    pendingVouchers(win.from, win.to),
    buildStockReport(win.to ? { to: win.to } : {}).catch(() => []),
  ]);

  const inWindow = (row) => {
    const d = ymdOf(row.date);
    if (!d) return !win.from && !win.to;
    if (win.from && d < win.from) return false;
    if (win.to && d > win.to) return false;
    return true;
  };
  const sumRows = (rows) => rows.filter(inWindow).reduce((s, r) => s + num(r.grandTotal), 0);

  const onHand = [];
  const short = [];
  stock.forEach((item) => {
    const qty = num(item.closingQty);
    if (!qty) return;
    const row = {
      id: item.id,
      code: item.code || '',
      name: item.name || 'Item',
      unit: item.unit || '',
      qty: Math.round(qty * 100) / 100,
      value: money(item.closingValue),
    };
    if (qty > 0) onHand.push(row);
    else short.push(row);
  });
  onHand.sort((a, b) => b.value - a.value);
  short.sort((a, b) => a.qty - b.qty);

  const purchaseSeries = bucket(chartPurchases, chart, (r) => num(r.grandTotal));
  const usageSeries = bucket(chartUsage, chart, (r) => num(r.grandTotal));
  const saleSeries = bucket(chartSales, chart, (r) => num(r.grandTotal));

  return {
    ...win,
    chartNote: chart.note,
    purchases: { count: purchaseCount, amount: money(sumRows(purchaseRows)) },
    sales: { count: saleCount, amount: money(sumRows(saleRows)) },
    usage: { count: usageCount, amount: money(sumRows(usageRows)) },
    stockValue: money(onHand.reduce((s, r) => s + r.value, 0)),
    stockItems: onHand.length,
    shortItems: short.length,
    pendingVouchers: vouchers.count,
    trend: chart.labels.map((label, i) => ({
      label,
      purchases: purchaseSeries[i],
      sales: saleSeries[i],
    })),
    comparison: chart.labels.map((label, i) => ({
      label,
      purchases: purchaseSeries[i],
      usage: usageSeries[i],
    })),
    onHand: onHand.slice(0, 12),
    onHandMore: Math.max(0, onHand.length - 12),
    short: short.slice(0, 8),
    vouchers: vouchers.rows,
  };
}

async function accountsBoard(range) {
  const Voucher = require('../models/Voucher');
  const ReceiptVoucher = require('../models/ReceiptVoucher');
  const PaymentVoucher = require('../models/PaymentVoucher');
  const Expense = require('../models/Expense');
  const OfficeExpense = require('../models/OfficeExpense');
  const BudgetCategory = require('../models/BudgetCategory');
  const win = rangeWindow(range);
  const chart = chartBuckets(win);
  const period = dateWhere(win.from, win.to);
  const chartPeriod = dateWhere(chart.from, chart.to);
  const open = notRejected();

  const [vIn, rvIn, vOut, pvOut, expRows, oeRows, cIn, cRv, cOut, cPv, cats, journals, vouchers] = await Promise.all([
    datedRows(Voucher, { type: 'Receipt', ...open, ...period }, ['date', 'amount']),
    datedRows(ReceiptVoucher, { ...open, ...period }, ['date', 'amount']),
    datedRows(Voucher, { type: 'Payment', ...open, ...period }, ['date', 'amount']),
    datedRows(PaymentVoucher, { ...open, ...period }, ['date', 'amount']),
    datedRows(Expense, { ...open, ...period }, ['date', 'amount', 'category']),
    datedRows(OfficeExpense, { ...open, ...period }, ['date', 'amount', 'budgetCategoryId']),
    datedRows(Voucher, { type: 'Receipt', ...open, ...chartPeriod }, ['date', 'amount']),
    datedRows(ReceiptVoucher, { ...open, ...chartPeriod }, ['date', 'amount']),
    datedRows(Voucher, { type: 'Payment', ...open, ...chartPeriod }, ['date', 'amount']),
    datedRows(PaymentVoucher, { ...open, ...chartPeriod }, ['date', 'amount']),
    BudgetCategory.findAll({ raw: true }).catch(() => []),
    Voucher.count({ where: { type: 'Journal', ...open, ...period } }).catch(() => 0),
    pendingVouchers(win.from, win.to),
  ]);

  const inPeriod = (row) => {
    const d = ymdOf(row.date);
    if (!d) return !win.from && !win.to;
    if (win.from && d < win.from) return false;
    if (win.to && d > win.to) return false;
    return true;
  };
  const sumAmt = (rows) => rows.filter(inPeriod).reduce((s, r) => s + num(r.amount), 0);

  const receipts = sumAmt(vIn) + sumAmt(rvIn);
  const payments = sumAmt(vOut) + sumAmt(pvOut);
  const expenses = sumAmt(expRows) + sumAmt(oeRows);

  const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
  const topName = (id) => {
    let c = catById[id];
    const seen = new Set();
    while (c && c.parentId && catById[c.parentId] && !seen.has(c.id)) {
      seen.add(c.id);
      c = catById[c.parentId];
    }
    return (c && c.name) || 'Office';
  };
  const mix = {};
  oeRows.filter(inPeriod).forEach((r) => {
    const name = topName(r.budgetCategoryId);
    mix[name] = (mix[name] || 0) + num(r.amount);
  });
  expRows.filter(inPeriod).forEach((r) => {
    const name = String(r.category || '').trim() || 'General';
    mix[name] = (mix[name] || 0) + num(r.amount);
  });

  const inflow = bucket([...cIn, ...cRv], chart, (r) => num(r.amount));
  const outflow = bucket([...cOut, ...cPv], chart, (r) => num(r.amount));

  return {
    ...win,
    chartNote: chart.note,
    receipts: money(receipts),
    payments: money(payments),
    expenses: money(expenses),
    net: money(receipts - expenses),
    journals,
    pendingVouchers: vouchers.count,
    cashflow: chart.labels.map((label, i) => ({ label, inflow: inflow[i], outflow: outflow[i] })),
    expenseMix: Object.entries(mix)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value: money(value) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
    vouchers: vouchers.rows,
  };
}

function taskPercent(tasks, meta) {
  if (tasks.length) {
    return Math.round(tasks.reduce((s, t) => s + num(t.progress), 0) / tasks.length);
  }
  if (num(meta.totalTask) > 0) return Math.round((num(meta.completeTask) / num(meta.totalTask)) * 100);
  return null;
}

function healthOf(meta, money, today) {
  const status = String(meta.status || money.status || '');
  if (/complete|closed|inactive|cancel/i.test(status)) return 'closed';
  const end = String(meta.endDate || '').slice(0, 10);
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(end);
  const overBudget = money.budget > 0 && money.cost > money.budget;
  const overdue = dated && end < today;
  if (overBudget || overdue || /hold/i.test(status)) return 'inTrouble';
  const soon = dated && end <= T.addDays(today, 30);
  const tight = money.budget > 0 && money.cost >= money.budget * 0.9;
  if (soon || tight) return 'atRisk';
  return 'onTrack';
}

async function projectBoard(range) {
  const { projectsFinancialOverview } = require('./projectFinancials');
  const Project = require('../models/Project');
  const Task = require('../models/Task');
  const win = rangeWindow(range);
  const query = {};
  if (win.from) query.from = win.from;
  if (win.to) query.to = win.to;

  const [overview, metaRows, tasks] = await Promise.all([
    projectsFinancialOverview(query),
    Project.findAll({
      attributes: ['id', 'endDate', 'startDate', 'totalTask', 'completeTask', 'projectManager', 'status'],
      raw: true,
    }),
    Task.findAll({ attributes: ['projectId', 'progress', 'status'], raw: true }).catch(() => []),
  ]);

  const metaById = Object.fromEntries(metaRows.map((p) => [p.id, p]));
  const tasksById = {};
  tasks.forEach((t) => {
    if (!t.projectId) return;
    (tasksById[t.projectId] = tasksById[t.projectId] || []).push(t);
  });

  const today = T.todayStr();
  const projects = (overview.projects || []).map((p) => {
    const meta = metaById[p.id] || {};
    const health = healthOf(meta, p, today);
    const budgetUsedPct = p.budget > 0 ? Math.round((num(p.cost) / p.budget) * 1000) / 10 : null;
    return {
      id: p.id,
      code: p.code || '',
      name: p.name,
      location: p.location || '',
      status: p.status || 'Active',
      health,
      manager: meta.projectManager || '',
      endDate: meta.endDate ? String(meta.endDate).slice(0, 10) : '',
      budget: money(p.budget),
      revenue: money(p.revenue),
      cost: money(p.cost),
      profit: p.realised == null ? null : money(p.realised),
      outcome: p.outcome || 'unsold',
      collected: money(p.collected),
      budgetUsedPct,
      taskPercent: taskPercent(tasksById[p.id] || [], meta),
    };
  });

  const count = (health) => projects.filter((p) => p.health === health).length;
  const totals = overview.totals || {};
  const ranked = [...projects].sort((a, b) => (b.revenue + b.cost) - (a.revenue + a.cost)).slice(0, 8);

  return {
    ...win,
    total: projects.length,
    running: projects.filter((p) => !/complete|closed|inactive|cancel/i.test(p.status)).length,
    revenue: money(totals.revenue),
    cost: money(totals.cost),
    profit: money(totals.realisedNet || 0),
    realisedProfit: money(totals.realisedProfit || 0),
    realisedLoss: money(totals.realisedLoss || 0),
    collected: money(totals.collected),
    attention: count('inTrouble'),
    status: {
      onTrack: count('onTrack'),
      atRisk: count('atRisk'),
      inTrouble: count('inTrouble'),
      closed: count('closed'),
    },
    projects,
    bars: ranked.map((p) => ({
      label: p.name,
      revenue: p.revenue,
      cost: p.cost,
    })),
  };
}

async function hrmBoard() {
  const Employee = require('../models/Employee');
  const Attendance = require('../models/Attendance');
  const LeaveRequest = require('../models/LeaveRequest');
  const PaySlip = require('../models/PaySlip');
  const AttendanceCorrection = require('../models/AttendanceCorrection');
  const today = T.todayStr();
  const [year, month] = today.split('-').map(Number);
  const days = [];
  for (let i = 6; i >= 0; i -= 1) days.push(T.addDays(today, -i));

  const [employees, attendance, week, leave, slips, corrections] = await Promise.all([
    Employee.findAll({ raw: true }),
    Attendance.findAll({ where: { date: today }, raw: true }).catch(() => []),
    Attendance.findAll({
      where: { date: { [Op.gte]: days[0], [Op.lte]: days[6] } },
      attributes: ['date', 'status', 'employeeId'],
      raw: true,
    }).catch(() => []),
    LeaveRequest.findAll({
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'department'], required: false }],
      order: [['createdAt', 'DESC']],
      limit: 8,
    }).catch(() => []),
    PaySlip.findAll({ where: { year, month }, raw: true }).catch(() => []),
    AttendanceCorrection.count({ where: { status: 'Pending' } }).catch(() => 0),
  ]);

  const active = employees.filter((e) => (e.status || 'Active') === 'Active');
  const seen = new Set();
  const byStatus = { Present: 0, Absent: 0, Leave: 0, Holiday: 0 };
  attendance.forEach((a) => {
    if (seen.has(a.employeeId)) return;
    seen.add(a.employeeId);
    if (byStatus[a.status] !== undefined) byStatus[a.status] += 1;
  });

  const departments = {};
  active.forEach((e) => {
    const name = e.department || 'Unassigned';
    departments[name] = (departments[name] || 0) + 1;
  });

  const presentByDay = Object.fromEntries(days.map((d) => [d, new Set()]));
  week.forEach((a) => {
    const d = ymdOf(a.date);
    if (a.status === 'Present' && presentByDay[d]) presentByDay[d].add(a.employeeId);
  });

  const paid = slips.filter((s) => s.status === 'Paid');
  const pendingLeave = leave.filter((r) => r.status === 'Pending').length;

  return {
    today,
    label: new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    }),
    month: new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    active: active.length,
    gross: money(active.reduce((s, e) => s + num(e.grossSalary), 0)),
    present: byStatus.Present,
    absent: byStatus.Absent,
    onLeave: byStatus.Leave,
    holiday: byStatus.Holiday,
    unmarked: Math.max(0, active.length - seen.size),
    pendingLeave,
    corrections,
    payrollNet: money(slips.reduce((s, x) => s + num(x.netSalary), 0)),
    payrollPaid: paid.length,
    payrollCount: slips.length,
    departments: Object.entries(departments)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6),
    week: days.map((d) => ({
      label: new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
      present: presentByDay[d].size,
    })),
    leave: leave.map((r) => ({
      id: r.id,
      name: r.employee?.name || 'Employee',
      department: r.employee?.department || '',
      from: r.fromDate,
      to: r.toDate,
      days: r.days,
      status: r.status,
    })),
  };
}

async function crmBoard() {
  const Lead = require('../models/Lead');
  const LeadFollowUp = require('../models/LeadFollowUp');
  const today = T.todayStr();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [leads, followUps] = await Promise.all([
    Lead.findAll({ raw: true }),
    LeadFollowUp.findAll({
      include: [{ model: Lead, attributes: ['id', 'leadId', 'name', 'mobile'], required: false }],
      order: [['followUpDate', 'ASC']],
    }).catch(() => []),
  ]);

  const open = (l) => !l.isJunk && !l.isSold && !l.isConverted;
  const won = (l) => Boolean(l.isSold || l.isConverted);
  const stageOf = (l) => String(l.leadStage || l.status || 'New');
  const created = (l) => ymdOf(l.date) || ymdOf(l.createdAt);

  const stages = {};
  leads.forEach((l) => {
    const stage = stageOf(l);
    stages[stage] = (stages[stage] || 0) + 1;
  });

  const chart = chartBuckets({ range: 'all', from: null, to: null, label: 'Last 6 months' });
  chart.keys = chart.keys.slice(-6);
  chart.labels = chart.labels.slice(-6);
  const trend = bucket(leads.map((l) => ({ date: created(l), amount: 1 })), chart, () => 1);

  const done = (s) => /done|complete|closed|cancel/i.test(String(s || ''));
  const due = followUps.filter((f) => {
    const d = ymdOf(f.followUpDate);
    return d && d <= today && !done(f.status);
  });

  const recent = [...leads]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 8)
    .map((l) => ({
      id: l.id,
      code: l.leadId || '',
      name: l.name,
      mobile: l.mobile || '',
      stage: stageOf(l),
      owner: l.assignUserName || '',
      date: created(l),
      won: won(l),
      junk: Boolean(l.isJunk),
    }));

  return {
    today,
    total: leads.length,
    open: leads.filter(open).length,
    won: leads.filter(won).length,
    junk: leads.filter((l) => l.isJunk).length,
    newThisMonth: leads.filter((l) => created(l) >= monthStart).length,
    followUpsDue: due.length,
    stages: Object.entries(stages).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8),
    trend: chart.labels.map((label, i) => ({ label, leads: trend[i] })),
    trendNote: 'Last 6 months',
    followUps: due.slice(0, 8).map((f) => ({
      id: f.id,
      name: f.Lead?.name || 'Lead',
      code: f.Lead?.leadId || '',
      mobile: f.Lead?.mobile || '',
      date: ymdOf(f.followUpDate),
      note: f.note || f.comment || '',
      owner: f.assignUserName || '',
      status: f.status || 'Open',
    })),
    recent,
  };
}

module.exports = {
  rangeWindow,
  inventoryBoard,
  accountsBoard,
  projectBoard,
  hrmBoard,
  crmBoard,
};
