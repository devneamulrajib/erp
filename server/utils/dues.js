// server/utils/dues.js
// Employee dues = money the company will get back from an employee:
//   - advance salary / loan installments (EmployeeAdvance, status Disbursed)
//   - bills admin adds (SalaryDeduction type Deduction, status Pending), e.g. a
//     phone bill or a damaged item, plus balances carried over from an earlier payslip
//   - office lunch (LunchAttendance x per-meal rate set in HRM > Lunch)
// A due stays "pending" until a salary is paid. When any month's salary is paid,
// every due up to that month is deducted from it (admin can untick / lower a line);
// the settled rows remember the payslip and month that cleared them. If the salary is
// not enough, whatever is left over stays pending for the next salary.
const { Op } = require('sequelize');
const { EmployeeAdvance, PaySlip, SalaryDeduction, OfficeExpense } = require('../models/associations');
const Attendance = require('../models/Attendance');
const { getEmployeeServiceModels, findLunchSettingRow } = require('../models/EmployeeServices');

const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';
const WEEKLY_OFF_DAYS = [5]; // keep in sync with utils/employeeServices.js
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MAX_MONTHS_BACK = 24;

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
const periodKey = (year, month) => Number(year) * 12 + Number(month);
const keyToYM = (k) => ({ year: Math.floor((k - 1) / 12), month: ((k - 1) % 12) + 1 });
const keyOfDate = (d) => periodKey(Number(String(d).slice(0, 4)), Number(String(d).slice(5, 7)));
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ymLabel = (year, month) => `${MONTH_SHORT[month - 1]} ${year}`;
const pad = (n) => String(n).padStart(2, '0');
const dayStr = (d) => (d ? String(d instanceof Date ? d.toISOString() : d).slice(0, 10) : null);
const parseDay = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (s, n) => new Date(parseDay(s).getTime() + n * 86400000).toISOString().slice(0, 10);
const isWeeklyOff = (s) => WEEKLY_OFF_DAYS.includes(parseDay(s).getUTCDay());
const sum = (arr, f) => round2(arr.reduce((s, x) => s + (Number(f(x)) || 0), 0));

function grossOf(emp) {
  return (Number(emp.basicSalary) || 0) + (Number(emp.houseRent) || 0)
    + (Number(emp.medicalAllowance) || 0) + (Number(emp.otherAllowance) || 0);
}

/* ---------------- Pure helpers (unit-tested in test-dues-logic.js) ---------------- */

// Which lines go on a payslip. With no overrides: every line marked includeDefault,
// at its default amount. With overrides ([{ key, amount }] from the Pay window):
// exactly those lines, at the given amount (capped at what is outstanding).
function pickLines(lines, overrides) {
  if (!Array.isArray(overrides)) {
    return lines.filter((l) => l.includeDefault).map((l) => ({ ...l }));
  }
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const out = [];
  const seen = new Set();
  for (const o of overrides) {
    const l = byKey.get(String(o?.key));
    if (!l || seen.has(l.key)) continue;
    seen.add(l.key);
    const amt = round2(Math.min(Math.max(Number(o.amount) || 0, 0), l.full));
    if (amt > 0) out.push({ ...l, amount: amt });
  }
  // keep the original order (advances, then oldest bills, then lunch)
  const order = new Map(lines.map((l, i) => [l.key, i]));
  return out.sort((a, b) => order.get(a.key) - order.get(b.key));
}

// Deduct the chosen lines from what the salary can cover. Never takes the net
// below zero: whatever does not fit is "carried" (stays pending).
function settleLines(available, lines) {
  let left = Math.max(0, round2(available));
  return lines.map((l) => {
    const requested = round2(Math.max(0, Math.min(Number(l.amount) || 0, l.full ?? Number(l.amount))));
    const deducted = round2(Math.min(requested, left));
    left = round2(left - deducted);
    return { ...l, requested, deducted, carried: round2(requested - deducted) };
  });
}

/* ---------------- Lunch billing ---------------- */

async function getLunchBilling() {
  try {
    const row = await findLunchSettingRow();
    if (!row) return { rate: 0 };
    const monthlyFee = Number(row.get('monthlyFee')) || 0;
    return {
      rate: Number(row.lunchRate) || 0,
      chargeFrom: dayStr(row.lunchChargeFrom),
      defaultAttending: true, // no answer = eating; only an explicit No is not billed
      // Flat monthly charge (migrate-lunch-weekly.js) from this month on, instead of per meal
      monthlyFee,
      monthlyFrom: monthlyFee > 0 ? (dayStr(row.get('monthlyFeeFrom')) || `${todayStr().slice(0, 7)}-01`) : null,
    };
  } catch {
    return { rate: 0 }; // lunch tables / rate column not there yet -> lunch is not billed
  }
}

// Meals eaten in one month: days the employee said "yes", plus (when unanswered
// days count as eating) unanswered days that had a menu and the employee was present.
// "No lunch" days and weekly off days are never counted.
async function lunchMealsForMonth(emp, year, month, billing) {
  const { LunchAttendance, LunchMenu } = getEmployeeServiceModels();
  const monthStart = `${year}-${pad(month)}-01`;
  const monthEnd = `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;
  const today = todayStr();
  let from = monthStart;
  if (billing.chargeFrom && billing.chargeFrom > from) from = billing.chargeFrom;
  const joined = dayStr(emp.joiningDate);
  if (joined && joined > from) from = joined;
  const to = monthEnd < today ? monthEnd : today;
  if (from > to) return 0;

  const between = { [Op.between]: [from, to] };
  const [answers, menus, present] = await Promise.all([
    LunchAttendance.findAll({ where: { employeeId: emp.id, date: between }, attributes: ['date', 'attending'] }),
    LunchMenu.findAll({ where: { date: between }, attributes: ['date', 'noLunch'] }),
    billing.defaultAttending
      ? Attendance.findAll({ where: { employeeId: emp.id, date: between, status: 'Present' }, attributes: ['date'] })
      : Promise.resolve([]),
  ]);
  const ans = new Map(answers.map((a) => [dayStr(a.date), !!a.attending]));
  const menu = new Map(menus.map((m) => [dayStr(m.date), !!m.noLunch]));
  const presentDays = new Set(present.map((p) => dayStr(p.date)));

  let meals = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (isWeeklyOff(d) || menu.get(d) === true) continue;
    if (ans.has(d)) { if (ans.get(d)) meals += 1; } else if (billing.defaultAttending && menu.has(d) && presentDays.has(d)) meals += 1;
  }
  return meals;
}

// Lunch months not billed yet (no SalaryDeduction with source 'Lunch' for that month).
// From billing.monthlyFrom's month on: a flat monthly charge (e.g. ৳1000); before
// it (when a per-meal price is set): meals eaten × price.
async function computeLunchLines(emp, uptoKey, billing) {
  if (!billing) return [];
  const monthlyKey = billing.monthlyFee > 0 && billing.monthlyFrom ? keyOfDate(billing.monthlyFrom) : null;
  if (!(billing.rate > 0) && monthlyKey === null) return [];
  const today = todayStr();
  const todayKey = keyOfDate(today);
  let startKey = billing.rate > 0 ? keyOfDate(billing.chargeFrom || today) : monthlyKey;
  if (monthlyKey !== null) startKey = Math.min(startKey, monthlyKey);
  const joined = dayStr(emp.joiningDate);
  if (joined) startKey = Math.max(startKey, keyOfDate(joined));
  const endKey = Math.min(uptoKey || todayKey, todayKey);
  startKey = Math.max(startKey, endKey - MAX_MONTHS_BACK + 1);
  if (startKey > endKey) return [];

  const billed = await SalaryDeduction.findAll({ where: { employeeId: emp.id, source: 'Lunch' }, attributes: ['year', 'month'] });
  const billedKeys = new Set(billed.map((b) => periodKey(b.year, b.month)));

  const lines = [];
  for (let k = startKey; k <= endKey; k += 1) {
    if (billedKeys.has(k)) continue;
    const { year, month } = keyToYM(k);
    if (monthlyKey !== null && k >= monthlyKey) {
      const amount = round2(billing.monthlyFee);
      lines.push({
        key: `lunch:${year}-${pad(month)}`,
        kind: 'lunch',
        title: `Lunch – ${ymLabel(year, month)} (monthly ৳${amount.toLocaleString('en-IN')})`,
        amount, full: amount, outstanding: amount,
        year, month, meals: null, rate: amount, monthly: true,
        running: k === todayKey,
        includeDefault: true,
      });
      continue;
    }
    if (!(billing.rate > 0)) continue;
    const meals = await lunchMealsForMonth(emp, year, month, billing);
    if (meals <= 0) continue;
    const amount = round2(meals * billing.rate);
    lines.push({
      key: `lunch:${year}-${pad(month)}`,
      kind: 'lunch',
      title: `Lunch – ${ymLabel(year, month)} (${meals} meal${meals === 1 ? '' : 's'} × ৳${billing.rate})`,
      amount, full: amount, outstanding: amount,
      year, month, meals, rate: billing.rate,
      running: k === todayKey, // this month is not over yet
      includeDefault: true,
    });
  }
  return lines;
}

/* ---------------- All pending dues of one employee ---------------- */

// period = { year, month } of the salary being paid (lines dated after it are
// listed but not ticked). Without a period: everything outstanding today.
async function computeDues(emp, period = {}) {
  const slipKey = period.year && period.month ? periodKey(period.year, period.month) : null;
  const lines = [];

  const advances = await EmployeeAdvance.findAll({
    where: { employeeId: emp.id, status: 'Disbursed' },
    order: [['disbursementDate', 'ASC'], ['id', 'ASC']],
  });
  for (const adv of advances) {
    const remaining = round2(Number(adv.amount) - Number(adv.paidAmount || 0));
    if (remaining <= 0) continue;
    const installment = round2(Math.min(Number(adv.monthlyDeduction) || remaining, remaining));
    const startsKey = adv.targetYear && adv.targetMonth ? periodKey(adv.targetYear, adv.targetMonth) : null;
    lines.push({
      key: `adv:${adv.id}`,
      kind: 'advance',
      advanceId: adv.id,
      advanceType: adv.type,
      title: remaining > installment
        ? `${adv.type} – installment (৳${remaining.toLocaleString()} left)`
        : `${adv.type} – balance`,
      amount: installment, full: remaining, outstanding: remaining,
      startsFrom: startsKey ? { ...keyToYM(startsKey), label: ymLabel(adv.targetYear, adv.targetMonth) } : null,
      date: dayStr(adv.disbursementDate),
      requestDate: dayStr(adv.requestDate) || dayStr(adv.createdAt),
      includeDefault: slipKey === null || startsKey === null || startsKey <= slipKey,
    });
  }

  const bills = await SalaryDeduction.findAll({
    where: { employeeId: emp.id, type: 'Deduction', status: 'Pending' },
    order: [['year', 'ASC'], ['month', 'ASC'], ['id', 'ASC']],
  });
  for (const b of bills) {
    const amount = round2(b.amount);
    if (amount <= 0) continue;
    lines.push({
      key: `ded:${b.id}`,
      kind: b.source === 'Lunch' ? 'lunch' : 'bill',
      deductionId: b.id,
      title: b.title,
      note: b.note || '',
      amount, full: amount, outstanding: amount,
      year: b.year, month: b.month,
      date: dayStr(b.dueDate) || dayStr(b.createdAt),
      source: b.source || 'Manual',
      carried: !!b.carriedFromId,
      includeDefault: slipKey === null || periodKey(b.year, b.month) <= slipKey,
    });
  }

  const billing = await getLunchBilling();
  lines.push(...await computeLunchLines(emp, slipKey, billing));
  return lines;
}

/* ---------------- Payslip figures ---------------- */

async function computeSlipFigures(emp, year, month, { overrides, gross } = {}) {
  // lazy: payroll.js requires this file too
  const { computeStandingAdjustments } = require('./payroll');
  const grossSalary = gross !== undefined && gross !== null ? Number(gross) || 0 : grossOf(emp);

  const standing = await computeStandingAdjustments(emp.id, year, month);
  const additionRows = await SalaryDeduction.findAll({
    where: { employeeId: emp.id, year, month, status: 'Pending', type: 'Addition' },
    order: [['createdAt', 'ASC']],
  });
  const additionTotal = round2(sum(additionRows, (r) => r.amount) + standing.additionTotal);

  const allLines = await computeDues(emp, { year, month });
  const chosen = pickLines(allLines, overrides);
  const base = round2(grossSalary + additionTotal - standing.deductionTotal);
  const settled = settleLines(base, chosen);

  const advanceDeduction = sum(settled.filter((l) => l.kind === 'advance'), (l) => l.deducted);
  const duesOther = sum(settled.filter((l) => l.kind !== 'advance'), (l) => l.deducted);
  const otherDeduction = round2(standing.deductionTotal + duesOther);
  const totalDeduction = round2(advanceDeduction + otherDeduction);
  const netSalary = round2(grossSalary - totalDeduction + additionTotal);
  const breakdown = settled
    .filter((l) => l.kind === 'advance' && l.deducted > 0)
    .map((l) => ({
      advanceId: l.advanceId,
      type: l.advanceType,
      deduct: l.deducted,
      requestDate: l.requestDate || null,
    }));

  return {
    grossSalary, standingRows: standing.rows, standingDeduction: standing.deductionTotal,
    additionRows, additionTotal, allLines, settled,
    advanceDeduction, otherDeduction, totalDeduction, netSalary, breakdown,
  };
}

// Small JSON snapshot kept on the payslip (duesBreakdown).
const snapshotLines = (settled) => settled
  .filter((l) => l.requested > 0)
  .map((l) => ({
    key: l.key, kind: l.kind, title: l.title,
    requested: l.requested, deducted: l.deducted, carried: l.carried,
    ...(l.year ? { year: l.year, month: l.month } : {}),
  }));

/* ---------------- Pay / undo ---------------- */

// Writes a settlement inside the pay transaction.
async function applySettlement(slip, settled, t, actor = 'Payroll') {
  for (const l of settled) {
    if (!(l.deducted > 0)) continue;
    const settledInfo = { status: 'Applied', paySlipId: slip.id, settledMonth: slip.month, settledYear: slip.year };

    if (l.kind === 'advance') {
      const adv = await EmployeeAdvance.findByPk(l.advanceId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!adv) continue;
      adv.paidAmount = round2(Number(adv.paidAmount || 0) + l.deducted);
      if (adv.paidAmount >= Number(adv.amount) - 0.005) adv.status = 'Completed';
      await adv.save({ transaction: t });
    } else if (l.deductionId) {
      const row = await SalaryDeduction.findByPk(l.deductionId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!row || row.status !== 'Pending') throw new Error('A due changed while paying. Close the window and try again.');
      const full = round2(row.amount);
      if (l.deducted < full - 0.005) {
        await SalaryDeduction.create({
          employeeId: row.employeeId,
          title: /\(balance\)$/.test(row.title) ? row.title : `${row.title} (balance)`,
          amount: round2(full - l.deducted),
          month: row.month, year: row.year, note: row.note || '', type: 'Deduction', status: 'Pending',
          source: row.source || 'Manual', dueDate: row.dueDate, carriedFromId: row.id, addedBy: actor,
        }, { transaction: t });
        row.originalAmount = full;
        row.amount = l.deducted;
      }
      Object.assign(row, settledInfo);
      await row.save({ transaction: t });
    } else if (l.kind === 'lunch') {
      const row = await SalaryDeduction.create({
        employeeId: slip.employeeId, title: l.title, amount: l.deducted,
        month: l.month, year: l.year, note: l.monthly ? 'Monthly lunch charge' : `${l.meals} meals × ৳${l.rate}`, type: 'Deduction',
        source: 'Lunch', dueDate: `${l.year}-${pad(l.month)}-01`, addedBy: actor, ...settledInfo,
      }, { transaction: t });
      if (l.deducted < l.full - 0.005) {
        await SalaryDeduction.create({
          employeeId: slip.employeeId, title: `${l.title} (balance)`, amount: round2(l.full - l.deducted),
          month: l.month, year: l.year, note: '', type: 'Deduction', status: 'Pending', source: 'Lunch',
          dueDate: `${l.year}-${pad(l.month)}-01`, carriedFromId: row.id, addedBy: actor,
        }, { transaction: t });
      }
    }
  }
}

// Puts the bills / lunch cleared by a payslip back to pending (advance balances are
// restored by the unpay route from advanceBreakdown, as before).
async function restoreSettlement(slip, t) {
  const rows = await SalaryDeduction.findAll({ where: { paySlipId: slip.id }, transaction: t });
  const clear = { status: 'Pending', paySlipId: null, settledMonth: null, settledYear: null };
  for (const row of rows) {
    if (row.type === 'Addition') {
      Object.assign(row, clear);
      await row.save({ transaction: t });
      continue;
    }
    const carries = await SalaryDeduction.findAll({ where: { carriedFromId: row.id }, transaction: t });
    const balanceAlreadyPaid = carries.some((c) => c.status === 'Applied');

    if (row.source === 'Lunch' && !row.carriedFromId && !balanceAlreadyPaid) {
      // lunch rows are created at pay time: remove them so the month is worked out again
      for (const c of carries) await c.destroy({ transaction: t });
      await row.destroy({ transaction: t });
      continue;
    }
    if (row.originalAmount !== null && row.originalAmount !== undefined) {
      if (!balanceAlreadyPaid) {
        for (const c of carries) await c.destroy({ transaction: t });
        row.amount = row.originalAmount;
      }
      row.originalAmount = null;
    }
    Object.assign(row, clear);
    await row.save({ transaction: t });
  }
}

// Ledger accounts the recovered advances go back to (the Debit account used when
// the advance was disbursed, e.g. "Staff Advance"). Returns [{ accountName, amount }].
async function advanceRecoveryAccounts(breakdown, t) {
  const out = new Map();
  for (const b of breakdown || []) {
    const adv = await EmployeeAdvance.findByPk(b.advanceId, {
      include: [{ model: OfficeExpense, as: 'officeExpense', attributes: ['drAccount'] }],
      transaction: t,
    });
    const name = adv?.officeExpense?.drAccount;
    if (!name) continue;
    out.set(name, round2((out.get(name) || 0) + Number(b.deduct || 0)));
  }
  return [...out.entries()].map(([accountName, amount]) => ({ accountName, amount }));
}

/* ---------------- Salary pending (company owes the employee) ---------------- */

async function computeSalaryPending(emp) {
  const first = await PaySlip.findOne({ order: [['year', 'ASC'], ['month', 'ASC']], attributes: ['year', 'month'] });
  if (!first) return { months: [], total: 0 };
  const currentKey = keyOfDate(todayStr());
  const endKey = currentKey - 1; // this month's salary is not due yet
  let startKey = periodKey(first.year, first.month);
  const joined = dayStr(emp.joiningDate);
  if (joined) startKey = Math.max(startKey, keyOfDate(joined));
  startKey = Math.max(startKey, endKey - MAX_MONTHS_BACK + 1);

  const slips = await PaySlip.findAll({ where: { employeeId: emp.id }, attributes: ['id', 'year', 'month', 'status', 'netSalary'] });
  const byKey = new Map(slips.map((s) => [periodKey(s.year, s.month), s]));
  const months = [];
  for (let k = startKey; k <= endKey; k += 1) {
    const s = byKey.get(k);
    if (s && s.status === 'Paid') continue;
    const { year, month } = keyToYM(k);
    months.push({
      year, month, label: ymLabel(year, month),
      status: s ? 'Draft' : 'Not generated',
      amount: round2(s ? s.netSalary : grossOf(emp)),
      slipId: s ? s.id : null,
    });
  }
  return { months, total: sum(months, (m) => m.amount) };
}

/* ---------------- Ledger: pending + settled history ---------------- */

function summarizeLines(lines, slipLines) {
  const outstanding = sum(lines, (l) => l.outstanding);
  return {
    total: outstanding,
    advance: sum(lines.filter((l) => l.kind === 'advance'), (l) => l.outstanding),
    bills: sum(lines.filter((l) => l.kind === 'bill'), (l) => l.outstanding),
    lunch: sum(lines.filter((l) => l.kind === 'lunch'), (l) => l.outstanding),
    // what the next salary would take by default
    nextSalary: sum(pickLines(slipLines || lines, undefined), (l) => l.amount),
  };
}

async function computeDuesHistory(employeeId, limit = 12) {
  const slips = await PaySlip.findAll({
    where: { employeeId, status: 'Paid' },
    order: [['year', 'DESC'], ['month', 'DESC']],
    limit,
  });
  if (!slips.length) return [];
  const rows = await SalaryDeduction.findAll({
    where: { paySlipId: slips.map((s) => s.id), type: 'Deduction' },
    order: [['year', 'ASC'], ['month', 'ASC'], ['id', 'ASC']],
  });
  return slips.map((s) => {
    let adv = [];
    try { adv = s.advanceBreakdown ? JSON.parse(s.advanceBreakdown) : []; } catch { adv = []; }
    const lines = [
      ...adv.map((b) => ({ kind: 'advance', title: `${b.type || 'Advance'} – installment`, amount: round2(b.deduct) })),
      ...rows.filter((r) => r.paySlipId === s.id).map((r) => ({
        kind: r.source === 'Lunch' ? 'lunch' : 'bill', title: r.title, amount: round2(r.amount), year: r.year, month: r.month,
      })),
    ];
    return {
      slipId: s.id, year: s.year, month: s.month, label: ymLabel(s.year, s.month),
      paidDate: dayStr(s.paidDate), netSalary: round2(s.netSalary),
      lines, total: sum(lines, (l) => l.amount),
    };
  });
}

/* ---------------- Payslip detail (view / PDF) ---------------- */

// Paid slips store the installment list without the request date. Look the
// date up so a printed payslip can tell two advances for the same person apart.
async function attachAdvanceDates(breakdown) {
  const rows = Array.isArray(breakdown) ? breakdown : [];
  const ids = [...new Set(rows.map((b) => b.advanceId).filter(Boolean))];
  if (!ids.length) return rows;
  const advs = await EmployeeAdvance.findAll({
    where: { id: ids },
    attributes: ['id', 'requestDate', 'createdAt'],
  });
  const byId = new Map(advs.map((a) => [a.id, dayStr(a.requestDate) || dayStr(a.createdAt)]));
  return rows.map((b) => ({ ...b, requestDate: b.requestDate || byId.get(b.advanceId) || null }));
}

async function slipDetail(slip, emp) {
  const json = slip.toJSON();
  const parse = (txt) => { try { return txt ? JSON.parse(txt) : []; } catch { return []; } };
  if (slip.status === 'Paid') {
    const rows = await SalaryDeduction.findAll({ where: { paySlipId: slip.id }, order: [['year', 'ASC'], ['month', 'ASC'], ['id', 'ASC']] });
    return {
      ...json,
      advanceBreakdown: await attachAdvanceDates(parse(slip.advanceBreakdown)),
      standingBreakdown: parse(slip.standingBreakdown),
      duesBreakdown: parse(slip.duesBreakdown),
      deductions: rows.filter((r) => r.type !== 'Addition').map((r) => r.toJSON()),
      additions: rows.filter((r) => r.type === 'Addition').map((r) => r.toJSON()),
    };
  }
  const f = await computeSlipFigures(emp || slip.employee, slip.year, slip.month, { gross: slip.grossSalary });
  return {
    ...json,
    advanceDeduction: f.advanceDeduction, otherDeduction: f.otherDeduction, otherAddition: f.additionTotal,
    totalDeduction: f.totalDeduction, netSalary: f.netSalary,
    advanceBreakdown: f.breakdown,
    standingBreakdown: f.standingRows,
    duesBreakdown: snapshotLines(f.settled),
    deductions: f.settled.filter((l) => l.kind !== 'advance' && l.deducted > 0)
      .map((l) => ({ id: l.key, title: l.title, amount: l.deducted, note: l.note || '', status: 'Pending' })),
    additions: f.additionRows.map((r) => r.toJSON()),
  };
}

module.exports = {
  periodKey, keyToYM, round2, ymLabel, todayStr,
  pickLines, settleLines,
  getLunchBilling, lunchMealsForMonth, computeLunchLines,
  computeDues, computeSlipFigures, snapshotLines,
  applySettlement, restoreSettlement, advanceRecoveryAccounts,
  computeSalaryPending, summarizeLines, computeDuesHistory, slipDetail,
};
