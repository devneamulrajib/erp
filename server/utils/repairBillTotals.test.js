const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { isFullyPaidBill, moneyMismatch } = require('./billTotals');

describe('unpaid bill total repair guards', () => {
  it('treats unpaid and partial bills as repairable and fully paid bills as frozen', () => {
    assert.equal(isFullyPaidBill({ paid: 0, due: 14646200, grandTotal: 14646200 }), false);
    assert.equal(isFullyPaidBill({ paid: 1000, due: 14645150, grandTotal: 14646150 }), false);
    assert.equal(isFullyPaidBill({ paid: 14646150, due: 0, grandTotal: 14646150 }), true);
  });

  it('detects the Bill6750889 stored-header mismatch of 50 taka', () => {
    assert.equal(moneyMismatch(14646200, 14646150), true);
    assert.equal(moneyMismatch(14646150, 14646150), false);
    assert.equal(moneyMismatch('14646150.00', 14646150), false);
  });
});
