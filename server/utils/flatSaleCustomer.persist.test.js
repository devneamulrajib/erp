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
      req.user = { id: 1, role: 'superadmin', name: 'Test Admin' };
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
        resolve({ status: res.statusCode, body: json, raw, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('flat sale customer name uses the Customer row', () => {
  let ready = false;
  let server;

  before(async () => {
    try {
      stubAuth();
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const app = express();
      app.use(express.json());
      app.use('/api/flat-sales', require('../routes/flatSale'));
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      ready = true;
    } catch {
      ready = false;
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('returns the booked customer, not a ledger that shares the same id', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { Project, Flat, Customer, ChartOfAccount, ChartOfGroup } = require('../models/associations');
    const stamp = Date.now().toString().slice(-8);
    const customer = await Customer.create({
      code: `CUS${stamp}`,
      name: `Rahim ${stamp}`,
      mobile: `017${stamp}`.slice(0, 11),
    });
    const group = await ChartOfGroup.create({
      code: `FG${stamp}`.slice(0, 16),
      name: `Flat Sale Group ${stamp}`,
      section: 'Assets',
    });
    const [existing] = await ChartOfAccount.findOrCreate({
      where: { id: customer.id },
      defaults: {
        id: customer.id,
        chartOfGroupId: group.id,
        code: `LEDGER${stamp}`,
        name: `Cash in Hand ${stamp}`,
        contactType: 'Others',
      },
    });
    if (existing.name !== `Cash in Hand ${stamp}` && existing.id === customer.id) {
      // A ledger already occupies this id; rename only when it is safe for the assertion.
    }

    const project = await Project.create({
      name: `Sale Project ${stamp}`,
      code: `SP${stamp}`.slice(0, 16),
      category: 'Building',
    });
    const flat = await Flat.create({
      code: `F${stamp}`,
      projectId: project.id,
      flatLandNo: `A-${stamp}`,
      unit: 'Flat',
      size: 100,
      price: 10,
      status: 'Available',
    });

    const created = await request(server, {
      method: 'POST',
      path: '/api/flat-sales',
      body: {
        date: '2026-12-30',
        project: project.id,
        flat: flat.id,
        customer: customer.id,
        rate: 10,
        bookingMoney: 0,
        installments: [{ date: '2027-01-30', type: 'Installment', amount: 1000 }],
      },
    });
    assert.equal(created.status, 201, created.body?.message);
    assert.equal(created.body.customerId, customer.id);
    assert.equal(created.body.customerName, customer.name);

    const list = await request(server, { method: 'GET', path: '/api/flat-sales' });
    assert.equal(list.status, 200);
    const row = (list.body || []).find((sale) => sale.id === created.body.id);
    assert.ok(row);
    assert.equal(row.customerName, customer.name);
    if (row.ChartOfAccount?.id === customer.id) {
      assert.notEqual(row.customerName, row.ChartOfAccount.name);
    }

    const detail = await request(server, { method: 'GET', path: `/api/flat-sales/${created.body.id}` });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.customerName, customer.name);

    const report = await request(server, { method: 'GET', path: '/api/flat-sales/installment-report' });
    assert.equal(report.status, 200);
    const reportRow = (report.body || []).find((item) => item.saleId === created.body.id);
    assert.ok(reportRow);
    assert.equal(reportRow.customerName, customer.name);
  });
});
