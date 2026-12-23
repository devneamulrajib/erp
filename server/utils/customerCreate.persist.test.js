// Customer create without chartOfGroupId / buyerReference / creditLimit /
// dueDate / openingBalance. Skips when MySQL is not available.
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
      req.user = { id: 1, role: 'superadmin' };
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

describe('customer create without accounting extras', () => {
  let ready = false;
  let server;
  let groupId;

  before(async () => {
    try {
      stubAuth();
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();

      const { ChartOfGroup } = require('../models/associations');
      const stamp = Date.now().toString().slice(-8);
      const group = await ChartOfGroup.create({
        code: `SD${stamp}`,
        name: 'Sundry Debtors',
        section: 'Assets',
      });
      groupId = group.id;

      const app = express();
      app.use(express.json());
      app.use(express.urlencoded({ extended: true }));
      app.use('/api/customers', require('../routes/customer'));
      app.use('/api/chart-of-accounts', require('../routes/chartOfAccounts'));
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      ready = true;
    } catch (err) {
      ready = false;
      console.error('customer create persist setup failed:', err.message);
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('creates a Customer from name + mobile only', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available in this environment');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const res = await request(server, {
      method: 'POST',
      path: '/api/customers',
      body: { name: `Quick Customer ${stamp}`, mobile: `01711${stamp}` },
    });
    assert.equal(res.status, 201, res.body?.message);
    assert.equal(res.body.name, `Quick Customer ${stamp}`);
    assert.equal(Number(res.body.openingBalance) || 0, 0);
    assert.equal(Number(res.body.creditLimit) || 0, 0);
    assert.equal(res.body.dueDate, null);
    assert.ok(!res.body.buyerReference);
    assert.ok(res.body.chartOfGroupId, 'customer ledger group should be resolved automatically');
    assert.ok(res.body.code);
  });

  it('creates a Customer with email, NID, address and a nominee', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available in this environment');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const res = await request(server, {
      method: 'POST',
      path: '/api/customers',
      body: {
        name: `Nominee Customer ${stamp}`,
        mobile: `01811${stamp}`,
        email: `n${stamp}@example.com`,
        nid: `NID${stamp}`,
        address: 'Dhaka',
        nominees: [{ name: 'Karim', nid: '999', relation: 'Brother', percentage: 100 }],
      },
    });
    assert.equal(res.status, 201, res.body?.message);
    assert.equal(res.body.email, `n${stamp}@example.com`);
    assert.equal(res.body.nid, `NID${stamp}`);
    assert.equal(res.body.address, 'Dhaka');
    assert.equal(Number(res.body.openingBalance) || 0, 0);
    const nominees = res.body.CustomerNominees || res.body.customerNominees || [];
    assert.equal(nominees.length, 1);
    assert.equal(nominees[0].name, 'Karim');
  });

  it('creates a customer ledger without chartOfGroup or opening balance', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available in this environment');
      return;
    }
    const stamp = Date.now().toString().slice(-6);
    const res = await request(server, {
      method: 'POST',
      path: '/api/chart-of-accounts',
      body: {
        contactType: 'Customer',
        name: `Ledger Customer ${stamp}`,
        mobile: `01911${stamp}`,
        code: `CUS${stamp}1`,
      },
    });
    assert.equal(res.status, 201, res.body?.message);
    assert.equal(res.body.contactType, 'Customer');
    assert.equal(Number(res.body.openingBalance) || 0, 0);
    assert.equal(res.body.dueDate, null);
    assert.ok(res.body.creditLimit == null || Number(res.body.creditLimit) === 0);
    assert.ok(res.body.chartOfGroupId, 'customer ledger group should be resolved automatically');
  });
});
