const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Flat and Land sale receipts against listed Bank and Cash accounts', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureSalePaymentAccountColumns } = require('./ensureSalePaymentAccount');
      await ensureSalePaymentAccountColumns();
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
      ready = true;
    } catch {
      ready = false;
    }
  });

  async function assertContactFkEnabled() {
    const sequelize = require('../config/db');
    const [rows] = await sequelize.query(`
      SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'vouchers'
        AND COLUMN_NAME = 'contactId'
        AND REFERENCED_TABLE_NAME IS NOT NULL
    `);
    assert.ok(rows.length > 0, 'vouchers.contactId foreign key must be enabled');
    const [fk] = await sequelize.query('SELECT @@FOREIGN_KEY_CHECKS AS enabled');
    assert.equal(Number(fk[0].enabled), 1);
  }

  function accountBalance(snapshot, id) {
    const row = (snapshot.allAccounts || []).find((account) => Number(account.id) === Number(id));
    return Number(row?.currentBalance) || 0;
  }

  function incomingFor(snapshot, id, amount) {
    return (snapshot.transactions || []).filter(
      (row) => Number(row.accountId) === Number(id) && Number(row.inflow) === Number(amount)
    );
  }

  async function seedListedAccounts(stamp) {
    const { ChartOfGroup, ChartOfAccount, BankAccount, Party } = require('../models/associations');
    const group = await ChartOfGroup.create({
      code: `SG${stamp}`.slice(0, 16),
      name: `Sale Assets ${stamp}`,
      section: 'Asset',
    });
    let customer = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = await ChartOfAccount.create({
        chartOfGroupId: group.id,
        code: `SCUS${stamp}${attempt}`.slice(0, 20),
        name: `Sale Customer ${stamp}`,
        contactType: 'Customer',
      });
      if (!(await Party.findByPk(candidate.id))) {
        customer = candidate;
        break;
      }
    }
    assert.ok(customer, 'needed a customer Chart of Account id that is not a parties.id');

    const cash = await BankAccount.create({
      name: `Sale Cash in Hand ${stamp}`,
      accountType: 'cash',
      balance: 100000,
      status: 'active',
    });
    const bank = await BankAccount.create({
      name: `Sale City Bank ${stamp}`,
      accountType: 'bank',
      bankName: 'City Bank',
      accountNumber: '555666777',
      balance: 200000,
      status: 'active',
    });
    return { customer, cash, bank, group };
  }

  async function createFlatSaleWithBooking({ stamp, customer, cash, bank, method, amount, accountId, chequeReceiptNo }) {
    const { Project, Flat, FlatSale, FlatSaleInstallment } = require('../models/associations');
    const { prepareSaleReceipt } = require('./salePaymentAccounts');
    const { syncFlatSale } = require('./operationalPosting');

    const project = await Project.create({
      code: `SP${stamp}`.slice(0, 16),
      name: `Sale Project ${stamp}`,
      category: 'Building',
      status: 'Active',
    });
    const flat = await Flat.create({
      code: `SF${stamp}`.slice(0, 16),
      projectId: project.id,
      flatLandNo: `A-${stamp.slice(-4)}`,
      size: 1000,
      price: 500,
      status: 'Available',
    });
    const receipt = await prepareSaleReceipt({
      paymentMethod: method,
      bankAccountId: accountId,
      amount,
      chequeReceiptNo,
      chequeDate: method === 'Cheque' ? '2026-12-23' : null,
      requireAccount: true,
    });
    const sale = await FlatSale.create({
      code: `Sale${stamp}${Math.floor(Math.random() * 90 + 10)}`,
      date: '2026-12-23',
      projectId: project.id,
      flatId: flat.id,
      customerId: customer.id,
      size: 1000,
      rate: 500,
      subtotal: 500000,
      grandTotal: 500000,
      bookingMoney: receipt.amount,
      paymentMethod: receipt.paymentMethod,
      chequeReceiptNo: receipt.chequeReceiptNo,
      chequeDate: receipt.chequeDate,
      bankAccountId: receipt.bankAccountId,
      paid: receipt.amount,
      due: 500000 - receipt.amount,
      status: 'Booked',
    });
    const installment = await FlatSaleInstallment.create({
      flatSaleId: sale.id,
      date: '2027-01-23',
      type: 'Installment',
      amount: 500000 - receipt.amount,
    });
    await syncFlatSale(sale, { addedBy: 'Test Admin' });
    return { sale, installment, project, cash, bank };
  }

  it('posts a Cash down payment into the selected Cash in Hand account', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();
    const stamp = `C${Date.now().toString().slice(-8)}`;
    const { customer, cash } = await seedListedAccounts(stamp);
    const { sale } = await createFlatSaleWithBooking({
      stamp,
      customer,
      cash,
      method: 'Cash',
      amount: 50000,
      accountId: cash.id,
    });

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, cash.id), 150000);
    assert.ok(incomingFor(snapshot, cash.id, 50000).length >= 1);
    assert.equal(Number(sale.bankAccountId), cash.id);
    const { Voucher, Party } = require('../models/associations');
    const voucher = await Voucher.findOne({ where: { sourceType: 'flatSale', sourceId: sale.id, sourceKey: 'booking' } });
    assert.equal(Number(voucher.bankId), cash.id);
    if (voucher.contactId) {
      assert.ok(await Party.findByPk(voucher.contactId));
    }
  });

  it('posts Bank and Cheque down payments into the selected bank account', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();
    const stamp = `B${Date.now().toString().slice(-8)}`;
    const { customer, bank } = await seedListedAccounts(stamp);
    const bankSale = await createFlatSaleWithBooking({
      stamp: `${stamp}B`,
      customer,
      bank,
      method: 'Bank',
      amount: 40000,
      accountId: bank.id,
      chequeReceiptNo: 'TXN-BANK-1',
    });
    const chequeSale = await createFlatSaleWithBooking({
      stamp: `${stamp}Q`,
      customer,
      bank,
      method: 'Cheque',
      amount: 25000,
      accountId: bank.id,
      chequeReceiptNo: 'CHQ-SALE-1',
    });

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, bank.id), 265000);
    assert.ok(incomingFor(snapshot, bank.id, 40000).length >= 1);
    assert.ok(incomingFor(snapshot, bank.id, 25000).length >= 1);
    assert.equal(bankSale.sale.paymentMethod, 'Bank');
    assert.equal(chequeSale.sale.paymentMethod, 'Cheque');
  });

  it('posts installment collections with Cash, Bank and Cheque into listed accounts', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();
    const stamp = `I${Date.now().toString().slice(-8)}`;
    const { customer, cash, bank } = await seedListedAccounts(stamp);
    const { sale, installment } = await createFlatSaleWithBooking({
      stamp,
      customer,
      cash,
      method: 'Cash',
      amount: 10000,
      accountId: cash.id,
    });

    const { FlatSaleInstallmentPayment } = require('../models/associations');
    const { prepareSaleReceipt } = require('./salePaymentAccounts');
    const { syncFlatSale } = require('./operationalPosting');

    const cashPay = await prepareSaleReceipt({
      paymentMethod: 'Cash', bankAccountId: cash.id, amount: 15000, requireAccount: true,
    });
    await FlatSaleInstallmentPayment.create({
      installmentId: installment.id,
      amount: cashPay.amount,
      method: cashPay.paymentMethod,
      bankAccountId: cashPay.bankAccountId,
      date: new Date('2026-12-23'),
    });
    const bankPay = await prepareSaleReceipt({
      paymentMethod: 'Bank', bankAccountId: bank.id, amount: 20000, chequeReceiptNo: 'TXN-INST-1', requireAccount: true,
    });
    await FlatSaleInstallmentPayment.create({
      installmentId: installment.id,
      amount: bankPay.amount,
      method: bankPay.paymentMethod,
      receiptNo: bankPay.receiptNo,
      bankAccountId: bankPay.bankAccountId,
      date: new Date('2026-12-23'),
    });
    const chequePay = await prepareSaleReceipt({
      paymentMethod: 'Cheque',
      bankAccountId: bank.id,
      amount: 5000,
      chequeReceiptNo: 'CHQ-INST-1',
      chequeDate: '2026-12-24',
      requireAccount: true,
    });
    await FlatSaleInstallmentPayment.create({
      installmentId: installment.id,
      amount: chequePay.amount,
      method: chequePay.paymentMethod,
      receiptNo: chequePay.receiptNo,
      chequeDate: chequePay.chequeDate,
      bankAccountId: chequePay.bankAccountId,
      date: new Date('2026-12-24'),
    });
    installment.recovered = 40000;
    await installment.save();
    sale.paid = 50000;
    sale.due = 450000;
    await sale.save();
    await syncFlatSale(sale, { addedBy: 'Test Admin' });

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, cash.id), 125000);
    assert.equal(accountBalance(snapshot, bank.id), 225000);
    assert.ok(incomingFor(snapshot, cash.id, 15000).length >= 1);
    assert.ok(incomingFor(snapshot, bank.id, 20000).length >= 1);
    assert.ok(incomingFor(snapshot, bank.id, 5000).length >= 1);

    const history = await FlatSaleInstallmentPayment.findAll({
      where: { installmentId: installment.id },
      order: [['id', 'ASC']],
    });
    assert.deepEqual(history.map((row) => row.method), ['Cash', 'Bank', 'Cheque']);
    assert.equal(Number(history[0].bankAccountId), cash.id);
    assert.equal(Number(history[1].bankAccountId), bank.id);
    assert.equal(Number(history[2].bankAccountId), bank.id);
  });

  it('posts a land sale receipt into the selected Bank account without voucher FK errors', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    await assertContactFkEnabled();
    const stamp = `L${Date.now().toString().slice(-8)}`;
    const { customer, cash, bank } = await seedListedAccounts(stamp);
    const { Project, LandSale, LandSaleReceipt, Voucher, Party } = require('../models/associations');
    const { listedCashAccount } = require('./operationalPosting');
    const { postProjectCash } = require('./landPosting');
    const { prepareSaleReceipt } = require('./salePaymentAccounts');

    const project = await Project.create({
      code: `LP${stamp}`.slice(0, 16),
      name: `Land Project ${stamp}`,
      category: 'Land',
      status: 'Active',
      areaValue: 10,
      areaUnit: 'katha',
    });
    const sale = await LandSale.create({
      code: `LS-${stamp.slice(-4)}`,
      projectId: project.id,
      date: '2026-12-23',
      buyerId: customer.id,
      buyerName: customer.name,
      salePrice: 300000,
      received: 0,
      due: 300000,
      status: 'agreed',
      whole: true,
    });

    async function receiveLand(method, amount, accountId, chequeReceiptNo) {
      const receipt = await prepareSaleReceipt({
        paymentMethod: method,
        bankAccountId: accountId,
        amount,
        chequeReceiptNo,
        chequeDate: method === 'Cheque' ? '2026-12-23' : null,
        requireAccount: true,
      });
      const listed = await listedCashAccount(receipt.bankAccountId, receipt.paymentMethod);
      const income = await require('../models/associations').ChartOfAccount.create({
        code: `LINC${stamp}${method}`.slice(0, 20),
        name: `Land Sales ${stamp} ${method}`,
        contactType: 'Others',
      });
      const posted = await postProjectCash({
        direction: 'in',
        amount: receipt.amount,
        date: '2026-12-23',
        project,
        debitAccountId: listed.ledger.id,
        creditAccountId: income.id,
        narration: `Land sale · ${project.name}`,
        reference: sale.code,
        addedBy: 'Test Admin',
        installmentMarker: `land-sale:${sale.id}`,
        bankId: listed.bankId,
        paymentMethod: receipt.paymentMethod,
        ifCheque: receipt.paymentMethod === 'Cheque',
        chequeReceiptNo: receipt.chequeReceiptNo,
        chequeDate: receipt.chequeDate,
        contactId: sale.buyerId,
      });
      await LandSaleReceipt.create({
        landSaleId: sale.id,
        date: '2026-12-23',
        amount: receipt.amount,
        voucherId: posted.voucher?.id || null,
        receiptVoucherId: posted.receiptVoucher?.id || null,
        paymentMethod: receipt.paymentMethod,
        bankAccountId: receipt.bankAccountId,
        chequeReceiptNo: receipt.chequeReceiptNo,
        chequeDate: receipt.chequeDate,
      });
      return posted;
    }

    const cashPosted = await receiveLand('Cash', 20000, cash.id);
    const bankPosted = await receiveLand('Bank', 30000, bank.id, 'TXN-LAND-1');
    const chequePosted = await receiveLand('Cheque', 10000, bank.id, 'CHQ-LAND-1');

    for (const posted of [cashPosted, bankPosted, chequePosted]) {
      if (posted.voucher?.contactId) {
        assert.ok(await Party.findByPk(posted.voucher.contactId));
      }
    }
    assert.equal(Number(cashPosted.voucher.bankId), cash.id);
    assert.equal(Number(bankPosted.voucher.bankId), bank.id);
    assert.equal(Number(chequePosted.voucher.bankId), bank.id);

    const { loadCashFlowSnapshot } = require('./companyBankAccounts');
    const snapshot = await loadCashFlowSnapshot();
    assert.equal(accountBalance(snapshot, cash.id), 120000);
    assert.equal(accountBalance(snapshot, bank.id), 240000);
    assert.ok(incomingFor(snapshot, cash.id, 20000).length >= 1);
    assert.ok(incomingFor(snapshot, bank.id, 30000).length >= 1);
    assert.ok(incomingFor(snapshot, bank.id, 10000).length >= 1);

    const vouchers = await Voucher.findAll({ where: { projectId: project.id, type: 'Receipt' } });
    assert.ok(vouchers.length >= 3);
  });

  it('lists every active Bank and Cash account, including mixed-case and missing types', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = `T${Date.now().toString().slice(-8)}`;
    const { BankAccount } = require('../models/associations');
    const { listCompanyAccountsWithBalances } = require('./companyBankAccounts');

    const mixedBank = await BankAccount.create({
      name: `Listed City Bank ${stamp}`,
      accountType: 'Bank',
      bankName: 'City Bank',
      status: 'active',
      balance: 1000,
    });
    const lowerBank = await BankAccount.create({
      name: `Listed Dutch Bank ${stamp}`,
      accountType: 'bank',
      status: 'Active',
      balance: 2000,
    });
    const mixedCash = await BankAccount.create({
      name: `Listed Cash in Hand ${stamp}`,
      accountType: 'Cash',
      status: 'active',
      balance: 3000,
    });
    const lowerCash = await BankAccount.create({
      name: `Listed petty ${stamp}`,
      accountType: 'cash',
      status: 'active',
      balance: 400,
    });
    const legacyBank = await BankAccount.create({
      name: `Legacy Sonali ${stamp}`,
      accountType: '',
      bankName: 'Sonali Bank',
      status: 'active',
      balance: 500,
    });
    const inactive = await BankAccount.create({
      name: `Inactive Bank ${stamp}`,
      accountType: 'bank',
      status: 'inactive',
      balance: 9,
    });

    const rows = await listCompanyAccountsWithBalances();
    const byId = new Map(rows.map((row) => [Number(row.id), row]));
    assert.equal(byId.get(mixedBank.id)?.accountType, 'bank');
    assert.equal(byId.get(lowerBank.id)?.accountType, 'bank');
    assert.equal(byId.get(mixedCash.id)?.accountType, 'cash');
    assert.equal(byId.get(lowerCash.id)?.accountType, 'cash');
    assert.equal(byId.get(legacyBank.id)?.accountType, 'bank');
    assert.equal(byId.has(inactive.id), false);
  });

  it('allows a zero down payment with an optional listed account and still requires one when money is received', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = `Z${Date.now().toString().slice(-8)}`;
    const { bank } = await seedListedAccounts(stamp);
    const { prepareSaleReceipt } = require('./salePaymentAccounts');

    const zero = await prepareSaleReceipt({
      paymentMethod: 'Bank',
      bankAccountId: bank.id,
      amount: 0,
      requireAccount: false,
    });
    assert.equal(zero.amount, 0);
    assert.equal(Number(zero.bankAccountId), bank.id);
    assert.equal(zero.paymentMethod, 'Bank');

    const empty = await prepareSaleReceipt({
      paymentMethod: 'Cash',
      amount: '',
      requireAccount: false,
    });
    assert.equal(empty.amount, 0);
    assert.equal(empty.bankAccountId, null);

    await assert.rejects(
      () => prepareSaleReceipt({
        paymentMethod: 'Bank',
        amount: 15000,
        requireAccount: true,
      }),
      /bank account/,
    );
  });
});
