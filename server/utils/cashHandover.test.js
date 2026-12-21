const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  canRecordCashReceived,
  canConfirmHandover,
  nextCustodyAfterReceipt,
  nextCustodyAfterHandover,
  receiptPostingSpec,
  handoverPostingSpec,
  isHardCashMode,
  normalizePaymentMode,
  CUSTODY_PENDING,
  CUSTODY_HANDED,
} = require('./cashHandover');
const { isBalanced } = require('./doubleEntry');

describe('hard cash advance / loan custody flow', () => {
  it('accepts Hard Cash and Cash as custody modes', () => {
    assert.equal(isHardCashMode('Hard Cash'), true);
    assert.equal(isHardCashMode('Cash'), true);
    assert.equal(isHardCashMode('Bank'), false);
    assert.equal(normalizePaymentMode('hard cash'), 'Hard Cash');
  });

  it('records cash received and moves the request to pending handover', () => {
    const pending = { status: 'Pending', amount: 5000 };
    assert.equal(canRecordCashReceived(pending).ok, true);
    assert.equal(nextCustodyAfterReceipt(), CUSTODY_PENDING);
    assert.equal(canConfirmHandover({ ...pending, cashCustodyStatus: CUSTODY_PENDING }).ok, true);
  });

  it('blocks a second cash receipt and handover before cash is recorded', () => {
    assert.equal(canRecordCashReceived({ status: 'Approved', cashCustodyStatus: CUSTODY_PENDING }).ok, false);
    assert.equal(canConfirmHandover({ status: 'Approved' }).ok, false);
    assert.equal(nextCustodyAfterHandover(), CUSTODY_HANDED);
  });

  it('posts a balanced cash-receipt journal without exposing debit/credit pickers', () => {
    const spec = receiptPostingSpec({
      amount: 8000,
      cashCustodyAccountId: 11,
      sourceAccountId: 22,
      note: 'Cash received',
    });
    assert.equal(spec.balanced, true);
    assert.equal(isBalanced(spec.lines.map((l) => ({ ...l, account: l.accountId }))), true);
    assert.equal(spec.lines[0].accountId, 11);
    assert.equal(spec.lines[0].debit, 8000);
    assert.equal(spec.lines[1].accountId, 22);
    assert.equal(spec.lines[1].credit, 8000);
  });

  it('posts a balanced handover journal from custody to staff advance', () => {
    const spec = handoverPostingSpec({
      amount: 8000,
      staffAdvanceAccountId: 33,
      cashCustodyAccountId: 11,
      note: 'Handed over',
    });
    assert.equal(spec.balanced, true);
    assert.equal(spec.lines[0].accountId, 33);
    assert.equal(spec.lines[0].debit, 8000);
    assert.equal(spec.lines[1].accountId, 11);
    assert.equal(spec.lines[1].credit, 8000);
  });
});
