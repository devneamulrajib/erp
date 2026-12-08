// Pure payroll-dues checks. No database. Run: node test-dues-logic.js
const assert = require('assert');
const dues = require('./utils/dues');

const {
  periodKey, pickLines, settleLines, loanSchedule, resolvePayAmount, cashPaid,
  ownSalaryAmount, salaryWindow, selectUnpaidKeys,
  pauseAdvancePeriods, resumeAdvancePeriods, monthIsPaused,
  isRunningPeriod, carryMonths,
} = dues;

function loan(over) {
  return loanSchedule({
    type: 'Loan', amount: 12000, paidAmount: 0, monthlyDeduction: 2000,
    targetYear: 2026, targetMonth: 10, slipYear: 2026, slipMonth: 12,
    pausePeriods: [],
    ...over,
  });
}

// Existing line picking and settlement.
const lines = [
  { key: 'a', amount: 100, full: 400, includeDefault: true },
  { key: 'b', amount: 50, full: 50, includeDefault: false },
  { key: 'c', amount: 80, full: 80, includeDefault: true },
];
assert.deepStrictEqual(pickLines(lines).map((l) => l.key), ['a', 'c']);
assert.deepStrictEqual(pickLines(lines, [{ key: 'b', amount: 20 }, { key: 'a', amount: 999 }]).map((l) => [l.key, l.amount]), [['a', 400], ['b', 20]]);
const settled = settleLines(120, [{ key: 'a', amount: 100, full: 100 }, { key: 'b', amount: 50, full: 50 }]);
assert.strictEqual(settled[0].deducted, 100);
assert.strictEqual(settled[1].deducted, 20);
assert.strictEqual(settled[1].carried, 30);

// Loan: Oct and Nov were not paid, December takes three installments.
const dec = loan();
assert.strictEqual(dec.amount, 6000);
assert.strictEqual(dec.missed, 2);
assert.strictEqual(dec.includeDefault, true);
assert.strictEqual(dec.installments, 3);

// One installment already deducted, November skipped: December takes the two that are left in the schedule.
const afterSkip = loan({ paidAmount: 2000 });
assert.strictEqual(afterSkip.amount, 4000);
assert.strictEqual(afterSkip.missed, 1);

// Never more than the balance.
const capped = loan({ amount: 5000, paidAmount: 0 });
assert.strictEqual(capped.amount, 5000);
assert.strictEqual(capped.includeDefault, true);

// Advance salary is the whole balance, even when a monthly figure is smaller.
const advance = loanSchedule({
  type: 'Advance Salary', amount: 8000, paidAmount: 1500, monthlyDeduction: 2000,
  targetYear: 2026, targetMonth: 9, slipYear: 2026, slipMonth: 12,
});
assert.strictEqual(advance.amount, 6500);
assert.strictEqual(advance.includeDefault, true);
assert.strictEqual(advance.missed, 0);

// A paused month is not an installment, and it is not ticked.
const pausedDec = periodKey(2026, 12);
const paused = loan({ pausePeriods: [{ fromKey: pausedDec, toKey: null }] });
assert.strictEqual(paused.includeDefault, false);
assert.strictEqual(paused.elapsed, 2);
assert.strictEqual(paused.amount, 4000);

// Resume the same month drops the pause. Resume the next month keeps December paused.
const opened = pauseAdvancePeriods([], periodKey(2026, 12), 'later');
assert.strictEqual(monthIsPaused(periodKey(2026, 12), opened), true);
assert.strictEqual(resumeAdvancePeriods(opened, periodKey(2026, 12)).length, 0);
const kept = resumeAdvancePeriods(opened, periodKey(2027, 1));
assert.strictEqual(monthIsPaused(periodKey(2026, 12), kept), true);
assert.strictEqual(monthIsPaused(periodKey(2027, 1), kept), false);
const resumed = loan({ pausePeriods: kept, slipYear: 2027, slipMonth: 1 });
assert.strictEqual(resumed.includeDefault, true);
assert.strictEqual(resumed.elapsed, 3);
assert.strictEqual(resumed.amount, 6000);

// Not started yet: shown, not ticked.
const future = loan({ slipYear: 2026, slipMonth: 9 });
assert.strictEqual(future.started, false);
assert.strictEqual(future.includeDefault, false);

// Partial pay.
assert.deepStrictEqual(resolvePayAmount(18000, undefined), { payAmount: 18000, balance: 0 });
assert.deepStrictEqual(resolvePayAmount(18000, 10000), { payAmount: 10000, balance: 8000 });
assert.strictEqual(resolvePayAmount(18000, 19000).error.includes('cannot be more'), true);
assert.strictEqual(resolvePayAmount(18000, 0).error.includes('greater than 0'), true);

// Cash actually paid. An included month and a partial payment must not be counted twice.
assert.strictEqual(cashPaid({ status: 'Paid', netSalary: 18000, amountPaid: null, settledByPaySlipId: null }), 18000);
assert.strictEqual(cashPaid({ status: 'Paid', netSalary: 18000, amountPaid: 10000 }), 10000);
assert.strictEqual(cashPaid({ status: 'Paid', netSalary: 20000, amountPaid: 0, settledByPaySlipId: 9 }), 0);
assert.strictEqual(cashPaid({ status: 'Paid', netSalary: 30000, amountPaid: 0, markedPaid: true }), 0);
assert.strictEqual(cashPaid({ status: 'Draft', netSalary: 20000 }), 0);

// Own salary ignores dues. Standing deductions come off; bonuses stay in.
assert.strictEqual(ownSalaryAmount({ gross: 20000, additions: 1000, standingDeduction: 500 }), 20500);
assert.strictEqual(ownSalaryAmount({ gross: 100, standingDeduction: 500 }), 0);

// Unpaid window: payroll start, joining date, and only months that are not Paid.
const win = salaryWindow({ firstKey: periodKey(2026, 8), joinedKey: periodKey(2026, 10), endKey: periodKey(2026, 12) });
assert.deepStrictEqual(win, { startKey: periodKey(2026, 10), endKey: periodKey(2026, 12) });
const unpaid = selectUnpaidKeys(win.startKey, win.endKey, new Set([periodKey(2026, 11)]));
assert.deepStrictEqual(unpaid, [periodKey(2026, 10), periodKey(2026, 12)]);
assert.strictEqual(salaryWindow({ firstKey: periodKey(2026, 6), endKey: periodKey(2026, 12), maxBack: 2 }).startKey, periodKey(2026, 11));

// December is still running on 8 Dec, so earlier unpaid months are not folded into it.
assert.strictEqual(isRunningPeriod(2026, 12, '2026-12-08'), true);
assert.strictEqual(isRunningPeriod(2026, 11, '2026-12-08'), false);
const pending = [{ amount: 12000, label: 'Oct 2026' }, { amount: 12000, label: 'Nov 2026' }, { amount: 0, label: 'Empty' }];
assert.deepStrictEqual(carryMonths(pending, true), []);
assert.deepStrictEqual(carryMonths(pending, false).map((m) => m.label), ['Oct 2026', 'Nov 2026']);

console.log('dues logic ok');
