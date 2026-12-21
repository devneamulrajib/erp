// Builds balanced debit/credit lines from plain-language money movements.
// The UI never asks users to pick Debit vs Credit; posting still writes
// two equal ledger lines so Trial Balance, P&L and Balance Sheet stay exact.

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function fail(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function totals(lines) {
  return (lines || []).reduce(
    (acc, line) => ({
      debit: acc.debit + (Number(line.debit) || 0),
      credit: acc.credit + (Number(line.credit) || 0),
    }),
    { debit: 0, credit: 0 },
  );
}

function isBalanced(lines, tolerance = 0.01) {
  const { debit, credit } = totals(lines);
  return Math.abs(debit - credit) <= tolerance && debit > 0;
}

function requireAmount(amount) {
  const value = round2(amount);
  if (!(value > 0)) throw fail('Amount must be greater than 0');
  return value;
}

function requireAccounts(left, right, leftLabel, rightLabel) {
  if (left == null || left === '') throw fail(`${leftLabel} is required`);
  if (right == null || right === '') throw fail(`${rightLabel} is required`);
  if (String(left) === String(right)) throw fail(`${leftLabel} and ${rightLabel} must be different`);
}

// One debit line and one credit line for the same amount.
function pairLines({ debitAccount, creditAccount, amount, note = '' }) {
  const value = requireAmount(amount);
  requireAccounts(debitAccount, creditAccount, 'Debit account', 'Credit account');
  return [
    { account: debitAccount, debit: value, credit: 0, note },
    { account: creditAccount, debit: 0, credit: value, note },
  ];
}

function paymentLines({ paidFor, paidFrom, amount, note = '' }) {
  requireAccounts(paidFor, paidFrom, 'Paid For', 'Paid From');
  return pairLines({ debitAccount: paidFor, creditAccount: paidFrom, amount, note });
}

function receiptLines({ receivedFrom, receivedInto, amount, note = '' }) {
  requireAccounts(receivedFrom, receivedInto, 'Received From', 'Received Into');
  return pairLines({ debitAccount: receivedInto, creditAccount: receivedFrom, amount, note });
}

function transferLines({ from, to, amount, note = '' }) {
  requireAccounts(from, to, 'Transfer From', 'Transfer To');
  return pairLines({ debitAccount: to, creditAccount: from, amount, note });
}

function expenseLines({ spentOn, paidFrom, amount, note = '' }) {
  requireAccounts(spentOn, paidFrom, 'Spent On', 'Paid From');
  return pairLines({ debitAccount: spentOn, creditAccount: paidFrom, amount, note });
}

function depositLines({ ledgerAccount, counterAccount, amount, note = '' }) {
  requireAccounts(ledgerAccount, counterAccount, 'Cash / Bank', 'Received From');
  return pairLines({ debitAccount: ledgerAccount, creditAccount: counterAccount, amount, note });
}

function withdrawalLines({ ledgerAccount, counterAccount, amount, note = '' }) {
  requireAccounts(ledgerAccount, counterAccount, 'Cash / Bank', 'Paid To');
  return pairLines({ debitAccount: counterAccount, creditAccount: ledgerAccount, amount, note });
}

module.exports = {
  round2,
  totals,
  isBalanced,
  pairLines,
  paymentLines,
  receiptLines,
  transferLines,
  expenseLines,
  depositLines,
  withdrawalLines,
};
