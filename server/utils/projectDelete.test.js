const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('project delete preview and transactional delete', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      const {
        Project, Flat, Site, FlatSale, Investment, Investor, Expense, Voucher,
      } = require('../models/associations');
      await Project.sync();
      await Site.sync();
      await Flat.sync();
      await FlatSale.sync();
      await Investor.sync();
      await Investment.sync();
      await Expense.sync();
      await Voucher.sync();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('returns a delete preview with linked counts', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Flat } = require('../models/associations');
    const { getDeletePreview } = require('./projectDelete');
    const stamp = Date.now().toString().slice(-8);

    const project = await Project.create({
      code: `D${stamp}`,
      name: `Delete Preview ${stamp}`,
      category: 'Building',
    });
    const flat = await Flat.create({
      projectId: project.id,
      code: `F-${stamp}`,
      flatLandNo: `F-${stamp}`,
      status: 'Available',
    });

    const preview = await getDeletePreview(project.id);
    assert.equal(preview.project.id, project.id);
    assert.equal(preview.project.name, project.name);
    assert.equal(preview.project.code, project.code);
    assert.ok(preview.linked.flats >= 1);
    assert.ok(preview.totalLinked >= 1);

    await Flat.destroy({ where: { id: flat.id } });
    await Project.destroy({ where: { id: project.id } });
  });

  it('returns 409 when linked records exist and force is not set', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Flat } = require('../models/associations');
    const { deleteProject } = require('./projectDelete');
    const stamp = Date.now().toString().slice(-8);

    const project = await Project.create({
      code: `G${stamp}`,
      name: `Delete Guard ${stamp}`,
      category: 'Building',
    });
    const flat = await Flat.create({
      projectId: project.id,
      code: `G-${stamp}`,
      flatLandNo: `G-${stamp}`,
      status: 'Available',
    });

    await assert.rejects(
      () => deleteProject(project.id, { force: false }),
      (err) => {
        assert.equal(err.status, 409);
        assert.ok(err.payload.totalLinked >= 1);
        assert.ok(err.payload.linked.flats >= 1);
        return true;
      },
    );

    const stillThere = await Project.findByPk(project.id);
    assert.ok(stillThere);

    await Flat.destroy({ where: { id: flat.id } });
    await Project.destroy({ where: { id: project.id } });
  });

  it('deletes a project and its linked rows when force=true', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const { Project, Flat, Expense, Voucher } = require('../models/associations');
    const { deleteProject, getDeletePreview } = require('./projectDelete');
    const stamp = Date.now().toString().slice(-8);

    const land = await Project.create({
      code: `L${stamp}`,
      name: `Delete Land ${stamp}`,
      category: 'Land',
    });
    const building = await Project.create({
      code: `B${stamp}`,
      name: `Delete Building ${stamp}`,
      category: 'Building',
      linkedLandId: land.id,
    });
    const flat = await Flat.create({
      projectId: building.id,
      code: `B-${stamp}`,
      flatLandNo: `B-${stamp}`,
      status: 'Available',
    });
    const expense = await Expense.create({
      projectId: building.id,
      project: building.name,
      amount: 100,
      category: 'Test',
    });
    const voucher = await Voucher.create({
      projectId: building.id,
      type: 'Journal',
      date: new Date(),
    }).catch(() => null);

    const preview = await getDeletePreview(building.id);
    assert.ok(preview.totalLinked >= 1);

    const result = await deleteProject(building.id, { force: true });
    assert.equal(result.deleted, true);
    assert.equal(result.id, building.id);
    assert.equal(result.name, building.name);

    assert.equal(await Project.findByPk(building.id), null);
    assert.equal(await Flat.findByPk(flat.id), null);

    const expenseAfter = await Expense.findByPk(expense.id);
    if (expenseAfter) {
      assert.equal(expenseAfter.projectId, null);
      await Expense.destroy({ where: { id: expense.id } });
    }
    if (voucher) {
      const voucherAfter = await Voucher.findByPk(voucher.id);
      if (voucherAfter) {
        assert.equal(voucherAfter.projectId, null);
        await Voucher.destroy({ where: { id: voucher.id } });
      }
    }

    const landPreview = await getDeletePreview(land.id);
    assert.equal(landPreview.linked.childBuildings, 0);

    const landResult = await deleteProject(land.id, { force: true });
    assert.equal(landResult.deleted, true);
    assert.equal(await Project.findByPk(land.id), null);
  });
});
