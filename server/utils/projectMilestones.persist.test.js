const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('project work and selling milestones', () => {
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

  it('marks work and selling finished, warns on unsold units, and can reopen selling', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Flat } = require('../models/associations');
    const {
      markWorkFinished, markSellingFinished, reopenSelling, getMilestones, assertSellingOpen,
    } = require('./projectMilestones');
    const stamp = Date.now().toString().slice(-8);

    const project = await Project.create({
      code: `M${stamp}`.slice(0, 16),
      name: `Milestone ${stamp}`,
      category: 'Building',
      status: 'Active',
    });
    await Flat.create({
      projectId: project.id,
      code: `U${stamp}`,
      flatLandNo: 'A-101',
      status: 'Available',
      size: 1000,
      price: 5000,
    });

    const work = await markWorkFinished(project.id, '2026-12-20');
    assert.equal(work.project.status, 'Work finished');
    assert.ok(work.project.workFinishedAt);

    await assert.rejects(
      () => markSellingFinished(project.id, '2026-12-24'),
      /Available or on Hold/,
    );

    const selling = await markSellingFinished(project.id, '2026-12-24', { confirmUnsold: true });
    assert.equal(selling.bothFinished, true);
    assert.equal(selling.project.status, 'Active');
    assert.ok(selling.project.sellingFinishedAt);
    await assert.rejects(() => assertSellingOpen(project.id), /Selling is finished/);

    const reopened = await reopenSelling(project.id);
    assert.equal(reopened.sellingFinished, false);
    assert.equal(reopened.project.status, 'Work finished');
    await assertSellingOpen(project.id);

    const again = await getMilestones(project.id);
    assert.equal(again.workFinished, true);
  });
});
