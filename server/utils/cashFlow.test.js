// Cash-flow aggregation for Bank & Cash Accounts. Pure tests: no MySQL.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  inferAccountType,
  voucherMovements,
  categoryOf,
  buildCashFlow,
} = require('./cashFlow');

describe('account type classification', () => {
  it('uses the stored accountType when present', () => {
    assert.equal(inferAccountType({ name: 'City Bank', accountType: 'cash' }), 'cash');
    assert.equal(inferAccountType({ name: 'Main Cash', accountType: 'bank' }), 'bank');
  });

  it('classifies legacy cash names when accountType is empty', () => {
    assert.equal(inferAccountType({ name: 'Cash in Hand' }), 'cash');
    assert.equal(inferAccountType({ name: 'Petty Cash' }), 'cash');
    assert.equal(inferAccountType({ name: 'Dutch Bangla Bank' }), 'bank');
    assert.equal(inferAccountType({ name: 'bKash Merchant' }), 'mfs');
  });
});

describe('voucher movements', () => {
  it('treats receipts as inflows and payments as outflows', () => {
    assert.deepEqual(voucherMovements({ type: 'Receipt', amount: 1500 }), [{ inflow: 1500, outflow: 0 }]);
    assert.deepEqual(voucherMovements({ type: 'Payment', amount: 400 }), [{ inflow: 0, outflow: 400 }]);
  });

  it('uses ledger lines for other voucher types', () => {
    const moves = voucherMovements(
      { type: 'Office Expense', amount: 200 },
      [{ debit: 0, credit: 200 }],
    );
    assert.deepEqual(moves, [{ inflow: 0, outflow: 200 }]);
  });
});

describe('cash flow categories', () => {
  it('maps operational source types to readable categories', () => {
    assert.equal(categoryOf({ sourceType: 'sale', type: 'Receipt' }), 'Sales collection');
    assert.equal(categoryOf({ sourceType: 'office-expense', type: 'Office Expense' }), 'Office expense');
    assert.equal(categoryOf({ type: 'Contra' }), 'Transfer');
  });
});

describe('buildCashFlow', () => {
  const accounts = [
    { id: 1, name: 'City Bank', accountType: 'bank', balance: 1000, status: 'active' },
    { id: 2, name: 'Main Cash', accountType: 'cash', balance: 200, status: 'active' },
  ];

  const vouchers = [
    { id: 11, bankId: 1, type: 'Receipt', amount: 500, date: '2026-12-05', status: 'approved', voucherNo: 'RV-1', narration: 'Installment', sourceType: 'installment' },
    { id: 12, bankId: 1, type: 'Payment', amount: 150, date: '2026-12-08', status: 'approved', voucherNo: 'PV-1', narration: 'Supplier', sourceType: 'purchase' },
    { id: 13, bankId: 2, type: 'Receipt', amount: 80, date: '2026-12-10', status: 'approved', voucherNo: 'RV-2', narration: 'Cash sale', sourceType: 'sale' },
    { id: 14, bankId: 2, type: 'Payment', amount: 30, date: '2026-11-20', status: 'approved', voucherNo: 'PV-OLD', narration: 'Prior month' },
    { id: 15, bankId: 1, type: 'Receipt', amount: 999, date: '2026-12-12', status: 'pending', voucherNo: 'RV-PEND' },
    { id: 16, bankId: 1, type: 'Payment', amount: 50, date: '2026-12-12', status: 'approved', reconciliationStatus: 'DisHonour', voucherNo: 'PV-DH' },
  ];

  it('computes current balances from opening plus all posted movements', () => {
    const result = buildCashFlow({ accounts, vouchers, from: '2026-12-01', to: '2026-12-31' });
    const bank = result.allAccounts.find((a) => a.id === 1);
    const cash = result.allAccounts.find((a) => a.id === 2);
    assert.equal(bank.currentBalance, 1350);
    assert.equal(cash.currentBalance, 250);
    assert.equal(result.kpis.totalBankBalance, 1350);
    assert.equal(result.kpis.totalCashBalance, 250);
    assert.equal(result.kpis.combinedBalance, 1600);
  });

  it('limits incoming and outgoing to the selected period', () => {
    const result = buildCashFlow({ accounts, vouchers, from: '2026-12-01', to: '2026-12-31' });
    assert.equal(result.kpis.totalIncoming, 580);
    assert.equal(result.kpis.totalOutgoing, 150);
    assert.equal(result.kpis.netCashFlow, 430);
    const cash = result.accounts.find((a) => a.id === 2);
    assert.equal(cash.openingBalance, 170);
    assert.equal(cash.totalIncoming, 80);
    assert.equal(cash.totalOutgoing, 0);
  });

  it('filters the ledger by account, direction and search', () => {
    const incoming = buildCashFlow({
      accounts, vouchers, from: '2026-12-01', to: '2026-12-31', direction: 'incoming',
    });
    assert.equal(incoming.transactions.length, 2);
    assert.ok(incoming.transactions.every((r) => r.direction === 'in'));

    const one = buildCashFlow({
      accounts, vouchers, from: '2026-12-01', to: '2026-12-31', accountId: 2,
    });
    assert.equal(one.accounts.length, 1);
    assert.equal(one.transactions.length, 1);
    assert.equal(one.kpis.totalCashBalance, 250);
    assert.equal(one.kpis.totalBankBalance, 0);

    const search = buildCashFlow({
      accounts, vouchers, from: '2026-12-01', to: '2026-12-31', search: 'supplier',
    });
    assert.equal(search.transactions.length, 1);
    assert.equal(search.transactions[0].category, 'Supplier payment');
  });

  it('adds contra transfers onto matching cash and bank accounts', () => {
    const result = buildCashFlow({
      accounts,
      vouchers: [],
      contraVouchers: [{
        id: 90,
        voucherNo: 'CV-1',
        date: '2026-12-15',
        status: 'approved',
        comment: 'Cash deposit to bank',
        lines: [
          { account: 'City Bank', debit: 100, credit: 0 },
          { account: 'Main Cash', debit: 0, credit: 100 },
        ],
      }],
      from: '2026-12-01',
      to: '2026-12-31',
    });
    const bank = result.accounts.find((a) => a.id === 1);
    const cash = result.accounts.find((a) => a.id === 2);
    assert.equal(bank.totalIncoming, 100);
    assert.equal(cash.totalOutgoing, 100);
    assert.equal(result.kpis.netCashFlow, 0);
    assert.equal(result.transactions.length, 2);
  });

  it('builds a running balance across the filtered ledger', () => {
    const result = buildCashFlow({
      accounts, vouchers, from: '2026-12-01', to: '2026-12-31', accountId: 1,
    });
    assert.equal(result.opening, 1000);
    assert.equal(result.transactions[0].runningBalance, 1500);
    assert.equal(result.transactions[1].runningBalance, 1350);
    assert.equal(result.closing, 1350);
  });
});
