// Sales, inventory, supplier-portal, and requisition conversion guards.
// Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isFlatAvailable,
  recomputeFlatSalePaid,
  shouldMarkSold,
  landSaleBlockReason,
  poReceived,
  deliveryStatusBlockReason,
  acknowledgeBlockReason,
  convertServiceRequisitionBlockReason,
  mapRequisitionItemsToWork,
} = require('./saleSafety');

describe('flat double-sell block', () => {
  it('allows a sale only when the unit is Available', () => {
    assert.equal(isFlatAvailable({ status: 'Available' }), true);
    assert.equal(isFlatAvailable({ status: 'Booked' }), false);
    assert.equal(isFlatAvailable({ status: 'Sold' }), false);
    assert.equal(isFlatAvailable({ status: 'Hold' }), false);
    assert.equal(isFlatAvailable(null), false);
  });
});

describe('flat-sale edit preserving paid installments', () => {
  it('keeps installment collections when booking money is edited', () => {
    const result = recomputeFlatSalePaid({
      bookingMoney: 50000,
      grandTotal: 200000,
      installments: [
        { recovered: 25000 },
        { recovered: 10000 },
      ],
    });
    assert.equal(result.paid, 85000);
    assert.equal(result.due, 115000);
  });

  it('does not reset paid to booking money alone', () => {
    const wiped = 50000;
    const result = recomputeFlatSalePaid({
      bookingMoney: wiped,
      grandTotal: 200000,
      installments: [{ recovered: 40000 }],
    });
    assert.notEqual(result.paid, wiped);
    assert.equal(result.paid, 90000);
  });
});

describe('auto-transition to Sold when due reaches 0', () => {
  it('marks the sale sold once nothing remains due', () => {
    const afterPay = recomputeFlatSalePaid({
      bookingMoney: 50000,
      grandTotal: 100000,
      installments: [{ recovered: 50000 }],
    });
    assert.equal(afterPay.due, 0);
    assert.equal(shouldMarkSold(afterPay.due), true);
  });

  it('leaves a booked sale open while money is still due', () => {
    assert.equal(shouldMarkSold(1), false);
    assert.equal(shouldMarkSold(0), true);
  });
});

describe('land oversell block', () => {
  it('rejects a second whole-land sale', () => {
    const reason = landSaleBlockReason({
      existingSales: [{ whole: true, saleArea: 10 }],
      whole: true,
      projectArea: 10,
    });
    assert.match(reason, /already been sold as a whole/);
  });

  it('rejects a partial sale that exceeds remaining area', () => {
    const reason = landSaleBlockReason({
      existingSales: [{ whole: false, saleArea: 6 }],
      whole: false,
      saleArea: 5,
      projectArea: 10,
    });
    assert.match(reason, /oversell/);
  });

  it('allows a partial sale that fits in the remaining area', () => {
    const reason = landSaleBlockReason({
      existingSales: [{ whole: false, saleArea: 6 }],
      whole: false,
      saleArea: 4,
      projectArea: 10,
    });
    assert.equal(reason, null);
  });
});

describe('PO stock requiring deliveryConfirmedAt', () => {
  it('does not count a supplier-marked Delivered order as received stock', () => {
    assert.equal(poReceived({ deliveryStatus: 'Delivered', status: 'Acknowledged' }), false);
    assert.equal(poReceived({ deliveryStatus: 'Delivered', convertedToBillId: 9 }), false);
    assert.equal(poReceived({ status: 'Fulfilled' }), false);
  });

  it('counts stock only after the office sets deliveryConfirmedAt', () => {
    assert.equal(poReceived({ deliveryConfirmedAt: '2026-12-01T00:00:00.000Z', deliveryStatus: 'Delivered' }), true);
  });
});

describe('supplier status guard', () => {
  it('blocks moving delivery status backward', () => {
    const reason = deliveryStatusBlockReason(
      { status: 'Acknowledged', deliveryStatus: 'Delivered' },
      'Shipped',
    );
    assert.match(reason, /backward/);
  });

  it('rejects delivery updates on Cancelled, Fulfilled, or Confirmed orders', () => {
    assert.match(deliveryStatusBlockReason({ status: 'Cancelled', deliveryStatus: 'Pending' }, 'Shipped'), /cancelled/i);
    assert.match(deliveryStatusBlockReason({ status: 'Fulfilled', deliveryStatus: 'Delivered' }, 'Delivered'), /fulfilled/i);
    assert.match(deliveryStatusBlockReason({ status: 'Confirmed', deliveryStatus: 'Shipped' }, 'Delivered'), /confirmed/i);
    assert.match(
      deliveryStatusBlockReason({ status: 'Acknowledged', deliveryStatus: 'Delivered', deliveryConfirmedAt: new Date() }, 'Delivered'),
      /confirmed/i,
    );
  });

  it('allows a supplier to acknowledge only while the order is waiting', () => {
    assert.equal(acknowledgeBlockReason({ status: 'Submitted', deliveryStatus: 'Pending' }), null);
    assert.match(acknowledgeBlockReason({ status: 'Fulfilled', deliveryStatus: 'Pending' }), /fulfilled/i);
    assert.match(acknowledgeBlockReason({ status: 'Cancelled', deliveryStatus: 'Pending' }), /cancelled/i);
    assert.match(acknowledgeBlockReason({ status: 'Acknowledged', deliveryStatus: 'Delivered' }), /delivered/i);
  });
});

describe('Service Requisition conversion', () => {
  const approved = {
    status: 'submitted',
    approvals: [{ name: 'Admin', approved: true }],
  };

  it('allows conversion only after every approval layer is done', () => {
    assert.equal(convertServiceRequisitionBlockReason(approved, 'workorder'), null);
    assert.match(
      convertServiceRequisitionBlockReason({ status: 'submitted', approvals: [{ approved: false }] }, 'workorder'),
      /approved/,
    );
    assert.match(
      convertServiceRequisitionBlockReason({ status: 'draft', approvals: [{ approved: true }] }, 'workorder'),
      /approved/,
    );
  });

  it('blocks converting the same requisition twice', () => {
    assert.match(
      convertServiceRequisitionBlockReason({ ...approved, convertedToWorkorderId: 12 }, 'workorder'),
      /already been converted/,
    );
  });

  it('prefills work-order items from requisition quantities and rates', () => {
    const items = mapRequisitionItemsToWork([
      { name: 'Brick work', qtyDays: 10, rate: 250, details: 'Ground floor', unit: 'sft' },
    ]);
    assert.equal(items[0].itemName, 'Brick work');
    assert.equal(items[0].quantity, 10);
    assert.equal(items[0].amount, 2500);
  });
});
