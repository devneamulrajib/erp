// server/utils/adminLive.js
//
// One "snapshot" of a single office day for the Admin Live Control Center,
// the admin app and the end-of-day report: pending approvals, attendance
// (check-in / check-out / hours, late, absent, still working), staff logins,
// the day's expenses and money in vs out (day + month to date).
// Read-only: nothing here writes to the database.
const { Op } = require('sequelize');
const {
  Employee, Attendance, LeaveRequest, EmployeeAdvance, User,
  OfficeExpense, Expense, BudgetCategory, Voucher,
  FundRequisition, FundRequisitionApproval, FundRequisitionPayment, FlatSaleInstallmentPayment,
} = require('../models/associations');
const AttendanceCorrection = require('../models/AttendanceCorrection');
const T = require('./dhakaTime');

const WEEKLY_OFF_DAYS = [5]; // Friday (same as utils/attendanceMatrix.js)
const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round(n * 100) / 100;
const safe = async (label, fn, fallback) => {
  try {
    return await fn();
  } catch (err) {
    console.error(`Admin live (${label}):`, err.message);
    return fallback;
  }
};

// Money that leaves / enters the business, from the main voucher ledger.
// Receipt vouchers are money in; Payment, Expense and Office Expense vouchers
// are money out (journal/contra entries only move money between accounts).
// Rejected vouchers are ignored. Fund requisition payments and flat-sale
// installment collections do not create vouchers, so they are added here.
const OUT_TYPES = ['Payment', 'Expense', 'Office Expense'];

async function moneyBetween(start, end, dateStrFrom, dateStrTo, withRows) {
  const vouchers = await safe('vouchers', () => Voucher.findAll({
    where: {
      date: { [Op.gte]: start, [Op.lt]: end },
      type: ['Receipt', ...OUT_TYPES],
      status: { [Op.ne]: 'rejected' },
    },
    attributes: ['id', 'voucherNo', 'type', 'date', 'amount', 'narration', 'titleOfWork', 'paymentMethod', 'addedBy', 'status'],
    order: [['date', 'DESC']],
  }), []);
  const fundPays = await safe('fund payments', () => FundRequisitionPayment.findAll({
    where: { date: { [Op.gte]: dateStrFrom, [Op.lte]: dateStrTo } },
    include: [{ model: FundRequisition, attributes: ['id', 'reference', 'purpose', 'payTo'] }],
  }), []);
  const installments = await safe('installments', () => FlatSaleInstallmentPayment.findAll({
    where: { date: { [Op.gte]: start, [Op.lt]: end } },
  }), []);

  let moneyIn = 0;
  let moneyOut = 0;
  const byType = {};
  const rows = [];
  const add = (label, dir, amount, row) => {
    if (dir === 'in') moneyIn += amount; else moneyOut += amount;
    byType[label] = byType[label] || { label, direction: dir, amount: 0, count: 0 };
    byType[label].amount += amount;
    byType[label].count += 1;
    if (withRows) rows.push({ ...row, label, direction: dir, amount });
  };

  vouchers.forEach((v) => {
    const dir = v.type === 'Receipt' ? 'in' : 'out';
    add(`${v.type} voucher`, dir, num(v.amount), {
      key: `V-${v.id}`, reference: v.voucherNo, date: v.date,
      description: v.titleOfWork || v.narration || v.type, method: v.paymentMethod, by: v.addedBy, status: v.status,
    });
  });
  fundPays.forEach((p) => {
    const fr = p.FundRequisition;
    add('Fund requisition payment', 'out', num(p.amount), {
      key: `FRP-${p.id}`, reference: fr?.reference || p.transactionId, date: p.date,
      description: fr?.purpose || 'Fund requisition', method: p.method, by: fr?.payTo || '', status: 'paid',
    });
  });
  installments.forEach((p) => {
    add('Flat installment collection', 'in', num(p.amount), {
      key: `FIP-${p.id}`, reference: p.receiptNo, date: p.date,
      description: p.comment || 'Installment collection', method: p.method, by: p.receivedBy, status: 'received',
    });
  });

  return {
    in: round2(moneyIn),
    out: round2(moneyOut),
    net: round2(moneyIn - moneyOut),
    byType: Object.values(byType).map((t) => ({ ...t, amount: round2(t.amount) })),
    rows: withRows ? rows.sort((a, b) => new Date(b.date) - new Date(a.date)) : undefined,
  };
}

async function attendanceFor(dateStr, isToday) {
  const officeStart = T.hhmmToMinutes(process.env.OFFICE_START_TIME, 10 * 60);
  const grace = Number(process.env.LATE_GRACE_MINUTES ?? 15);
  const { start, end } = T.dayBounds(dateStr);
  const weeklyOff = WEEKLY_OFF_DAYS.includes(new Date(`${dateStr}T00:00:00Z`).getUTCDay());

  const employees = await safe('employees', () => Employee.findAll({
    where: { status: 'Active' },
    attributes: ['id', 'code', 'name', 'designation', 'department', 'phone', 'lastPortalLoginAt'],
    order: [['name', 'ASC']],
  }), []);
  const records = await safe('attendance', () => Attendance.findAll({ where: { date: dateStr } }), []);
  const leaves = await safe('leaves', () => LeaveRequest.findAll({
    where: { status: 'Approved', fromDate: { [Op.lte]: dateStr }, toDate: { [Op.gte]: dateStr } },
    attributes: ['employeeId'],
  }), []);
  const onLeave = new Set(leaves.map((l) => l.employeeId));
  const byEmp = new Map();
  records.forEach((r) => {
    if (!byEmp.has(r.employeeId)) byEmp.set(r.employeeId, []);
    byEmp.get(r.employeeId).push(r);
  });

  const now = new Date();
  const rows = employees.map((e) => {
    const recs = byEmp.get(e.id) || [];
    const checkInAt = recs.map((r) => r.checkInAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
    const checkOutAt = recs.map((r) => r.checkOutAt).filter(Boolean).sort((a, b) => b - a)[0] || null;
    const marked = recs[0]?.status || null;
    let status;
    if (checkInAt && !checkOutAt && isToday) status = 'Working';
    else if (checkInAt || marked === 'Present') status = 'Present';
    else if (marked === 'Leave' || onLeave.has(e.id)) status = 'Leave';
    else if (marked === 'Holiday') status = 'Holiday';
    else if (weeklyOff) status = 'Off';
    else status = 'Absent';

    let workedMinutes = 0;
    if (checkInAt) {
      const stop = checkOutAt || (isToday ? now : null);
      if (stop) workedMinutes = Math.max(0, Math.round((new Date(stop) - new Date(checkInAt)) / 60000));
    }
    const late = !!checkInAt && T.minutesOfDay(checkInAt) > officeStart + grace;
    const loginAt = e.lastPortalLoginAt && new Date(e.lastPortalLoginAt) >= start && new Date(e.lastPortalLoginAt) < end
      ? e.lastPortalLoginAt : null;
    return {
      employeeId: e.id, code: e.code, name: e.name, designation: e.designation, department: e.department,
      phone: e.phone, status, late, checkInAt, checkOutAt, workedMinutes,
      missingCheckout: !!checkInAt && !checkOutAt && !isToday,
      appLoginAt: loginAt,
    };
  });

  const count = (s) => rows.filter((r) => r.status === s).length;
  const totalMinutes = rows.reduce((s, r) => s + r.workedMinutes, 0);
  const withHours = rows.filter((r) => r.workedMinutes > 0).length;
  const summary = {
    totalEmployees: rows.length,
    present: count('Present') + count('Working'),
    working: count('Working'),
    checkedOut: rows.filter((r) => r.checkOutAt).length,
    absent: count('Absent'),
    leave: count('Leave'),
    off: count('Off') + count('Holiday'),
    late: rows.filter((r) => r.late).length,
    missingCheckout: rows.filter((r) => r.missingCheckout).length,
    totalWorkedMinutes: totalMinutes,
    avgWorkedMinutes: withHours ? Math.round(totalMinutes / withHours) : 0,
    officeStart: process.env.OFFICE_START_TIME || '10:00',
    lateGraceMinutes: grace,
    weeklyOff,
  };

  // Staff (ERP user) logins today, from users.lastLogin.
  const staffLogins = await safe('staff logins', () => User.findAll({
    where: { lastLogin: { [Op.gte]: start, [Op.lt]: end } },
    attributes: ['id', 'name', 'email', 'role', 'lastLogin'],
    order: [['lastLogin', 'DESC']],
  }), []);

  return {
    rows,
    summary,
    staffLogins: staffLogins.map((u) => ({ id: u.id, name: u.name, role: u.role, lastLogin: u.lastLogin })),
  };
}

async function expensesFor(start, end) {
  const cats = await safe('categories', () => BudgetCategory.findAll({ attributes: ['id', 'name'] }), []);
  const catMap = Object.fromEntries(cats.map((c) => [c.id, c.name]));
  const office = await safe('office expenses', () => OfficeExpense.findAll({
    where: { date: { [Op.gte]: start, [Op.lt]: end } }, order: [['date', 'DESC']],
  }), []);
  const general = await safe('expenses', () => Expense.findAll({
    where: { date: { [Op.gte]: start, [Op.lt]: end } }, order: [['date', 'DESC']],
  }), []);
  const rows = [
    ...office.map((e) => ({
      key: `OE-${e.id}`, id: e.id, source: 'Office expense', reference: e.reference || `OE-${e.id}`,
      title: e.title || 'Office expense', category: catMap[e.budgetCategoryId] || 'Office budget',
      paidTo: e.paidTo, method: e.paymentMethod, amount: num(e.amount), status: String(e.status || 'pending').toLowerCase(),
      addedBy: e.addedBy, date: e.date,
    })),
    ...general.map((e) => ({
      key: `EX-${e.id}`, id: e.id, source: 'General expense', reference: e.reference || `EXP-${e.id}`,
      title: e.category ? `${e.category} expense` : (e.project || 'General expense'), category: e.project || e.category || 'General',
      paidTo: '', method: '', amount: num(e.amount), status: String(e.status || 'pending').toLowerCase(),
      addedBy: e.addedBy, date: e.date,
    })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));
  const sum = (list) => round2(list.reduce((s, r) => s + r.amount, 0));
  const live = rows.filter((r) => r.status !== 'rejected');
  const byCat = {};
  live.forEach((r) => { byCat[r.category] = round2((byCat[r.category] || 0) + r.amount); });
  return {
    rows,
    total: sum(live),
    approved: sum(rows.filter((r) => r.status === 'approved')),
    pending: sum(rows.filter((r) => r.status === 'pending')),
    rejected: sum(rows.filter((r) => r.status === 'rejected')),
    count: live.length,
    byCategory: Object.entries(byCat).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  };
}

// Approvals that are not in the Approval Center list (they have their own screens).
async function extraApprovals() {
  const items = [];
  await safe('fund requisitions', async () => {
    const rows = await FundRequisition.findAll({
      where: { cancelled: { [Op.not]: true }, rejected: { [Op.not]: true } },
      include: [{ model: FundRequisitionApproval, as: 'approvals' }, { model: User, as: 'from', attributes: ['id', 'name'] }],
      order: [['createdAt', 'DESC']],
      limit: 300,
    });
    rows.forEach((r) => {
      const apps = r.approvals || [];
      const allApproved = apps.length > 0 && apps.every((a) => a.approved);
      if (allApproved) return;
      items.push({
        requestType: 'FundRequisition', typeLabel: 'Fund Requisition', id: r.id,
        reference: r.reference || `REQ-${r.id}`, title: r.purpose || 'Fund requisition', category: r.category || 'Fund',
        amount: num(r.amount), requestedBy: r.from?.name || r.addedBy || 'Staff', date: r.createdAt,
        status: 'pending', urgent: r.priority === 'Urgent', details: { payTo: r.payTo, requiredBy: r.requiredBy, remarks: r.remarks },
        openPath: '/requisition-module/fund-requisition',
      });
    });
  });
  await safe('leave requests', async () => {
    const rows = await LeaveRequest.findAll({
      where: { status: 'Pending' },
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
      order: [['createdAt', 'DESC']],
    });
    rows.forEach((r) => items.push({
      requestType: 'LeaveRequest', typeLabel: 'Leave Request', id: r.id, reference: `LV-${r.id}`,
      title: `Leave ${r.fromDate} to ${r.toDate} (${r.days} day${r.days > 1 ? 's' : ''})`, category: 'HRM',
      amount: 0, requestedBy: r.employee?.name || 'Employee', date: r.createdAt, status: 'pending',
      details: { reason: r.reason }, openPath: '/hrm-module/employee?tab=leave',
    }));
  });
  await safe('advances', async () => {
    const rows = await EmployeeAdvance.findAll({
      where: { status: 'Pending' },
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
      order: [['createdAt', 'DESC']],
    });
    rows.forEach((r) => items.push({
      requestType: 'EmployeeAdvance', typeLabel: r.type || 'Advance / Loan', id: r.id, reference: `ADV-${r.id}`,
      title: `${r.type || 'Advance'}: ${r.employee?.name || 'Employee'}`, category: 'HRM',
      amount: num(r.amount), requestedBy: r.employee?.name || 'Employee', date: r.createdAt, status: 'pending',
      details: { reason: r.reason, repaymentMonths: r.repaymentMonths }, openPath: '/hrm-module/employee?tab=advance',
    }));
  });
  await safe('attendance corrections', async () => {
    const rows = await AttendanceCorrection.findAll({ where: { status: 'Pending' }, order: [['createdAt', 'DESC']] });
    const ids = [...new Set(rows.map((r) => r.employeeId))];
    const emps = ids.length ? await Employee.findAll({ where: { id: ids }, attributes: ['id', 'name'] }) : [];
    const name = Object.fromEntries(emps.map((e) => [e.id, e.name]));
    rows.forEach((r) => items.push({
      requestType: 'AttendanceCorrection', typeLabel: 'Attendance Correction', id: r.id, reference: `AC-${r.id}`,
      title: `Mark present on ${r.date}`, category: 'HRM', amount: 0, requestedBy: name[r.employeeId] || 'Employee',
      date: r.createdAt, status: 'pending', details: { reason: r.reason }, openPath: '/hrm-module/attendance-log',
    }));
  });
  await safe('missed lunch claims', async () => {
    const { getEmployeeServiceModels } = require('../models/EmployeeServices');
    const { LunchCredit } = getEmployeeServiceModels();
    const rows = await LunchCredit.findAll({ where: { status: 'Requested' }, order: [['claimedAt', 'DESC']] });
    const ids = [...new Set(rows.map((r) => r.employeeId))];
    const emps = ids.length ? await Employee.findAll({ where: { id: ids }, attributes: ['id', 'name'] }) : [];
    const name = Object.fromEntries(emps.map((e) => [e.id, e.name]));
    rows.forEach((r) => items.push({
      requestType: 'LunchCredit', typeLabel: 'Missed Lunch', id: r.id, reference: `ML-${r.id}`,
      title: `Missed lunch ${String(r.date).slice(0, 10)}: ${r.claimMethod === 'Cash' ? 'pay in cash' : 'add to salary'}`,
      category: 'HRM', amount: num(r.amount), requestedBy: name[r.employeeId] || 'Employee',
      date: r.claimedAt || r.updatedAt, status: 'pending',
      details: { method: r.claimMethod, reason: r.reason }, openPath: '/hrm-module/lunch?tab=missed',
    }));
  }, null);
  return items;
}

async function pendingApprovals() {
  const { listApprovals } = require('../routes/approvals');
  const core = await safe('approval center', () => listApprovals({ status: 'pending' }), []);
  const extra = await extraApprovals();
  const items = [...core.map((i) => ({
    ...i,
    openPath: '/accounts-module/approval-center',
  })), ...extra]
    .filter((i) => i.requestType !== 'PaySlip')
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const byType = {};
  items.forEach((i) => {
    byType[i.typeLabel] = byType[i.typeLabel] || { label: i.typeLabel, requestType: i.requestType, count: 0, amount: 0 };
    byType[i.typeLabel].count += 1;
    byType[i.typeLabel].amount = round2(byType[i.typeLabel].amount + num(i.amount));
  });
  return {
    items,
    count: items.length,
    // Kept so older readers that subtracted salary drafts still get the real pending total.
    // Payslips are no longer in this queue; they are paid from Payroll.
    countExcludingPayroll: items.filter((i) => i.requestType !== 'PaySlip').length,
    urgent: items.filter((i) => i.urgent).length,
    totalAmount: round2(items.reduce((s, i) => s + num(i.amount), 0)),
    byType: Object.values(byType).sort((a, b) => b.count - a.count),
  };
}

async function buildSnapshot(dateStr, { includeApprovals = true, withMoneyRows = true } = {}) {
  const date = T.isDateStr(dateStr) ? dateStr : T.todayStr();
  const today = T.todayStr();
  const isToday = date === today;
  const { start, end } = T.dayBounds(date);
  const month = T.monthToDateBounds(date);

  const [attendance, expenses, moneyToday, moneyMonth, approvals] = await Promise.all([
    attendanceFor(date, isToday),
    expensesFor(start, end),
    moneyBetween(start, end, date, date, withMoneyRows),
    moneyBetween(month.start, month.end, month.first, date, false),
    includeApprovals ? pendingApprovals() : Promise.resolve(null),
  ]);

  return {
    date,
    isToday,
    generatedAt: new Date(),
    timezone: T.TIMEZONE,
    attendance,
    expenses,
    money: { today: moneyToday, month: { ...moneyMonth, from: month.first, to: date } },
    approvals,
  };
}

module.exports = { buildSnapshot, pendingApprovals, extraApprovals, moneyBetween, expensesFor, OUT_TYPES };
