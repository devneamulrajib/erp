// server/utils/payroll.js
const { Op } = require('sequelize');
const { Employee, EmployeeAdvance, PaySlip, SalaryDeduction } = require('../models/associations');
const StandingDeduction = require('../models/StandingDeduction');

function grossOf(emp) {
  return (
    (Number(emp.basicSalary) || 0) +
    (Number(emp.houseRent) || 0) +
    (Number(emp.medicalAllowance) || 0) +
    (Number(emp.otherAllowance) || 0)
  );
}

function periodKey(year, month) {
  return Number(year) * 12 + Number(month);
}

async function computeAdvanceDeduction(employeeId, year, month) {
  const { loanSchedule, parsePausePeriods, pauseAdvancePeriods, periodKey: duesKey, round2 } = require('./dues');
  const advances = await EmployeeAdvance.findAll({
    where: { employeeId, status: 'Disbursed' },
    order: [['disbursementDate', 'ASC']],
  });
  const breakdown = [];
  let total = 0;

  for (const adv of advances) {
    let pausePeriods = parsePausePeriods(adv.pausePeriods);
    if (adv.paused && year && month && !pausePeriods.some((p) => p.toKey == null)) {
      pausePeriods = pauseAdvancePeriods(pausePeriods, duesKey(year, month), adv.pauseNote);
    }
    const plan = loanSchedule({
      type: adv.type,
      amount: adv.amount,
      paidAmount: adv.paidAmount,
      monthlyDeduction: adv.monthlyDeduction,
      targetYear: adv.targetYear,
      targetMonth: adv.targetMonth,
      slipYear: year,
      slipMonth: month,
      pausePeriods,
    });
    if (!plan.includeDefault || !(plan.amount > 0)) continue;
    breakdown.push({
      advanceId: adv.id,
      type: adv.type,
      deduct: plan.amount,
      requestDate: adv.requestDate || null,
      reason: adv.reason || '',
      originalAmount: plan.original,
      outstanding: plan.remaining,
      missed: plan.missed,
    });
    total = round2(total + plan.amount);
  }
  return { total, breakdown };
}

// Recurring deductions/additions that apply every month until deactivated
// (e.g. a ৳1000 Food Allowance deducted from every active employee).
// scoped to 'All' employees or one specific employeeId, with an optional
// start/end period window.
async function computeStandingAdjustments(employeeId, year, month) {
  if (!year || !month) return { deductionTotal: 0, additionTotal: 0, rows: [] };
  const currentKey = periodKey(year, month);

  const rows = await StandingDeduction.findAll({
    where: {
      active: true,
      [Op.or]: [{ appliesTo: 'All' }, { appliesTo: 'Employee', employeeId }],
    },
  });

  let deductionTotal = 0;
  let additionTotal = 0;
  const applied = [];

  rows.forEach((r) => {
    if (r.startYear && r.startMonth && periodKey(r.startYear, r.startMonth) > currentKey) return;
    if (r.endYear && r.endMonth && periodKey(r.endYear, r.endMonth) < currentKey) return;

    const amt = Number(r.amount) || 0;
    if (r.type === 'Addition') additionTotal += amt;
    else deductionTotal += amt;
    applied.push({ standingDeductionId: r.id, title: r.title, amount: amt, type: r.type });
  });

  return { deductionTotal, additionTotal, rows: applied };
}

// One-off deductions/additions (SalaryDeduction, status Pending) plus
// standing recurring ones, merged into single totals. deductionRows /
// additionRows are the one-off Sequelize rows (these get marked Applied
// when a slip is paid); standingRows is a snapshot array for display only
// — standing items never get "Applied", they just recur every period.
async function computeAdjustments(employeeId, year, month) {
  const rows = await SalaryDeduction.findAll({
    where: { employeeId, year, month, status: 'Pending' },
    order: [['createdAt', 'ASC']],
  });
  let deductionTotal = 0;
  let additionTotal = 0;
  const deductionRows = [];
  const additionRows = [];
  rows.forEach((r) => {
    if (r.type === 'Addition') {
      additionTotal += Number(r.amount);
      additionRows.push(r);
    } else {
      deductionTotal += Number(r.amount);
      deductionRows.push(r);
    }
  });

  const standing = await computeStandingAdjustments(employeeId, year, month);
  deductionTotal += standing.deductionTotal;
  additionTotal += standing.additionTotal;

  return { deductionTotal, additionTotal, deductionRows, additionRows, standingRows: standing.rows, rows };
}

// Draft figures: pending dues up to this month (advance installments, bills from
// this or earlier months, unbilled lunch) are deducted by default — see utils/dues.js.
async function buildSlipData(emp, year, month) {
  const { computeSlipFigures, snapshotLines } = require('./dues'); // lazy: dues.js requires this file
  const gross = grossOf(emp);
  const f = await computeSlipFigures(emp, year, month, { gross });

  return {
    employeeId: emp.id, year, month,
    basicSalary: emp.basicSalary, houseRent: emp.houseRent,
    medicalAllowance: emp.medicalAllowance, otherAllowance: emp.otherAllowance,
    grossSalary: gross,
    advanceDeduction: f.advanceDeduction, otherDeduction: f.otherDeduction, otherAddition: f.additionTotal,
    totalDeduction: f.totalDeduction, netSalary: f.netSalary,
    advanceBreakdown: JSON.stringify(f.breakdown),
    standingBreakdown: JSON.stringify(f.standingRows),
    duesBreakdown: JSON.stringify(snapshotLines(f.settled)),
    salaryCarryBreakdown: JSON.stringify(f.salaryCarry || []),
    advanceSnapshot: JSON.stringify((f.allLines || []).filter((l) => l.kind === 'advance')),
  };
}

async function syncDraftPaySlip(employeeId, year, month, actorName) {
  const existing = await PaySlip.findOne({ where: { employeeId, year, month } });
  if (!existing || existing.status === 'Paid') return existing || null;

  const emp = await Employee.findByPk(employeeId);
  if (!emp) return null;

  const data = await buildSlipData(emp, year, month);
  Object.assign(existing, data);
  if (actorName) existing.generatedBy = actorName;
  await existing.save();
  return existing;
}

// Re-work every Draft slip of an employee (a due added / paid / undone changes them all).
async function syncEmployeeDrafts(employeeId, actorName) {
  const drafts = await PaySlip.findAll({ where: { employeeId, status: 'Draft' }, attributes: ['year', 'month'] });
  for (const d of drafts) await syncDraftPaySlip(employeeId, d.year, d.month, actorName);
}

module.exports = {
  grossOf, computeAdvanceDeduction, computeAdjustments, computeStandingAdjustments,
  buildSlipData, syncDraftPaySlip, syncEmployeeDrafts, periodKey,
};