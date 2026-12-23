const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('investor profile investment appears on project APIs', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      const {
        Project, Investor, Investment, InvestorPayment,
      } = require('../models/associations');
      const InvestmentReceipt = require('../models/InvestmentReceipt');
      const InvestorPaymentLine = require('../models/InvestorPaymentLine');
      await Project.sync();
      await Investor.sync();
      await Investment.sync();
      await InvestorPayment.sync();
      await InvestmentReceipt.sync();
      await InvestorPaymentLine.sync();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('shows a project-linked investment on the projects dashboard and project detail payloads', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Investor, Investment } = require('../models/associations');
    const { projectsTrackingSummary, projectOverview } = require('./projectOverview');
    const stamp = Date.now().toString().slice(-8);

    const project = await Project.create({
      code: `B${stamp}`.slice(0, 16),
      name: `Rajib Arham ${stamp}`,
      category: 'Building',
      location: 'Bashundhara',
      status: 'Active',
    });
    const investor = await Investor.create({
      investorCode: `INV-T${stamp}`,
      name: 'Rajib',
      phone: '01700000000',
      startDate: '2026-12-23',
      status: 'active',
    });
    const investment = await Investment.create({
      investmentCode: `INVST-T${stamp}`,
      investorId: investor.id,
      projectId: project.id,
      principalAmount: 500000,
      investmentDate: '2026-12-23',
      investmentType: 'fixed_return',
      expectedRoiPercent: 12,
      expectedProfit: 60000,
      expectedReturn: 560000,
      status: 'active',
    });

    const summary = await projectsTrackingSummary();
    const card = (summary.projects || []).find((row) => Number(row.id) === Number(project.id));
    assert.ok(card, 'project card is missing from the projects dashboard payload');
    assert.equal(Number(card.invested) || 0, 0, 'P&L total invested stays cost-only');
    assert.equal(Number(card.investorReceived), 500000);
    assert.equal(Number(card.investorCommitted), 500000);
    assert.equal(Number(summary.totals.investorReceived) >= 500000, true);

    const overview = await projectOverview(project.id);
    assert.ok(overview, 'project detail payload is missing');
    assert.equal(Number(overview.funding?.received), 500000);
    assert.equal(Number(overview.funding?.committed), 500000);
    const row = (overview.funding?.investors || []).find((item) => Number(item.id) === Number(investment.id));
    assert.ok(row, 'investment is missing from project Investors & Funding');
    assert.equal(row.investorName, 'Rajib');
    assert.equal(Number(row.committed), 500000);
    assert.equal(Number(row.received), 500000);
    assert.equal(row.type, 'fixed_return');
    assert.equal(row.status, 'active');
    assert.equal(String(row.investmentDate).slice(0, 10), '2026-12-23');
  });
});
