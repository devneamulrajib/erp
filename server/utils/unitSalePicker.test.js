// Unit picker status: Available / On installment / Sold, with due from receipts.
// Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  wantsIncludeSold,
  installmentCollected,
  saleMoneyFromReceipts,
  classifyUnitSale,
  attachPickerSaleStatus,
  sortPickerUnits,
} = require('./unitSalePicker');

describe('includeSold query flag', () => {
  it('turns on only for explicit truthy values', () => {
    assert.equal(wantsIncludeSold({}), false);
    assert.equal(wantsIncludeSold({ includeSold: '0' }), false);
    assert.equal(wantsIncludeSold({ includeSold: '1' }), true);
    assert.equal(wantsIncludeSold({ includeSold: 'true' }), true);
    assert.equal(wantsIncludeSold({ includeSold: true }), true);
  });
});

describe('paid and due from installment receipts', () => {
  it('adds booking money to receipt totals', () => {
    const money = saleMoneyFromReceipts({
      bookingMoney: 100000,
      grandTotal: 500000,
      FlatSaleInstallments: [
        { recovered: 0, FlatSaleInstallmentPayments: [{ amount: 50000 }, { amount: 25000 }] },
        { recovered: 0, FlatSaleInstallmentPayments: [{ amount: 25000 }] },
      ],
    });
    assert.equal(money.paid, 200000);
    assert.equal(money.due, 300000);
  });

  it('uses recovered when receipt rows are not loaded', () => {
    assert.equal(installmentCollected({ recovered: 40000 }), 40000);
    const money = saleMoneyFromReceipts({
      bookingMoney: 50000,
      grandTotal: 200000,
      installments: [{ recovered: 25000 }, { recovered: 10000 }],
    });
    assert.equal(money.paid, 85000);
    assert.equal(money.due, 115000);
  });

  it('prefers receipt amounts over a stale recovered value', () => {
    assert.equal(
      installmentCollected({
        recovered: 999,
        FlatSaleInstallmentPayments: [{ amount: 20000 }, { amount: 5000 }],
      }),
      25000,
    );
  });

  it('never reports a negative due', () => {
    const money = saleMoneyFromReceipts({
      bookingMoney: 80000,
      grandTotal: 80000,
      FlatSaleInstallments: [{ recovered: 0, FlatSaleInstallmentPayments: [] }],
    });
    assert.equal(money.paid, 80000);
    assert.equal(money.due, 0);
  });
});

describe('picker status classification', () => {
  it('marks a unit with no sale as Available', () => {
    const row = classifyUnitSale({
      status: 'Available',
      grandTotal: 9100000,
      FlatSales: [],
    });
    assert.equal(row.pickerStatus, 'Available');
    assert.equal(row.selectable, true);
    assert.equal(row.saleId, null);
    assert.equal(row.dueAmount, 0);
  });

  it('marks an active sale with remaining due as On installment', () => {
    const row = classifyUnitSale({
      status: 'Booked',
      grandTotal: 9100000,
      FlatSales: [{
        id: 44,
        bookingMoney: 1000000,
        grandTotal: 9100000,
        paid: 1,
        due: 1,
        customerName: 'Karim Ahmed',
        FlatSaleInstallments: [
          { recovered: 500000, FlatSaleInstallmentPayments: [{ amount: 500000 }] },
        ],
      }],
    });
    assert.equal(row.pickerStatus, 'On installment');
    assert.equal(row.selectable, false);
    assert.equal(row.saleId, 44);
    assert.equal(row.buyerName, 'Karim Ahmed');
    assert.equal(row.totalPrice, 9100000);
    assert.equal(row.totalPaid, 1500000);
    assert.equal(row.dueAmount, 7600000);
  });

  it('marks a fully paid sale as Sold even if stored due is stale', () => {
    const row = classifyUnitSale({
      status: 'Booked',
      FlatSales: [{
        id: 9,
        bookingMoney: 200000,
        grandTotal: 500000,
        paid: 200000,
        due: 300000,
        ChartOfAccount: { name: 'Nila Rahman' },
        FlatSaleInstallments: [
          { recovered: 0, FlatSaleInstallmentPayments: [{ amount: 300000 }] },
        ],
      }],
    });
    assert.equal(row.pickerStatus, 'Sold');
    assert.equal(row.selectable, false);
    assert.equal(row.buyerName, 'Nila Rahman');
    assert.equal(row.totalPaid, 500000);
    assert.equal(row.dueAmount, 0);
  });

  it('uses the latest sale when a unit has more than one', () => {
    const row = classifyUnitSale({
      status: 'Sold',
      FlatSales: [
        { id: 2, bookingMoney: 100, grandTotal: 100, FlatSaleInstallments: [] },
        {
          id: 8,
          bookingMoney: 50,
          grandTotal: 200,
          customerName: 'Latest Buyer',
          FlatSaleInstallments: [],
        },
      ],
    });
    assert.equal(row.saleId, 8);
    assert.equal(row.pickerStatus, 'On installment');
    assert.equal(row.dueAmount, 150);
    assert.equal(row.buyerName, 'Latest Buyer');
  });

  it('keeps Hold units off the Available list', () => {
    const row = classifyUnitSale({ status: 'Hold', grandTotal: 1000, FlatSales: [] });
    assert.equal(row.pickerStatus, 'Hold');
    assert.equal(row.selectable, false);
  });
});

describe('picker payload and sort', () => {
  it('writes recomputed paid and due onto the serialized unit', () => {
    const attached = attachPickerSaleStatus({
      id: 1,
      status: 'Booked',
      grandTotal: 300000,
      sale: { id: 3, paid: 0, due: 0, grandTotal: 300000 },
      FlatSales: [{
        id: 3,
        bookingMoney: 50000,
        grandTotal: 300000,
        customerName: 'Buyer',
        FlatSaleInstallments: [{ recovered: 50000 }],
      }],
    });
    assert.equal(attached.pickerStatus, 'On installment');
    assert.equal(attached.dueAmount, 200000);
    assert.equal(attached.sale.due, 200000);
    assert.equal(attached.sale.paid, 100000);
  });

  it('sorts Available, then On installment, then Sold', () => {
    const sorted = sortPickerUnits([
      { flatLandNo: 'A-301', pickerStatus: 'Sold' },
      { flatLandNo: 'A-201', pickerStatus: 'Available' },
      { flatLandNo: 'A-102', pickerStatus: 'On installment' },
      { flatLandNo: 'A-101', pickerStatus: 'Available' },
    ]);
    assert.deepEqual(sorted.map((row) => row.flatLandNo), ['A-101', 'A-201', 'A-102', 'A-301']);
  });
});
