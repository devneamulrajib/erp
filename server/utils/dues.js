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

function parsePausePeriods(raw) {
  if (!raw) return [];
  let list = raw;
  if (typeof raw === 'string') {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list
    .map((p) => ({
      fromKey: Number(p.fromKey),
      toKey: p.toKey == null || p.toKey === '' ? null : Number(p.toKey),
      note: String(p.note || '').slice(0, 250),
    }))
    .filter((p) => Number.isFinite(p.fromKey));
}

// A month key is paused when it sits inside a closed range, or on/after an open one.
function monthIsPaused(key, periods) {
  const k = Number(key);
  if (!Number.isFinite(k)) return false;
  return parsePausePeriods(periods).some((p) => k >= p.fromKey && (p.toKey == null || k <= p.toKey));
}

// Pause starts at fromKey and stays open until resume. Pausing again only updates the note.
function pauseAdvancePeriods(periods, fromKey, note) {
  const list = parsePausePeriods(periods).map((p) => ({ ...p }));
  const open = list.find((p) => p.toKey == null);
  const text = String(note || '').slice(0, 250);
  if (open) {
    if (text) open.note = text;
    return list;
  }
  list.push({ fromKey: Number(fromKey), toKey: null, note: text });
  return list;
}

// Resume in resumeKey: months strictly before that key stay paused.
// Pausing and resuming in the same month drops the period, so that month is deducted.
function resumeAdvancePeriods(periods, resumeKey) {
  const end = Number(resumeKey) - 1;
  return parsePausePeriods(periods).flatMap((p) => {
    if (p.toKey != null) return [p];
    if (end < p.fromKey) return [];
    return [{ ...p, toKey: end }];
  });
}

// What an advance or loan contributes to one payslip.
// Advance Salary (usually one repayment month) offers the full remaining balance.
// A Loan offers every installment month that has arrived and was not paused,
// minus what was already deducted, and never more than the balance.
// Missed months are ones whose salary was not paid, or whose installment was skipped.
function loanSchedule({
  type, amount, paidAmount = 0, monthlyDeduction = 0,
  targetYear, targetMonth, slipYear, slipMonth, pausePeriods,
} = {}) {
  const original = round2(amount);
  const paid = round2(Math.max(0, paidAmount));
  const remaining = round2(Math.max(0, original - paid));
  const isLoan = type === 'Loan';
  const slipKey = slipYear && slipMonth ? periodKey(slipYear, slipMonth) : null;
  const startKey = targetYear && targetMonth ? periodKey(targetYear, targetMonth) : null;
  const started = slipKey === null || startKey === null || startKey <= slipKey;
  const paused = slipKey !== null && monthIsPaused(slipKey, pausePeriods);
  const step = round2(monthlyDeduction > 0 ? monthlyDeduction : remaining);
  const one = round2(Math.min(step > 0 ? step : remaining, remaining));

  let elapsed = 0;
  if (isLoan && started && slipKey !== null && remaining > 0) {
    const from = startKey === null ? slipKey : startKey;
    for (let k = from; k <= slipKey; k += 1) {
      if (!monthIsPaused(k, pausePeriods)) elapsed += 1;
    }
  }

  let gap = remaining;
  if (!started) gap = isLoan ? one : remaining;
  else if (isLoan) {
    const shouldHave = round2(Math.min(original, (step > 0 ? step : 0) * elapsed));
    gap = round2(Math.max(0, Math.min(remaining, shouldHave - paid)));
  }

  let deduct = gap;
  let includeDefault = started && !paused && gap > 0;
  if (!started) {
    deduct = isLoan ? one : remaining;
    includeDefault = false;
  } else if (paused) {
    deduct = gap > 0 ? gap : one;
    includeDefault = false;
  } else if (!(gap > 0) && remaining > 0) {
    // Installments already caught up (paid ahead). Show one installment, unticked.
    deduct = one;
    includeDefault = false;
  }

  const unit = step > 0 ? step : (deduct || 1);
  const ratio = unit > 0 ? round2(deduct) / unit : 0;
  const whole = Math.abs(ratio - Math.round(ratio)) < 0.02;
  const installments = !isLoan || !(deduct > 0) ? 1 : (whole ? Math.max(1, Math.round(ratio)) : Math.max(1, Math.ceil(ratio - 1e-9)));
  // Extra installment-months inside this deduction, beyond the one that is due now.
  const missed = isLoan && ratio > 1.02 ? (whole ? Math.round(ratio) - 1 : Math.floor(ratio)) : 0;

  return {
    remaining, original, paused, started, elapsed,
    amount: round2(Math.max(0, deduct)),
    includeDefault,
    missed,
    installment: unit,
    installments,
  };
}

// Full net is the default. A smaller amount is a partial payment; the rest is carried.
function resolvePayAmount(net, requested) {
  const full = round2(Math.max(0, Number(net) || 0));
  if (requested === undefined || requested === null || requested === '') {
    return { payAmount: full, balance: 0 };
  }
  const payAmount = round2(Number(requested));
  if (!Number.isFinite(payAmount) || payAmount < 0) return { error: 'Amount to pay is not valid' };
  if (payAmount - full > 0.001) return { error: 'Amount to pay cannot be more than the net salary' };
  if (payAmount <= 0 && full > 0) return { error: 'Enter an amount greater than 0, or pay the full net salary' };
  return { payAmount, balance: round2(full - payAmount) };
}

// Cash that left the bank for this slip. A month included in a later payslip
// has no voucher of its own. Older paid slips (amountPaid null) paid the full net.
function cashPaid(slip) {
  if (!slip || slip.status !== 'Paid') return 0;
  if (slip.settledByPaySlipId) return 0;
  if (slip.amountPaid !== null && slip.amountPaid !== undefined && slip.amountPaid !== '') return round2(slip.amountPaid);
  return round2(slip.netSalary);
}

// One month's own salary, before employee dues. Dues are taken once, on the
// payslip that is actually paid, so they are not also baked into a carried month.
function ownSalaryAmount({ gross = 0, additions = 0, standingAddition = 0, standingDeduction = 0 } = {}) {
  return round2(Math.max(0,
    (Number(gross) || 0) + (Number(additions) || 0) + (Number(standingAddition) || 0) - (Number(standingDeduction) || 0)));
}

// Same window as computeSalaryPending: payroll start, joining date, and a cap
// of MAX_MONTHS_BACK, ending at endKey (the month before the payslip, or last month).
function salaryWindow({ firstKey, joinedKey, endKey, maxBack = MAX_MONTHS_BACK } = {}) {
  const end = Number(endKey);
  const first = Number(firstKey);
  if (!first || !end || end < 1) return null;
  let start = first;
  if (joinedKey) start = Math.max(start, Number(joinedKey));
  start = Math.max(start, end - maxBack + 1);
  if (start > end) return null;
  return { startKey: start, endKey: end };
}

function selectUnpaidKeys(startKey, endKey, paidKeys) {
  const paid = paidKeys instanceof Set ? paidKeys : new Set(paidKeys || []);
  const out = [];
  for (let k = Number(startKey); k <= Number(endKey); k += 1) {
    if (!paid.has(k)) out.push(k);
  }
  return out;
}

function nextPeriod(year, month) {
  return keyToYM(periodKey(year, month) + 1);
}

// The calendar month still in progress (Dhaka). Its salary is not what HR pays yet.
function isRunningPeriod(year, month, today = todayStr()) {
  const day = String(today || '');
  return Number(year) === Number(day.slice(0, 4)) && Number(month) === Number(day.slice(5, 7));
}

// Earlier unpaid months fold into a closed month's payslip. They stay separate
// while that month is still running, so HR pays November on its own.
function carryMonths(pending, running) {
  if (running) return [];
  return (pending || []).filter((m) => m.amount > 0);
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
  // No payslip month: describe dues as of the current month (the dues ledger).
  const view = slipKey ? { year: Number(period.year), month: Number(period.month) } : (() => {
    const today = todayStr();
    return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  })();

  const advances = await EmployeeAdvance.findAll({
    where: { employeeId: emp.id, status: 'Disbursed' },
    order: [['disbursementDate', 'ASC'], ['id', 'ASC']],
  });
  for (const adv of advances) {
    let pausePeriods = parsePausePeriods(adv.pausePeriods);
    if (adv.paused && !pausePeriods.some((p) => p.toKey == null)) {
      pausePeriods = pauseAdvancePeriods(pausePeriods, periodKey(view.year, view.month), adv.pauseNote);
    }
    const plan = loanSchedule({
      type: adv.type,
      amount: adv.amount,
      paidAmount: adv.paidAmount,
      monthlyDeduction: adv.monthlyDeduction,
      targetYear: adv.targetYear,
      targetMonth: adv.targetMonth,
      slipYear: view.year,
      slipMonth: view.month,
      pausePeriods,
    });
    if (!(plan.remaining > 0) || !(plan.amount > 0)) continue;
    const startsKey = adv.targetYear && adv.targetMonth ? periodKey(adv.targetYear, adv.targetMonth) : null;
    const left = `৳${plan.remaining.toLocaleString('en-IN')} left`;
    let title;
    if (adv.type === 'Loan' && plan.missed > 0 && plan.installments > 1 && Math.abs(plan.amount - plan.installment * plan.installments) < 0.05) {
      title = `Loan – ${plan.installments} installments (${left})`;
    } else if (adv.type === 'Loan' && plan.missed > 0) title = `Loan – missed installments (${left})`;
    else if (adv.type === 'Loan') title = `Loan – installment (${left})`;
    else title = `${adv.type} – balance (${left})`;
    lines.push({
      key: `adv:${adv.id}`,
      kind: 'advance',
      advanceId: adv.id,
      advanceType: adv.type,
      title,
      amount: plan.amount, full: plan.remaining, outstanding: plan.remaining,
      originalAmount: plan.original,
      reason: adv.reason || '',
      monthlyDeduction: round2(adv.monthlyDeduction),
      missed: plan.missed,
      installments: plan.installments,
      paused: plan.paused,
      pauseNote: plan.paused ? (adv.pauseNote || '') : '',
      startsFrom: startsKey ? { ...keyToYM(startsKey), label: ymLabel(adv.targetYear, adv.targetMonth) } : null,
      date: dayStr(adv.disbursementDate),
      requestDate: dayStr(adv.requestDate) || dayStr(adv.createdAt),
      includeDefault: plan.includeDefault,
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
  // Earlier unpaid months are added onto a closed month. While this month is still
  // running they stay pending, so HR can pay November without paying December.
  const listed = await listSalaryMonths(emp, periodKey(year, month) - 1);
  const running = isRunningPeriod(year, month);
  const unpaidSalaries = running ? [] : listed.pending;
  const salaryCarry = carryMonths(listed.pending, running);
  const additionTotal = round2(
    sum(additionRows, (r) => r.amount) + standing.additionTotal + sum(salaryCarry, (m) => m.amount),
  );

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
      reason: l.reason || '',
      originalAmount: l.originalAmount ?? null,
      outstanding: l.outstanding ?? null,
      missed: l.missed || 0,
      paused: !!l.paused,
      disbursementDate: l.date || null,
    }));

  return {
    grossSalary, standingRows: standing.rows, standingDeduction: standing.deductionTotal,
    additionRows, additionTotal, allLines, settled, salaryCarry, unpaidSalaries,
    monthLedger: { paid: listed.paid, pending: listed.pending, running },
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
      // Carry lines exist only because this payslip paid them. Undo removes them.
      if (row.source === 'SalaryPending') {
        await row.destroy({ transaction: t });
        continue;
      }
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

// Months before endKey that are still Draft or were never generated.
// The amount is that month's own salary (gross, its bonuses, its standing items),
// not a draft net that already subtracted dues — those dues are taken on the
// payslip that actually pays, so a later month cannot count them twice.
async function listSalaryMonths(emp, endKey) {
  const first = await PaySlip.findOne({ order: [['year', 'ASC'], ['month', 'ASC']], attributes: ['year', 'month'] });
  if (!first) return { pending: [], paid: [] };
  const joined = dayStr(emp.joiningDate);
  const window = salaryWindow({
    firstKey: periodKey(first.year, first.month),
    joinedKey: joined ? keyOfDate(joined) : null,
    endKey,
  });
  if (!window) return { pending: [], paid: [] };

  const { computeStandingAdjustments } = require('./payroll');
  const [slips, additions] = await Promise.all([
    PaySlip.findAll({
      where: { employeeId: emp.id },
      attributes: ['id', 'year', 'month', 'status', 'grossSalary', 'netSalary', 'amountPaid', 'markedPaid', 'settledByPaySlipId', 'settledByMonth', 'settledByYear'],
    }),
    SalaryDeduction.findAll({
      where: { employeeId: emp.id, status: 'Pending', type: 'Addition' },
      attributes: ['year', 'month', 'amount', 'source'],
    }),
  ]);
  const byKey = new Map(slips.map((s) => [periodKey(s.year, s.month), s]));
  const paidKeys = new Set(
    slips.filter((s) => s.status === 'Paid').map((s) => periodKey(s.year, s.month)),
  );
  const pending = [];
  const paid = [];
  for (let k = window.startKey; k <= window.endKey; k += 1) {
    const { year, month } = keyToYM(k);
    const slip = byKey.get(k);
    if (paidKeys.has(k)) {
      paid.push({
        year, month, label: ymLabel(year, month),
        amount: round2(slip?.netSalary),
        slipId: slip ? slip.id : null,
        marked: !!(slip && slip.markedPaid),
        included: !!(slip && slip.settledByPaySlipId),
        settledByLabel: slip?.settledByMonth && slip?.settledByYear ? ymLabel(slip.settledByYear, slip.settledByMonth) : null,
      });
      continue;
    }
    const addRows = additions.filter((a) => Number(a.year) === year && Number(a.month) === month && a.source !== 'SalaryPending');
    const standing = await computeStandingAdjustments(emp.id, year, month);
    const gross = slip ? round2(slip.grossSalary) : grossOf(emp);
    const addTotal = sum(addRows, (a) => a.amount);
    const amount = ownSalaryAmount({
      gross,
      additions: addTotal,
      standingAddition: standing.additionTotal,
      standingDeduction: standing.deductionTotal,
    });
    const bits = [slip ? 'Draft payslip has not been paid' : 'Payslip was not generated'];
    if (standing.deductionTotal > 0) bits.push('standing deductions for that month are already taken off');
    if (addTotal > 0) bits.push('includes bonuses added for that month');
    pending.push({
      year, month, label: ymLabel(year, month),
      status: slip ? 'Draft' : 'Not generated',
      amount, gross, slipId: slip ? slip.id : null,
      key: `sal:${year}-${pad(month)}`,
      title: `Salary pending – ${ymLabel(year, month)}`,
      note: bits.join('. '),
      date: `${year}-${pad(month)}-01`,
    });
  }
  return { pending, paid };
}

async function unpaidSalaryMonths(emp, endKey) {
  const { pending } = await listSalaryMonths(emp, endKey);
  return pending;
}

async function computeSalaryPending(emp, endKey) {
  const currentKey = keyOfDate(todayStr());
  const end = endKey === undefined || endKey === null ? currentKey - 1 : endKey;
  const months = await unpaidSalaryMonths(emp, end);
  return { months, total: sum(months, (m) => m.amount) };
}

// Mark every carried month Paid and linked to this payslip, with no voucher of
// its own (the cash is on this payslip). Undo deletes months that did not exist
// before, and puts real drafts back. Returns the months that were linked.
async function settleCarriedSalaries(slip, months, paidOn, t, actor) {
  const emp = slip.employee || {};
  const settled = [];
  for (const line of months || []) {
    if (Number(line.year) === Number(slip.year) && Number(line.month) === Number(slip.month)) continue;
    let child = await PaySlip.findOne({
      where: { employeeId: slip.employeeId, year: line.year, month: line.month },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (child && child.status === 'Paid') {
      throw Object.assign(
        new Error(`${line.label} salary was just paid. Close the window and try again.`),
        { status: 400 },
      );
    }
    const created = !child;
    if (!child) {
      child = PaySlip.build({
        employeeId: slip.employeeId,
        year: line.year,
        month: line.month,
        basicSalary: emp.basicSalary || 0,
        houseRent: emp.houseRent || 0,
        medicalAllowance: emp.medicalAllowance || 0,
        otherAllowance: emp.otherAllowance || 0,
        grossSalary: line.gross || 0,
        generatedBy: actor,
      });
    }
    child.status = 'Paid';
    child.paidDate = paidOn;
    child.settledByPaySlipId = slip.id;
    child.settledByMonth = slip.month;
    child.settledByYear = slip.year;
    child.carryCreated = created;
    child.amountPaid = 0;
    child.balanceCarried = 0;
    child.voucherId = null;
    child.officeExpenseId = null;
    child.budgetCategoryId = null;
    child.netSalary = line.amount;
    child.advanceDeduction = 0;
    child.otherDeduction = 0;
    child.totalDeduction = 0;
    child.advanceBreakdown = '[]';
    child.duesBreakdown = '[]';
    await child.save({ transaction: t });

    const ownAdds = await SalaryDeduction.findAll({
      where: {
        employeeId: slip.employeeId, year: line.year, month: line.month,
        status: 'Pending', type: 'Addition',
      },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    for (const row of ownAdds) {
      if (row.source === 'SalaryPending') continue;
      row.status = 'Applied';
      row.paySlipId = child.id;
      row.settledMonth = slip.month;
      row.settledYear = slip.year;
      await row.save({ transaction: t });
    }

    if (line.amount > 0) {
      await SalaryDeduction.create({
        employeeId: slip.employeeId,
        title: line.title || `Salary pending – ${line.label}`,
        amount: line.amount,
        month: slip.month,
        year: slip.year,
        note: String(line.note || '').slice(0, 250),
        type: 'Addition',
        status: 'Applied',
        source: 'SalaryPending',
        paySlipId: slip.id,
        settledMonth: slip.month,
        settledYear: slip.year,
        dueDate: line.date || null,
        originPaySlipId: child.id,
        addedBy: actor,
      }, { transaction: t });
    }
    settled.push({
      year: line.year, month: line.month, label: line.label,
      amount: line.amount, slipId: child.id, created,
    });
  }
  return settled;
}

async function restoreCarriedSalaries(slip, t) {
  const children = await PaySlip.findAll({
    where: { settledByPaySlipId: slip.id },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  for (const child of children) {
    const rows = await SalaryDeduction.findAll({
      where: { paySlipId: child.id },
      transaction: t,
    });
    for (const row of rows) {
      if (row.source === 'SalaryPending') {
        await row.destroy({ transaction: t });
        continue;
      }
      row.status = 'Pending';
      row.paySlipId = null;
      row.settledMonth = null;
      row.settledYear = null;
      await row.save({ transaction: t });
    }
    if (child.carryCreated) {
      await child.destroy({ transaction: t });
      continue;
    }
    child.status = 'Draft';
    child.paidDate = null;
    child.settledByPaySlipId = null;
    child.settledByMonth = null;
    child.settledByYear = null;
    child.carryCreated = false;
    child.amountPaid = null;
    child.balanceCarried = null;
    await child.save({ transaction: t });
  }
}

// The unpaid part of a partial payment, waiting on the next salary month.
async function createPartialBalance(slip, { balance, payAmount, net, paidOn }, t, actor) {
  if (!(balance > 0)) return null;
  const next = nextPeriod(slip.year, slip.month);
  const note = `Paid Tk ${Number(payAmount).toLocaleString('en-IN')} of Tk ${Number(net).toLocaleString('en-IN')} on ${paidOn}. Balance Tk ${Number(balance).toLocaleString('en-IN')} carries forward.`;
  return SalaryDeduction.create({
    employeeId: slip.employeeId,
    title: `Salary pending – ${ymLabel(slip.year, slip.month)} (part paid)`,
    amount: balance,
    month: next.month,
    year: next.year,
    note: note.slice(0, 250),
    type: 'Addition',
    status: 'Pending',
    source: 'PartialSalary',
    dueDate: paidOn,
    originPaySlipId: slip.id,
    addedBy: actor,
  }, { transaction: t });
}

async function restorePartialBalance(slip, t) {
  const row = await SalaryDeduction.findOne({
    where: { originPaySlipId: slip.id, source: 'PartialSalary' },
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  if (!row) return;
  if (row.status === 'Applied') {
    throw Object.assign(
      new Error('The unpaid part of this salary was paid on a later payslip. Undo that payment first.'),
      { status: 400 },
    );
  }
  await row.destroy({ transaction: t });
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
    let advanceDetails = parse(slip.advanceSnapshot);
    if (!advanceDetails.length) advanceDetails = await attachAdvanceDates(parse(slip.advanceBreakdown));
    return {
      ...json,
      advanceBreakdown: await attachAdvanceDates(parse(slip.advanceBreakdown)),
      standingBreakdown: parse(slip.standingBreakdown),
      duesBreakdown: parse(slip.duesBreakdown),
      salaryCarry: parse(slip.salaryCarryBreakdown),
      advanceDetails,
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
    salaryCarry: f.salaryCarry,
    advanceDetails: f.allLines.filter((l) => l.kind === 'advance'),
    deductions: f.settled.filter((l) => l.kind !== 'advance' && l.deducted > 0)
      .map((l) => ({ id: l.key, title: l.title, amount: l.deducted, note: l.note || '', status: 'Pending' })),
    additions: [
      ...f.additionRows.map((r) => r.toJSON()),
      ...f.salaryCarry.map((l) => ({
        id: l.key, title: l.title, amount: l.amount, note: l.note || '', status: 'Pending', source: 'SalaryPending',
      })),
    ],
  };
}

module.exports = {
  periodKey, keyToYM, round2, ymLabel, todayStr, dayStr,
  pickLines, settleLines,
  parsePausePeriods, monthIsPaused, pauseAdvancePeriods, resumeAdvancePeriods, loanSchedule,
  resolvePayAmount, cashPaid, ownSalaryAmount, salaryWindow, selectUnpaidKeys, nextPeriod,
  isRunningPeriod, carryMonths,
  getLunchBilling, lunchMealsForMonth, computeLunchLines,
  computeDues, computeSlipFigures, snapshotLines,
  applySettlement, restoreSettlement, advanceRecoveryAccounts,
  unpaidSalaryMonths, computeSalaryPending,
  settleCarriedSalaries, restoreCarriedSalaries, createPartialBalance, restorePartialBalance,
  summarizeLines, computeDuesHistory, slipDetail,
};
