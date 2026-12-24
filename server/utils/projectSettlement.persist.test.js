const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('project closeout settlement posting', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureProjectCloseoutColumns } = require('./ensureProjectCloseout');
      await ensureProjectCloseoutColumns();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('posts a payout voucher, reduces the cash account, and matches P&L totals on the report', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const {
      Project, Investor, Investment, ChartOfGroup, ChartOfAccount, BankAccount, Voucher, VoucherEntry,
    } = require('../models/associations');
    const InvestmentReceipt = require('../models/InvestmentReceipt');
    const { payInvestor, projectSettlement, closeProject } = require('./projectSettlement');
    const { buildCloseoutReport } = require('./projectCloseoutReport');
    const { projectFinancials } = require('./projectFinancials');
    const { listCompanyAccountsWithBalances } = require('./companyBankAccounts');
    const stamp = Date.now().toString().slice(-8);

    const group = await ChartOfGroup.create({
      code: `CG${stamp}`.slice(0, 16),
      name: `Closeout Assets ${stamp}`,
      section: 'Asset',
    });
    await ChartOfAccount.create({
      chartOfGroupId: group.id,
      code: `CINV${stamp}`.slice(0, 20),
      name: `Closeout Investor ${stamp}`,
      contactType: 'Investor',
    });

    const cash = await BankAccount.create({
      name: `Closeout Cash ${stamp}`,
      accountType: 'cash',
      balance: 2000000,
      status: 'active',
    });

    const project = await Project.create({
      code: `C${stamp}`.slice(0, 16),
      name: `Rajib Arham ${stamp}`,
      category: 'Building',
      location: 'Bashundhara',
      status: 'Active',
      startDate: '2026-01-01',
    });
    const investor = await Investor.create({
      investorCode: `INV-C${stamp}`,
      name: `Closeout Investor ${stamp}`,
      phone: '01700000000',
      startDate: '2026-01-01',
      status: 'active',
      profitSharePercent: 0,
    });
    const investment = await Investment.create({
      investmentCode: `INVST-C${stamp}`,
      investorId: investor.id,
      projectId: project.id,
      principalAmount: 500000,
      investmentDate: '2026-01-02',
      investmentType: 'fixed_return',
      expectedRoiPercent: 12,
      expectedProfit: 60000,
      expectedReturn: 560000,
      status: 'active',
    });
    await InvestmentReceipt.create({
      receiptCode: `IREC-C${stamp}`,
      investmentId: investment.id,
      investorId: investor.id,
      receiptDate: '2026-01-02',
      amount: 500000,
      paymentMethod: 'Cash',
    });

    const before = await projectSettlement(project.id);
    const row = before.investors.find((r) => Number(r.investmentId) === Number(investment.id));
    assert.ok(row, 'investor is missing from the settlement worksheet');
    assert.equal(Number(row.principal), 500000);
    assert.equal(Number(row.profitShare), 60000);
    assert.equal(Number(row.payableNow), 560000);
    assert.equal(row.profitShareMethod, 'fixed_return');

    await cash.update({ balance: 1000 });
    await assert.rejects(
      () => payInvestor(project.id, {
        investmentId: investment.id,
        amount: 560000,
        method: 'Cash',
        bankAccountId: cash.id,
      }, 'Test'),
      /only has/,
    );

    await cash.update({ balance: 2000000 });
    const paid = await payInvestor(project.id, {
      investmentId: investment.id,
      amount: 200000,
      method: 'Cash',
      bankAccountId: cash.id,
      paymentDate: '2026-12-24',
    }, 'Test');
    assert.equal(Number(paid.payment.amount), 200000);
    assert.equal(Number(paid.payment.principalPaid), 200000);
    const afterPartial = paid.settlement.investors.find((r) => Number(r.investmentId) === Number(investment.id));
    assert.equal(Number(afterPartial.payableNow), 360000);
    assert.equal(afterPartial.settlementStatus, 'Partial');

    const voucher = await Voucher.findOne({
      where: { sourceType: 'investor-payout', sourceId: paid.payment.id },
    });
    assert.ok(voucher, 'payout voucher was not posted');
    assert.equal(voucher.type, 'Payment');
    assert.equal(Number(voucher.bankId), Number(cash.id));
    const entries = await VoucherEntry.findAll({ where: { voucherId: voucher.id } });
    assert.equal(entries.length, 2);
    const debit = entries.find((e) => Number(e.debit) > 0);
    const credit = entries.find((e) => Number(e.credit) > 0);
    assert.equal(Number(debit.debit), 200000);
    assert.equal(Number(credit.credit), 200000);

    const listed = await listCompanyAccountsWithBalances();
    const live = listed.find((a) => Number(a.id) === Number(cash.id));
    assert.ok(live, 'cash account missing from Bank & Cash list');
    assert.ok(Number(live.currentBalance) <= 1800000 + 0.01, 'cash balance did not fall after the payout');

    await assert.rejects(() => closeProject(project.id), /Settle every investor/);

    const rest = await payInvestor(project.id, {
      investmentId: investment.id,
      amount: 360000,
      method: 'Cash',
      bankAccountId: cash.id,
      paymentDate: '2026-12-24',
    }, 'Test');
    assert.equal(rest.settlement.allSettled, true);

    const closed = await closeProject(project.id);
    assert.equal(closed.project.status, 'Completed');
    assert.ok(closed.project.closedAt);

    const fin = await projectFinancials(project.id);
    const report = await buildCloseoutReport(project.id);
    assert.equal(Number(report.summary.totalCost), Number(fin.cost.total));
    assert.equal(Number(report.summary.revenue), Number(fin.revenue.total));
    assert.equal(Number(report.summary.collected), Number(fin.revenue.collected));
    assert.equal(Number(report.summary.netProfit), Number(fin.profit));
    assert.equal(Number(report.matches.overviewCost), Number(fin.cost.total));
  });
});
