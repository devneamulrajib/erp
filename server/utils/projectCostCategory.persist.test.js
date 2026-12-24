const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('project expense category aggregation', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureProjectCostCategories } = require('./ensureProjectCostCategories');
      await ensureProjectCostCategories();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('puts a labour expense into Labour on P&L, costing and closeout', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Expense, ChartOfGroup, ChartOfAccount } = require('../models/associations');
    const { projectFinancials } = require('./projectFinancials');
    const { projectCosting } = require('./projectCosting');
    const { buildCloseoutReport } = require('./projectCloseoutReport');
    const { ensureProjectCostCategories } = require('./ensureProjectCostCategories');
    await ensureProjectCostCategories();

    const stamp = Date.now().toString().slice(-8);
    const project = await Project.create({
      name: `Cost Cat ${stamp}`,
      code: `CC${stamp}`.slice(0, 16),
      category: 'Building',
    });
    const labourGroup = await ChartOfGroup.findOne({ where: { name: 'Labour' } });
    assert.ok(labourGroup, 'Labour group should exist after migration');
    assert.equal(labourGroup.costCategory, 'labour');

    const account = await ChartOfAccount.create({
      chartOfGroupId: labourGroup.id,
      code: `LAB${stamp}`.slice(0, 20),
      name: `Site Labor ${stamp}`,
      contactType: 'Others',
      costCategory: 'labour',
    });

    await Expense.create({
      project: project.name,
      projectId: project.id,
      category: 'Site labour',
      costCategory: 'labour',
      drAccount: account.name,
      crAccount: 'Cash',
      amount: 1750,
      status: 'approved',
      reference: `EXP${stamp}`,
      date: new Date(),
    });

    const fin = await projectFinancials(project.id);
    assert.equal(Number(fin.cost.labour), 1750);
    assert.equal(Number(fin.cost.other), 0);
    assert.equal(Number(fin.cost.total), 1750);

    const costing = await projectCosting(project.id);
    const labourLines = (costing.lines || []).filter((l) => l.category === 'labour');
    assert.equal(labourLines.reduce((s, l) => s + Number(l.amount || 0), 0), 1750);

    const report = await buildCloseoutReport(project.id);
    const labourRow = (report.costing?.rows || []).find((r) => r.key === 'labour');
    assert.equal(Number(labourRow?.amount), 1750);
    assert.equal(Number(report.pnl?.cost?.labour), 1750);
    assert.equal(Number(report.summary?.totalCost), 1750);
    assert.equal(Number(report.matches?.overviewCost), 1750);
  });
});
