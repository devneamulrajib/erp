// Chart of Accounts office heads must appear in BudgetCategory, post to the
// ledger, and stay idempotent. Skips when MySQL is not available.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

function stubAuth() {
  const authPath = require.resolve('../middleware/auth');
  require.cache[authPath] = {
    id: authPath,
    filename: authPath,
    loaded: true,
    exports: (req, _res, next) => {
      req.user = { id: 1, name: 'Admin', role: 'superadmin' };
      next();
    },
  };
}

function request(server, { method, path, body }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body == null ? null : JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = raw ? JSON.parse(raw) : null; } catch { json = { raw }; }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('office expense heads from Chart of Accounts', () => {
  let ready = false;
  let server;
  let officeGroupId;
  let labourGroupId;
  let transportGroupId;
  let cashName = 'Cash';

  before(async () => {
    try {
      stubAuth();
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureOfficeExpenseColumns } = require('./ensureOfficeExpenseColumns');
      await ensureOfficeExpenseColumns();
      const { ensureProjectCostCategories } = require('./ensureProjectCostCategories');
      await ensureProjectCostCategories();

      const { ChartOfGroup, ChartOfAccount } = require('../models/associations');
      const stamp = Date.now().toString().slice(-8);
      let expenseRoot = await ChartOfGroup.findOne({ where: { name: 'Expense' } });
      if (!expenseRoot) {
        expenseRoot = await ChartOfGroup.create({
          code: `5${stamp}`.slice(0, 8),
          name: 'Expense',
          section: 'Expense',
        });
      }
      let office = await ChartOfGroup.findOne({ where: { name: 'Office Expenses' } });
      if (!office) {
        office = await ChartOfGroup.create({
          code: `OE${stamp}`.slice(0, 12),
          name: 'Office Expenses',
          underId: expenseRoot.id,
          section: 'Expense',
        });
      }
      officeGroupId = office.id;
      const labour = await ChartOfGroup.findOne({ where: { name: 'Labour' } });
      labourGroupId = labour?.id || null;
      let transport = await ChartOfGroup.findOne({ where: { name: 'Transportation & Communication Cost' } });
      if (!transport) {
        transport = await ChartOfGroup.create({
          code: `TC${stamp}`.slice(0, 12),
          name: 'Transportation & Communication Cost',
          underId: expenseRoot.id,
          section: 'Expense',
        });
      }
      transportGroupId = transport.id;

      let cashGroup = await ChartOfGroup.findOne({ where: { name: 'Cash in Hand' } });
      if (!cashGroup) {
        const assets = await ChartOfGroup.findOne({ where: { name: 'Assets' } })
          || await ChartOfGroup.create({ code: `1${stamp}`.slice(0, 8), name: 'Assets', section: 'Assets' });
        cashGroup = await ChartOfGroup.create({
          code: `CH${stamp}`.slice(0, 12),
          name: 'Cash in Hand',
          underId: assets.id,
          section: 'Assets',
        });
      }
      const cash = await ChartOfAccount.findOne({ where: { name: cashName } });
      if (!cash) {
        await ChartOfAccount.create({
          chartOfGroupId: cashGroup.id,
          code: `11${stamp}`.slice(0, 10),
          name: cashName,
          contactType: 'Others',
        });
      }

      const app = express();
      app.use(express.json());
      app.use(express.urlencoded({ extended: true }));
      app.use('/api/chart-of-accounts', require('../routes/chartOfAccounts'));
      app.use('/api/budget-categories', require('../routes/budgetCategory'));
      app.use('/api/office-expenses', require('../routes/officeExpense'));
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      ready = true;
    } catch (err) {
      ready = false;
      console.error('office expense heads persist setup failed:', err.message);
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('lists a Chart of Accounts office head after it is created', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const name = `Generator Fuel ${stamp}`;
    const created = await request(server, {
      method: 'POST',
      path: '/api/chart-of-accounts',
      body: {
        chartOfGroup: officeGroupId,
        code: `51${stamp}`,
        name,
        contactType: 'Others',
      },
    });
    assert.equal(created.status, 201, created.body?.message);

    const listed = await request(server, { method: 'GET', path: '/api/budget-categories' });
    assert.equal(listed.status, 200, listed.body?.message);
    const head = (listed.body || []).find((c) => c.name === name);
    assert.ok(head, 'new office ledger should appear as an expense head');
    assert.equal(head.defaultDrAccount, name);
  });

  it('lists Convenyence when Transportation was saved as a root group with section = name', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { ChartOfGroup, ChartOfAccount } = require('../models/associations');
    const stamp = Date.now().toString().slice(-6);
    const group = await ChartOfGroup.create({
      code: `6${stamp}`.slice(0, 8),
      name: `Transportation Root ${stamp}`,
      underId: null,
      section: `Transportation Root ${stamp}`,
    });
    const name = `Convenyence ${stamp}`;
    await ChartOfAccount.create({
      chartOfGroupId: group.id,
      code: `6003${stamp}`.slice(0, 10),
      name,
      contactType: 'Others',
    });
    const listed = await request(server, { method: 'GET', path: '/api/budget-categories' });
    assert.equal(listed.status, 200, listed.body?.message);
    const head = (listed.body || []).find((c) => c.name === name);
    assert.ok(head, 'Convenyence under a user-created Transportation root should appear');
  });

  it('lists a Transportation ledger after it is created in Chart of Accounts', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const name = `Convenyence ${stamp}`;
    const created = await request(server, {
      method: 'POST',
      path: '/api/chart-of-accounts',
      body: {
        chartOfGroup: transportGroupId,
        code: `60${stamp}`,
        name,
        contactType: 'Others',
      },
    });
    assert.equal(created.status, 201, created.body?.message);

    const listed = await request(server, { method: 'GET', path: '/api/budget-categories' });
    assert.equal(listed.status, 200, listed.body?.message);
    const head = (listed.body || []).find((c) => c.name === name);
    assert.ok(head, 'Transportation ledger should appear as an expense head');
    assert.equal(head.defaultDrAccount, name);
  });

  it('does not turn a Labour project account into an office head', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    if (!labourGroupId) {
      t.skip('Labour group missing');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const name = `Site Mason ${stamp}`;
    const created = await request(server, {
      method: 'POST',
      path: '/api/chart-of-accounts',
      body: {
        chartOfGroup: labourGroupId,
        code: `52${stamp}`,
        name,
        contactType: 'Others',
      },
    });
    assert.equal(created.status, 201, created.body?.message);
    const listed = await request(server, { method: 'GET', path: '/api/budget-categories' });
    assert.equal((listed.body || []).some((c) => c.name === name), false);
  });

  it('backfills an existing office ledger and stays idempotent', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { ChartOfAccount, BudgetCategory } = require('../models/associations');
    const { ensureOfficeExpenseHeads } = require('./ensureOfficeExpenseHeads');
    const stamp = Date.now().toString().slice(-6);
    const name = `Courier Bill ${stamp}`;
    await ChartOfAccount.create({
      chartOfGroupId: officeGroupId,
      code: `53${stamp}`,
      name,
      contactType: 'Others',
    });
    const first = await ensureOfficeExpenseHeads();
    const second = await ensureOfficeExpenseHeads();
    const rows = await BudgetCategory.findAll({ where: { name } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].defaultDrAccount, name);
    assert.ok(first.created >= 1);
    assert.equal(second.created, 0);
  });

  it('creates a head from the inline office-expense action', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const name = `Pantry Supplies ${stamp}`;
    const created = await request(server, {
      method: 'POST',
      path: '/api/budget-categories/quick-head',
      body: { name },
    });
    assert.equal(created.status, 201, created.body?.message);
    assert.equal(created.body.name, name);
    assert.equal(created.body.defaultDrAccount, name);

    const { ChartOfAccount } = require('../models/associations');
    const account = await ChartOfAccount.findOne({ where: { name } });
    assert.ok(account, 'inline create should add the ledger account');
    assert.equal(Number(account.chartOfGroupId), Number(officeGroupId));
  });

  it('creates a head under the chosen group and can add a new expense group', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const groupName = `Travel Cost ${stamp}`;
    const headName = `Ride Share ${stamp}`;

    const groups = await request(server, { method: 'GET', path: '/api/budget-categories/head-groups' });
    assert.equal(groups.status, 200, groups.body?.message);
    assert.ok((groups.body?.groups || []).some((g) => Number(g.id) === Number(transportGroupId)));

    const createdGroup = await request(server, {
      method: 'POST',
      path: '/api/budget-categories/quick-group',
      body: { name: groupName, underId: transportGroupId },
    });
    assert.equal(createdGroup.status, 201, createdGroup.body?.message);
    assert.equal(createdGroup.body.name, groupName);

    const { ChartOfGroup, ChartOfAccount } = require('../models/associations');
    const savedGroup = await ChartOfGroup.findOne({ where: { name: groupName } });
    assert.ok(savedGroup, 'inline group create should save a Chart of Group');
    assert.equal(Number(savedGroup.underId), Number(transportGroupId));

    const createdHead = await request(server, {
      method: 'POST',
      path: '/api/budget-categories/quick-head',
      body: { name: headName, chartOfGroupId: savedGroup.id },
    });
    assert.equal(createdHead.status, 201, createdHead.body?.message);
    const account = await ChartOfAccount.findOne({ where: { name: headName } });
    assert.ok(account, 'inline create should add the ledger under the chosen group');
    assert.equal(Number(account.chartOfGroupId), Number(savedGroup.id));
    assert.ok(account.code, 'new ledger should get an auto-generated code');
  });

  it('posts an office expense on a newly created head to Dr expense and Cr cash', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const name = `Water Bill ${stamp}`;
    const head = await request(server, {
      method: 'POST',
      path: '/api/budget-categories/quick-head',
      body: { name },
    });
    assert.equal(head.status, 201, head.body?.message);

    const saved = await request(server, {
      method: 'POST',
      path: '/api/office-expenses',
      body: {
        title: `Water ${stamp}`,
        budgetCategory: head.body.id,
        amount: 250,
        date: '2026-12-29',
        paymentMethod: 'Cash',
        drAccount: name,
        crAccount: cashName,
      },
    });
    assert.equal(saved.status, 201, saved.body?.message);
    assert.equal(saved.body.drAccount, name);
    assert.equal(saved.body.crAccount, cashName);
    assert.equal(String(saved.body.status).toLowerCase(), 'approved');
    assert.ok(saved.body.voucherId, 'approved office expense should post a voucher');

    const { Voucher, VoucherEntry, ChartOfAccount, OfficeExpense } = require('../models/associations');
    const voucher = await Voucher.findByPk(saved.body.voucherId);
    assert.equal(voucher.type, 'Office Expense');
    const lines = await VoucherEntry.findAll({ where: { voucherId: voucher.id } });
    const drAccount = await ChartOfAccount.findOne({ where: { name } });
    const crAccount = await ChartOfAccount.findOne({ where: { name: cashName } });
    const debit = lines.find((l) => Number(l.accountId) === Number(drAccount.id));
    const credit = lines.find((l) => Number(l.accountId) === Number(crAccount.id));
    assert.equal(Number(debit.debit), 250);
    assert.equal(Number(credit.credit), 250);

    const listed = await OfficeExpense.findByPk(saved.body.id);
    assert.equal(listed.budgetCategoryId, head.body.id);

    const report = await request(server, { method: 'GET', path: '/api/office-expenses/report?year=2026' });
    assert.equal(report.status, 200, report.body?.message);
    const reportHead = (report.body?.categories || []).find((c) => c.name === name);
    assert.ok(reportHead, 'budget report should include the new head');
    assert.ok(Number(reportHead.spentAmount) >= 250);
  });
});
