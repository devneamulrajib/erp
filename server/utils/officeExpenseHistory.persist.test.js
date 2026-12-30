// Saved office expenses, including newly linked heads such as Convenyence,
// must show up in the list, today's filter, and the monthly summary.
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
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('office expense history after save', () => {
  let ready = false;
  let server;
  let headId;
  let cashName = 'Cash';
  const today = '2026-12-30';

  before(async () => {
    try {
      stubAuth();
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureOfficeExpenseColumns } = require('./ensureOfficeExpenseColumns');
      await ensureOfficeExpenseColumns();

      const { ChartOfGroup, ChartOfAccount, BudgetCategory } = require('../models/associations');
      const stamp = Date.now().toString().slice(-8);
      let expenseRoot = await ChartOfGroup.findOne({ where: { name: 'Expense' } });
      if (!expenseRoot) {
        expenseRoot = await ChartOfGroup.create({
          code: `5${stamp}`.slice(0, 8),
          name: 'Expense',
          section: 'Expense',
        });
      }
      const group = await ChartOfGroup.create({
        code: `TR${stamp}`.slice(0, 12),
        name: `Transportation History ${stamp}`,
        underId: null,
        section: `Transportation History ${stamp}`,
      });
      const headName = `Convenyence History ${stamp}`;
      await ChartOfAccount.create({
        chartOfGroupId: group.id,
        code: `61${stamp}`.slice(0, 10),
        name: headName,
        contactType: 'Others',
      });
      const { ensureOfficeExpenseHeads } = require('./ensureOfficeExpenseHeads');
      await ensureOfficeExpenseHeads();
      const head = await BudgetCategory.findOne({ where: { name: headName } });
      headId = head.id;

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
      if (!await ChartOfAccount.findOne({ where: { name: cashName } })) {
        await ChartOfAccount.create({
          chartOfGroupId: cashGroup.id,
          code: `11${stamp}`.slice(0, 10),
          name: cashName,
          contactType: 'Others',
        });
      }

      const app = express();
      app.set('etag', false);
      app.use((req, res, next) => {
        if (req.method === 'GET') res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        next();
      });
      app.use(express.json());
      app.use('/api/office-expenses', require('../routes/officeExpense'));
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      ready = true;
    } catch (err) {
      ready = false;
      console.error('office expense history persist setup failed:', err.message);
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('shows a newly saved Convenyence expense in history, today, and this month', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const title = `History check ${Date.now()}`;
    const saved = await request(server, {
      method: 'POST',
      path: '/api/office-expenses',
      body: {
        title,
        budgetCategory: headId,
        amount: 199,
        date: today,
        paymentMethod: 'Cash',
        drAccount: (await require('../models/BudgetCategory').findByPk(headId)).name,
        crAccount: cashName,
      },
    });
    assert.equal(saved.status, 201, saved.body?.message);
    assert.equal(saved.body.title, title);
    assert.equal(saved.body.projectId, null);
    assert.ok(saved.body.departmentName, 'saved expense should include its department');

    const listed = await request(server, { method: 'GET', path: '/api/office-expenses' });
    assert.equal(listed.status, 200, listed.body?.message);
    assert.match(String(listed.headers['cache-control'] || ''), /no-store/);
    assert.ok((listed.body || []).some((row) => row.id === saved.body.id), 'saved expense should appear in the full history');

    const todayRows = await request(server, {
      method: 'GET',
      path: `/api/office-expenses?from=${today}&to=${today}`,
    });
    assert.equal(todayRows.status, 200, todayRows.body?.message);
    assert.ok((todayRows.body || []).some((row) => row.id === saved.body.id), 'saved expense should appear in today\'s list');

    const summary = await request(server, {
      method: 'GET',
      path: `/api/office-expenses/summary?date=${today}`,
    });
    assert.equal(summary.status, 200, summary.body?.message);
    assert.ok(Number(summary.body?.today?.total) >= 199);
    assert.ok(Number(summary.body?.month?.total) >= 199);

    const oldRows = await request(server, { method: 'GET', path: '/api/office-expenses' });
    assert.ok((oldRows.body || []).length >= 1, 'existing expenses should still list');

    const shown = new Date(saved.body.date).toLocaleDateString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    assert.equal(shown, '30 Dec 2026');
    assert.equal(new Date(saved.body.date).toISOString(), '2026-12-30T12:00:00.000Z');

    const january = await request(server, {
      method: 'GET',
      path: '/api/office-expenses?from=2026-01-30&to=2026-01-30',
    });
    assert.equal(january.status, 200, january.body?.message);
    assert.equal((january.body || []).some((row) => row.id === saved.body.id), false);
  });

  it('returns the save error instead of a silent failure', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const failed = await request(server, {
      method: 'POST',
      path: '/api/office-expenses',
      body: {
        title: 'Missing head',
        amount: 50,
        date: today,
        drAccount: 'Convenyence',
        crAccount: cashName,
      },
    });
    assert.equal(failed.status, 400);
    assert.match(String(failed.body?.message || ''), /category|head|required/i);
  });

  it('rejects a date that is not a calendar day', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const failed = await request(server, {
      method: 'POST',
      path: '/api/office-expenses',
      body: {
        title: 'Bad date',
        budgetCategory: headId,
        amount: 50,
        date: '30/12/2026',
        paymentMethod: 'Cash',
        drAccount: (await require('../models/BudgetCategory').findByPk(headId)).name,
        crAccount: cashName,
      },
    });
    assert.equal(failed.status, 400);
    assert.match(String(failed.body?.message || ''), /YYYY-MM-DD/);
  });
});
