// server/utils/lunchCredits.js
// Missed lunch credits: when the office cannot give an employee lunch on a day, admin
// issues a credit (default ৳120, HRM > Lunch settings). The employee asks for it in
// cash or with salary; admin pays it in cash or adds it to a month's payslip as an
// Addition (SalaryDeduction type 'Addition', source 'LunchCredit').
// Paid / Salary are final states and every change runs in a locked transaction, so a
// credit can never be paid twice.
const sequelize = require('../config/db');
const { Employee, PaySlip, SalaryDeduction } = require('../models/associations');
const { getEmployeeServiceModels } = require('../models/EmployeeServices');

const OPEN_STATES = ['Open', 'Requested'];
const METHODS = ['Cash', 'Salary'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const bdt = (n) => `৳${round2(n).toLocaleString('en-IN')}`;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

function summarize(rows) {
  const by = (st) => rows.filter((r) => r.status === st);
  const total = (list) => round2(list.reduce((s, r) => s + (Number(r.amount) || 0), 0));
  return {
    open: { count: by('Open').length, amount: total(by('Open')) },
    requested: { count: by('Requested').length, amount: total(by('Requested')) },
    paid: { count: by('Paid').length, amount: total(by('Paid')) },
    salary: { count: by('Salary').length, amount: total(by('Salary')) },
    unpaid: total(rows.filter((r) => OPEN_STATES.includes(r.status))),
  };
}

// Pays credits. method 'Cash' = handed over now; 'Salary' = added to the payslip of year/month.
async function settleCredits(ids, { method, year, month, note, actor }) {
  const { LunchCredit } = getEmployeeServiceModels();
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!list.length) throw httpError(400, 'Pick at least one missed lunch.');
  if (!METHODS.includes(method)) throw httpError(400, 'Choose Cash or With salary.');
  if (method === 'Salary') {
    if (!year || !month) { // default: this month's salary (Asia/Dhaka)
      const today = new Date().toLocaleDateString('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Asia/Dhaka' });
      year = Number(today.slice(0, 4)); month = Number(today.slice(5, 7));
    }
    year = Number(year); month = Number(month);
    if (!Number.isInteger(year) || year < 2000 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw httpError(400, 'Pick the salary month to add it to.');
    }
  }

  const affected = [];
  await sequelize.transaction(async (t) => {
    const rows = await LunchCredit.findAll({ where: { id: list }, transaction: t, lock: t.LOCK.UPDATE });
    if (rows.length !== list.length) throw httpError(404, 'Some of these missed lunches were not found. Refresh and try again.');
    const done = rows.filter((r) => !OPEN_STATES.includes(r.status));
    if (done.length) throw httpError(409, `${done.length} of these ${done.length === 1 ? 'is' : 'are'} already paid or cancelled. Refresh and try again.`);

    const now = new Date();
    const byEmp = new Map();
    rows.forEach((r) => byEmp.set(r.employeeId, [...(byEmp.get(r.employeeId) || []), r]));

    for (const [employeeId, credits] of byEmp) {
      const amount = round2(credits.reduce((s, r) => s + (Number(r.amount) || 0), 0));
      let deduction = null;
      if (method === 'Salary') {
        const slip = await PaySlip.findOne({ where: { employeeId, year, month }, transaction: t });
        if (slip && slip.status === 'Paid') {
          throw httpError(409, `The ${MONTH_SHORT[month - 1]} ${year} salary is already paid. Pick a later month or pay in cash.`);
        }
        const dates = credits.map((r) => String(r.date).slice(0, 10)).sort();
        deduction = await SalaryDeduction.create({
          employeeId,
          title: `Missed lunch allowance (${credits.length} day${credits.length === 1 ? '' : 's'})`,
          amount, month, year,
          note: `Lunch not given: ${dates.join(', ')}`.slice(0, 250),
          type: 'Addition', status: 'Pending', source: 'LunchCredit',
          dueDate: `${year}-${String(month).padStart(2, '0')}-01`,
          addedBy: actor || 'Admin',
        }, { transaction: t });
      }
      for (const r of credits) {
        r.status = method === 'Cash' ? 'Paid' : 'Salary';
        if (!r.claimMethod) r.claimMethod = method;
        r.settledAt = now;
        r.settledBy = actor || 'Admin';
        r.settleNote = note ? String(note).slice(0, 255) : null;
        if (deduction) {
          r.salaryDeductionId = deduction.id;
          r.salaryYear = year;
          r.salaryMonth = month;
        }
        await r.save({ transaction: t });
      }
      affected.push({ employeeId, count: credits.length, amount, salaryDeductionId: deduction?.id || null });
    }
  });

  // After commit: refresh draft payslips and tell the employees (never fails the request).
  const { syncEmployeeDrafts } = require('./payroll');
  const { notifyEmployee } = require('./notify');
  for (const a of affected) {
    try {
      if (method === 'Salary') await syncEmployeeDrafts(a.employeeId, actor);
      await notifyEmployee(
        a.employeeId, 'LunchCredit',
        method === 'Cash'
          ? `Missed lunch allowance paid in cash: ${bdt(a.amount)} (${a.count} day${a.count === 1 ? '' : 's'}).`
          : `Missed lunch allowance ${bdt(a.amount)} added to your ${MONTH_SHORT[month - 1]} ${year} salary.`,
        'LunchCredit', null,
      );
    } catch (err) {
      console.error('Lunch credit follow-up failed:', err.message);
    }
  }
  return { method, employees: affected.length, count: affected.reduce((s, a) => s + a.count, 0), amount: round2(affected.reduce((s, a) => s + a.amount, 0)) };
}

const creditJson = (r, employee) => ({
  ...r.toJSON(),
  date: String(r.date).slice(0, 10),
  amount: round2(r.amount),
  ...(employee !== undefined ? { employee } : {}),
});

async function employeesById(ids) {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return {};
  const rows = await Employee.findAll({ where: { id: uniq }, attributes: ['id', 'name', 'code', 'department', 'designation'] });
  return Object.fromEntries(rows.map((e) => [e.id, e.toJSON()]));
}

module.exports = { OPEN_STATES, METHODS, httpError, summarize, settleCredits, creditJson, employeesById, round2, bdt };
