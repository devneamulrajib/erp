const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  remainingQty,
  validateReceiptLine,
  summarizePoReceipts,
  paymentCapMessage,
} = require('./grnMath');

describe('grnMath', () => {
  it('shows 1 short when 9 of 10 bags arrive', () => {
    const summary = summarizePoReceipts({
      items: [{ id: 1, itemName: 'Cement', purchaseQty: 10, rate: 500 }],
      receipts: [{
        status: 'Approved',
        items: [{ purchaseOrderItemId: 1, receivedQty: 9, acceptedQty: 9, rejectedQty: 0 }],
      }],
    });
    assert.equal(summary.receivedQty, 9);
    assert.equal(summary.shortQty, 1);
    assert.equal(summary.payableAmount, 4500);
    assert.equal(summary.receiveStatus, 'Short');
    assert.equal(summary.lines[0].remaining, 1);
  });

  it('blocks receiving more than remaining', () => {
    const err = validateReceiptLine({
      ordered: 10,
      previouslyReceived: 9,
      receivedQty: 2,
      acceptedQty: 2,
      rejectedQty: 0,
    });
    assert.match(err, /more than the remaining/);
    assert.equal(remainingQty(10, 9), 1);
  });

  it('requires a reason when goods are rejected', () => {
    const err = validateReceiptLine({
      ordered: 10,
      previouslyReceived: 0,
      receivedQty: 9,
      acceptedQty: 8,
      rejectedQty: 1,
      rejectReason: '',
    });
    assert.match(err, /reason/);
  });

  it('blocks paying more than received value unless admin overrides with a reason', () => {
    assert.equal(paymentCapMessage({ paid: 4500, payableAmount: 4500, orderedAmount: 5000 }), null);
    assert.match(
      paymentCapMessage({ paid: 5000, payableAmount: 4500, orderedAmount: 5000 }),
      /received payable/,
    );
    assert.match(
      paymentCapMessage({
        paid: 5000, payableAmount: 4500, orderedAmount: 5000, override: true, overrideReason: '',
      }),
      /reason/,
    );
    assert.equal(
      paymentCapMessage({
        paid: 5000, payableAmount: 4500, orderedAmount: 5000, override: true, overrideReason: 'Supplier credit later',
      }),
      null,
    );
  });
});
