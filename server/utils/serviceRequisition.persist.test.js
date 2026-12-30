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
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('service requisition save and load with supplier', () => {
  let ready = false;
  let server;

  before(async () => {
    try {
      stubAuth();
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureServiceRequisitionColumns } = require('./ensureServiceRequisitionColumns');
      await ensureServiceRequisitionColumns();
      const app = express();
      app.use(express.json());
      app.use('/api/service-requisitions', require('../routes/serviceRequisition'));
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

  it('creates and reloads a requisition that has a supplier', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { Project, ChartOfAccount } = require('../models/associations');
    const stamp = Date.now().toString().slice(-8);
    const project = await Project.create({
      name: `SR Project ${stamp}`,
      code: `SR${stamp}`.slice(0, 16),
      category: 'Building',
    });
    const supplier = await ChartOfAccount.create({
      code: `SUP${stamp}`,
      name: `Contractor ${stamp}`,
      contactType: 'Supplier',
    });

    const created = await request(server, {
      method: 'POST',
      path: '/api/service-requisitions',
      body: {
        date: '2026-12-30',
        project: project.id,
        titleOfWork: 'Paint lobby',
        requiredByDate: '2026-12-31',
        supplier: supplier.id,
        status: 'draft',
        items: [{ name: 'Paint', qtyDays: 2, rate: 150 }],
      },
    });
    assert.equal(created.status, 201, created.body?.message);
    assert.equal(created.body.supplierId, supplier.id);
    assert.equal(created.body.supplier?.name, supplier.name);

    const loaded = await request(server, {
      method: 'GET',
      path: `/api/service-requisitions/${created.body.id}`,
    });
    assert.equal(loaded.status, 200, loaded.body?.message);
    assert.equal(loaded.body.supplierId, supplier.id);
    assert.equal(loaded.body.supplier?.name, supplier.name);

    const list = await request(server, { method: 'GET', path: '/api/service-requisitions' });
    assert.equal(list.status, 200, list.body?.message);
    assert.ok((list.body || []).some((row) => row.id === created.body.id));
  });
});
