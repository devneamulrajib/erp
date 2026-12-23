// Regression: PO / supplier bill payments must not write Chart of Account IDs
// onto vouchers.contactId (FK vouchers_ibfk_2 → parties.id).
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('voucher contactId FK-safe bill payments', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureBillPaymentAccountColumn } = require('./ensureBillPaymentAccount');
      await ensureBillPaymentAccountColumn();
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
      ready = true;
    } catch {
      ready = false;
    }
  });

  async function assertContactFkEnabled() {
    const sequelize = require('../config/db');
    const [rows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'vouchers'
        AND COLUMN_NAME = 'contactId'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    assert.ok(rows.length > 0, 'vouchers.contactId foreign key must be enabled');
    assert.equal(String(rows[0].REFERENCED_TABLE_NAME).toLowerCase(), 'parties');
    const [fk] = await sequelize.query('SELECT @@FOREIGN_KEY_CHECKS AS enabled');
    assert.equal(Number(fk[0].enabled), 1);
  }

  async function seedListedAccounts(stamp) {
    const { ChartOfGroup, ChartOfAccount, BankAccount, Party } = require('../models/associations');
    const group = await ChartOfGroup.create({
      code: `FG${stamp}`,
      name: `FK Assets ${stamp}`,
      section: 'Asset',
    });
    // Production PO bills store the supplier Chart of Account id on bill.customerId.
    // Keep creating until that id is not already a parties.id, without deleting
    // parties that other tests may still be using.
    let supplier = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = await ChartOfAccount.create({
        chartOfGroupId: group.id,
        code: `FSUP${stamp}${attempt}`,
        name: `FK Supplier ${stamp}`,
        contactType: 'Supplier',
      });
      if (!(await Party.findByPk(candidate.id))) {
        supplier = candidate;
        break;
      }
    }
    assert.ok(supplier, 'needed a supplier Chart of Account id that is not a parties.id');
    assert.equal(await Party.count({ where: { name: supplier.name } }), 0);

    const cash = await BankAccount.create({
      name: `FK Cash in Hand ${stamp}`,
      accountType: 'cash',
      balance: 900000,
      status: 'active',
    });
    const bank = await BankAccount.create({
      name: `FK City Bank ${stamp}`,
      accountType: 'bank',
      bankName: 'City Bank',
      accountNumber: '9988776655',
      balance: 900000,
      status: 'active',
    });
    return { supplier, cash, bank };
  }

  async function createProjectBill({ supplier, amount, stamp, projectId }) {
    const { Bill, BillLineItem } = require('../models/associations');
    const bill = await Bill.create({
      code: `BillFK${stamp}`,
      date: '2026-12-23',
      customerId: supplier.id,
      projectId,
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
    return Bill.findByPk(bill.id, { include: [{ model: BillPayment }] });
  }

  function accountBalance(snapshot, id) {
    const row = (snapshot.allAccounts || []).find((account) => Number(account.id) === Number(id));
    return Number(row?.currentBalance) || 0;
  }

  it('resolves only real parties and never writes a missing contactId', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();
    const { resolvePartyContactId, resolveVoucherContactId } = require('./voucherContact');
    const stamp = `R${Date.now().toString().slice(-8)}`;
    const { supplier } = await seedListedAccounts(stamp);
    assert.equal(await resolveVoucherContactId(supplier.id), null);

    const { Party } = require('../models/associations');
    const party = await Party.create({
      code: `FPTY${stamp}`,
      name: supplier.name,
      type: 'supplier',
    });
    assert.equal(await resolveVoucherContactId(supplier.id), party.id);
    assert.equal(await resolvePartyContactId(party.id), party.id);
    assert.equal(await resolveVoucherContactId(99999991), null);
    if (Number(party.id) !== Number(supplier.id)) {
      assert.equal(await resolvePartyContactId(supplier.id), null);
    }
  });

  it('records Cash, Bank and Cheque payments when the supplier id is not a party', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();

    const { Project, BillPayment, Voucher, Party } = require('../models/associations');
    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const { projectFinancials } = require('./projectFinancials');
    const stamp = `P${Date.now().toString().slice(-8)}`;
    const { supplier, cash, bank } = await seedListedAccounts(stamp);
    assert.equal(await Party.count({ where: { name: supplier.name } }), 0);

    const project = await Project.create({
      code: `PFK${stamp}`.slice(0, 16),
      name: `FK Project ${stamp}`,
      category: 'Building',
      status: 'Active',
    });
    const bill = await createProjectBill({
      supplier,
      amount: 325000,
      stamp,
      projectId: project.id,
    });

    const afterCash = await recordPayment(bill, {
      transactionId: `TXN${stamp}C`,
      paymentMethod: 'Cash',
      amount: 125000,
      date: '2026-12-23',
      bankAccountId: cash.id,
    });
    assert.equal(Number(afterCash.paid), 125000);
    assert.equal(Number(afterCash.due), 200000);
    assert.equal(afterCash.status, 'Partially Paid');

    const afterBank = await recordPayment(afterCash, {
      transactionId: `TXN${stamp}B`,
      paymentMethod: 'Bank',
      amount: 100000,
      date: '2026-12-23',
      bankAccountId: bank.id,
    });
    const afterCheque = await recordPayment(afterBank, {
      transactionId: `TXN${stamp}Q`,
      paymentMethod: 'Cheque',
      isCheque: true,
      chequeReceiptNo: 'CHQ-FK-1001',
      amount: 100000,
      date: '2026-12-23',
      bankAccountId: bank.id,
    });

    assert.equal(Number(afterCheque.paid), 325000);
    assert.equal(Number(afterCheque.due), 0);
    assert.equal(afterCheque.status, 'Paid');

    const history = await BillPayment.findAll({
      where: { billId: bill.id },
      order: [['id', 'ASC']],
    });
    assert.equal(history.length, 3);
    assert.deepEqual(history.map((row) => row.paymentMethod), ['Cash', 'Bank', 'Cheque']);
    assert.equal(Number(history[0].bankAccountId), cash.id);
    assert.equal(Number(history[1].bankAccountId), bank.id);
    assert.equal(Number(history[2].bankAccountId), bank.id);
    assert.equal(history[2].chequeReceiptNo, 'CHQ-FK-1001');

    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, cash.id), 775000);
    assert.equal(accountBalance(snapshot, bank.id), 700000);
    const cashOut = (snapshot.transactions || []).filter(
      (row) => Number(row.accountId) === Number(cash.id) && Number(row.outflow) === 125000
    );
    const bankOut = (snapshot.transactions || []).filter(
      (row) => Number(row.accountId) === Number(bank.id) && (Number(row.outflow) === 100000)
    );
    assert.ok(cashOut.length >= 1, 'Cash in Hand should record the outgoing payment');
    assert.equal(bankOut.length, 2, 'City Bank should record Bank and Cheque outflows');

    const vouchers = await Voucher.findAll({ where: { sourceType: 'bill', sourceId: bill.id } });
    assert.ok(vouchers.length >= 4, 'accrual plus three payment vouchers should post');
    for (const voucher of vouchers) {
      if (voucher.contactId) {
        const party = await Party.findByPk(voucher.contactId);
        assert.ok(party, `voucher ${voucher.id} contactId must exist in parties`);
      } else {
        assert.equal(voucher.contactId, null);
      }
    }
    const paymentVouchers = vouchers.filter((row) => row.type === 'Payment');
    assert.equal(paymentVouchers.length, 3);
    assert.ok(paymentVouchers.some((row) => Number(row.bankId) === Number(cash.id)));
    assert.equal(paymentVouchers.filter((row) => Number(row.bankId) === Number(bank.id)).length, 2);

    const pnl = await projectFinancials(project.id);
    assert.equal(Number(pnl.cost.total), 325000);
    assert.equal(Number(pnl.cost.paid), 325000);
    assert.equal(Number(pnl.cost.payable), 0);
  });
});
