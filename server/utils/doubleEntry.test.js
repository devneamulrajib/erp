// Automatic double-entry posting from plain-language money movements.
// Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  totals,
  isBalanced,
  paymentLines,
  receiptLines,
  transferLines,
  expenseLines,
  depositLines,
  withdrawalLines,
} = require('./doubleEntry');

function assertBalancedPair(lines, debitAccount, creditAccount, amount) {
  assert.equal(lines.length, 2);
  assert.equal(lines[0].account, debitAccount);
  assert.equal(lines[0].debit, amount);
  assert.equal(lines[0].credit, 0);
  assert.equal(lines[1].account, creditAccount);
  assert.equal(lines[1].debit, 0);
  assert.equal(lines[1].credit, amount);
  assert.equal(isBalanced(lines), true);
  assert.deepEqual(totals(lines), { debit: amount, credit: amount });
}

describe('automatic double-entry posting', () => {
  it('posts a payment as Paid For debit and Paid From credit', () => {
    const lines = paymentLines({ paidFor: 'Site Fuel', paidFrom: 'Cash in Hand', amount: 1500 });
    assertBalancedPair(lines, 'Site Fuel', 'Cash in Hand', 1500);
  });

  it('posts a receipt as Received Into debit and Received From credit', () => {
    const lines = receiptLines({ receivedFrom: 'Customer A', receivedInto: 'City Bank', amount: 2500.5 });
    assertBalancedPair(lines, 'City Bank', 'Customer A', 2500.5);
  });

  it('posts a transfer as Transfer To debit and Transfer From credit', () => {
    const lines = transferLines({ from: 'Cash in Hand', to: 'City Bank', amount: 800 });
    assertBalancedPair(lines, 'City Bank', 'Cash in Hand', 800);
  });

  it('posts an expense as Spent On debit and Paid From credit', () => {
    const lines = expenseLines({ spentOn: 'Office Rent', paidFrom: 'bKash', amount: 12000 });
    assertBalancedPair(lines, 'Office Rent', 'bKash', 12000);
  });

  it('posts a deposit as cash/bank debit and counter-account credit', () => {
    const lines = depositLines({ ledgerAccount: 'City Bank', counterAccount: 'Owner Capital', amount: 5000 });
    assertBalancedPair(lines, 'City Bank', 'Owner Capital', 5000);
  });

  it('posts a withdrawal as counter-account debit and cash/bank credit', () => {
    const lines = withdrawalLines({ ledgerAccount: 'Cash in Hand', counterAccount: 'Office Supplies', amount: 350 });
    assertBalancedPair(lines, 'Office Supplies', 'Cash in Hand', 350);
  });

  it('rejects a zero amount, missing accounts, and the same account on both sides', () => {
    assert.throws(() => paymentLines({ paidFor: 'Fuel', paidFrom: 'Cash', amount: 0 }), /Amount must be greater than 0/);
    assert.throws(() => receiptLines({ receivedFrom: '', receivedInto: 'Cash', amount: 10 }), /Received From is required/);
    assert.throws(() => transferLines({ from: 'Cash', to: 'Cash', amount: 10 }), /must be different/);
  });

  it('treats unbalanced manual lines as not balanced', () => {
    assert.equal(isBalanced([
      { account: 'Cash', debit: 100, credit: 0 },
      { account: 'Sales', debit: 0, credit: 90 },
    ]), false);
  });
});
