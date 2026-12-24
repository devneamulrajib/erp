// Bill totals must equal the exact qty × rate sum. Pure tests: no MySQL.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeBillTotals,
  sumLineAmounts,
  paymentsExceedBillTotal,
  applyComputedTotals,
  round2,
} = require('./billTotals');

const BILL_6750889_ITEMS = [
  { itemName: 'Stone Chips', quantity: 5000, rate: 900, amount: 4500000 },
  { itemName: 'Sylhet Sand', quantity: 1000, rate: 800, amount: 800000 },
  { itemName: 'Cement', quantity: 750, rate: 600, amount: 450000 },
  { itemName: '10 mm dia rod', quantity: 9000, rate: 200, amount: 1800000 },
  { itemName: '12 mm dia rod', quantity: 5989, rate: 350, amount: 2096150 },
  { itemName: '16 mm dia rod', quantity: 10000, rate: 500, amount: 5000000 },
];

describe('Bill6750889 line total', () => {
  it('sums qty × rate to 14,646,150 rather than a nearest-100 header of 14,646,200', () => {
    assert.equal(sumLineAmounts(BILL_6750889_ITEMS), 14646150);
    assert.equal(Math.round(14646150 / 100) * 100, 14646200);

    const totals = computeBillTotals({ payments: [] }, BILL_6750889_ITEMS);
    assert.equal(totals.subtotal, 14646150);
    assert.equal(totals.grandTotal, 14646150);
    assert.equal(totals.due, 14646150);
    assert.equal(totals.paid, 0);
  });

  it('ignores a stale stored header total when line items are present', () => {
    const plain = applyComputedTotals({
      subtotal: 14646200,
      grandTotal: 14646200,
      paid: 0,
      due: 14646200,
      vatIncluded: false,
      BillLineItems: BILL_6750889_ITEMS,
      BillPayments: [],
    });
    assert.equal(plain.subtotal, 14646150);
    assert.equal(plain.grandTotal, 14646150);
    assert.equal(plain.due, 14646150);
  });

  it('allows a full payment of 14,646,150 and rejects the rounded 14,646,200', () => {
    const exact = computeBillTotals({
      payments: [{ amount: 14646150 }],
    }, BILL_6750889_ITEMS);
    assert.equal(exact.grandTotal, 14646150);
    assert.equal(paymentsExceedBillTotal(exact.paid, exact.grandTotal), false);

    const rounded = computeBillTotals({
      payments: [{ amount: 14646200 }],
    }, BILL_6750889_ITEMS);
    assert.equal(paymentsExceedBillTotal(rounded.paid, rounded.grandTotal), true);
  });

  it('recomputes line amounts from qty × rate even when stored amount was rounded', () => {
    const items = BILL_6750889_ITEMS.map((row) => (
      row.itemName === '12 mm dia rod' ? { ...row, amount: 2096200 } : row
    ));
    const totals = computeBillTotals({}, items);
    assert.equal(totals.items.find((row) => row.itemName === '12 mm dia rod').amount, 2096150);
    assert.equal(totals.grandTotal, 14646150);
  });

  it('keeps paisa precision instead of rounding to whole taka or hundreds', () => {
    const totals = computeBillTotals({}, [
      { quantity: 1.5, rate: 10.25 },
      { quantity: 2, rate: 3.333 },
    ]);
    assert.equal(totals.items[0].amount, 15.38);
    assert.equal(totals.items[1].amount, 6.67);
    assert.equal(totals.subtotal, 22.05);
    assert.equal(totals.grandTotal, 22.05);
  });
});
