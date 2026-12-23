const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('PO invoice payments against listed Bank and Cash accounts', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureBillPaymentAccountColumn } = require('./ensureBillPaymentAccount');
      await ensureBillPaymentAccountColumn();
      ready = true;
    } catch {
      ready = false;
    }
  });

  async function seedAccounts() {
    const { ChartOfGroup, ChartOfAccount, BankAccount, Party } = require('../models/associations');
    const stamp = Date.now().toString().slice(-8);
    const group = await ChartOfGroup.create({
      code: `TG${stamp}`,
      name: `Assets ${stamp}`,
      section: 'Asset',
    });
    const supplier = await ChartOfAccount.create({
      chartOfGroupId: group.id,
      code: `SUP${stamp}`,
      name: `Supplier ${stamp}`,
      contactType: 'Supplier',
    });
    // Fresh sequelize.sync() databases keep vouchers.contactId pointing at parties.
    await Party.findOrCreate({
      where: { id: supplier.id },
      defaults: {
        id: supplier.id,
        code: `PTY${stamp}`,
        name: supplier.name,
        type: 'supplier',
      },
    });
    const cash = await BankAccount.create({
      name: `Main Cash in Hand ${stamp}`,
      accountType: 'cash',
      balance: 500000,
      status: 'active',
    });
    const bank = await BankAccount.create({
      name: `City Bank ${stamp}`,
      accountType: 'bank',
      bankName: 'City Bank',
      accountNumber: '1234567890',
      balance: 800000,
      status: 'active',
    });
    return { supplier, cash, bank, stamp };
  }

  async function createSupplierBill(supplier, amount, stamp) {
    const { Bill, BillLineItem } = require('../models/associations');
    const bill = await Bill.create({
      code: `Bill${stamp}${Math.floor(Math.random() * 90 + 10)}`,
      date: '2026-12-23',
      customerId: supplier.id,
      status: 'Unpaid',
      subtotal: amount,
      grandTotal: amount,
      paid: 0,
      due: amount,
    });
    await BillLineItem.create({
      billId: bill.id,
      itemName: 'Stone Chips',
      quantity: 1,
      rate: amount,
      amount,
    });
    return bill;
  }

  async function recordPayment(bill, payment) {
    const { Bill, BillPayment } = require('../models/associations');
    const { prepareBillPayments } = require('./billPaymentAccounts');
    const { syncBill } = require('./operationalPosting');
    const existing = await BillPayment.findAll({ where: { billId: bill.id } });
    const incoming = [
      ...existing.map((row) => row.get({ plain: true })),
      payment,
    ];
    const prepared = await prepareBillPayments({
      incoming,
      existing,
      requireCompanyAccount: true,
    });
    await BillPayment.destroy({ where: { billId: bill.id } });
    for (const row of prepared) {
      await BillPayment.create({ ...row, billId: bill.id });
    }
    const paid = prepared.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    bill.paid = paid;
    bill.due = Number(bill.grandTotal) - paid;
    bill.status = bill.due <= 0 ? 'Paid' : 'Partially Paid';
    await bill.save();
    await syncBill(bill, { addedBy: 'Test Admin' });
    return Bill.findByPk(bill.id);
  }

  function accountBalance(snapshot, id) {
    const row = (snapshot.allAccounts || []).find((account) => Number(account.id) === Number(id));
    return Number(row?.currentBalance) || 0;
  }

  function outgoingFor(snapshot, id) {
    return (snapshot.transactions || []).filter(
      (row) => Number(row.accountId) === Number(id) && Number(row.outflow) > 0
    );
  }

  it('pays a PO invoice from Cash in Hand and deducts Bank & Cash', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { cash, supplier, stamp } = await seedAccounts();
    const bill = await createSupplierBill(supplier, 325000, stamp);
    await recordPayment(bill, {
      transactionId: `TXN${stamp}C`,
      paymentMethod: 'Cash',
      isCheque: false,
      chequeReceiptNo: '',
      amount: 125000,
      date: '2026-12-23',
      bankAccountId: cash.id,
    });

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, cash.id), 375000);
    const outs = outgoingFor(snapshot, cash.id);
    assert.ok(outs.some((row) => Number(row.outflow) === 125000));
    const { BillPayment, Voucher } = require('../models/associations');
    const saved = await BillPayment.findOne({ where: { billId: bill.id } });
    assert.equal(Number(saved.bankAccountId), cash.id);
    const voucher = await Voucher.findOne({ where: { sourceType: 'bill', sourceId: bill.id, type: 'Payment' } });
    assert.equal(Number(voucher.bankId), cash.id);
  });

  it('pays via Bank and Cheque from the selected bank account', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { bank, supplier, stamp } = await seedAccounts();
    const bill = await createSupplierBill(supplier, 200000, `${stamp}B`);
    await recordPayment(bill, {
      transactionId: `TXN${stamp}B`,
      paymentMethod: 'Bank',
      amount: 50000,
      date: '2026-12-23',
      bankAccountId: bank.id,
    });
    await recordPayment(bill, {
      transactionId: `TXN${stamp}Q`,
      paymentMethod: 'Cheque',
      isCheque: true,
      chequeReceiptNo: 'CHQ-1001',
      amount: 25000,
      date: '2026-12-23',
      bankAccountId: bank.id,
    });

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, bank.id), 725000);
    const outs = outgoingFor(snapshot, bank.id);
    assert.equal(outs.filter((row) => Number(row.outflow) === 50000 || Number(row.outflow) === 25000).length, 2);
  });

  it('rejects a payment larger than the selected account balance', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { cash, supplier, stamp } = await seedAccounts();
    cash.balance = 1000;
    await cash.save();
    const bill = await createSupplierBill(supplier, 5000, `${stamp}O`);
    const { prepareBillPayments } = require('./billPaymentAccounts');
    await assert.rejects(
      () => prepareBillPayments({
        incoming: [{
          transactionId: `TXN${stamp}O`,
          paymentMethod: 'Cash',
          amount: 1500,
          date: '2026-12-23',
          bankAccountId: cash.id,
        }],
        existing: [],
        requireCompanyAccount: true,
      }),
      (err) => {
        assert.equal(err.status, 400);
        assert.match(err.message, /only has/);
        assert.match(err.message, /available/);
        return true;
      }
    );
    const { BillPayment } = require('../models/associations');
    assert.equal(await BillPayment.count({ where: { billId: bill.id } }), 0);
  });
});
