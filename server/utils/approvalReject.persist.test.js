const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');
const jwt = require('jsonwebtoken');

describe('approval center reject', () => {
  let ready = false;
  let server;
  let baseUrl;
  let token;
  let Project;
  let MaterialRequisition;
  let MaterialRequisitionApproval;
  let ServiceRequisition;
  let ServiceRequisitionApproval;
  let User;

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  async function makeMaterialRequisition({ code, title, amount }) {
    const project = await Project.create({
      name: `Reject Project ${code}`,
      code: `RP${code}`.slice(0, 16),
      category: 'Building',
    });
    const row = await MaterialRequisition.create({
      code,
      date: '2026-12-28',
      titleOfWork: title,
      projectId: project.id,
      subtotal: amount,
      addedBy: 'Super Admin',
      status: 'Open',
    });
    await MaterialRequisitionApproval.create({
      name: 'Admin',
      approved: false,
      materialRequisitionId: row.id,
    });
    return row;
  }

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      const { ensureRequisitionRejectColumns } = require('./ensureRequisitionRejectColumns');
      await ensureRequisitionRejectColumns();

      ({
        Project,
        MaterialRequisition,
        MaterialRequisitionApproval,
        ServiceRequisition,
        ServiceRequisitionApproval,
        User,
      } = require('../models/associations'));

      const bcrypt = require('bcryptjs');
      const email = `approver-${Date.now()}@example.com`;
      const user = await User.create({
        name: 'Super Admin',
        email,
        password: await bcrypt.hash('Admin123!', 10),
        role: 'superadmin',
        isActive: true,
      });
      if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'test-secret';
      token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

      const app = express();
      app.use(express.json());
      app.use('/api/approvals', require('../routes/approvals'));
      server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      ready = true;
    } catch (err) {
      console.error('approval reject test setup failed:', err.message);
      ready = false;
    }
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('rejects a zero-amount material requisition and drops it from pending', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const stamp = Date.now().toString().slice(-6);
    const row = await makeMaterialRequisition({
      code: `REQ-${stamp}`,
      title: 'Trikon full project',
      amount: 0,
    });

    const pendingBefore = await api('/api/approvals?status=pending&type=MaterialRequisition');
    assert.equal(pendingBefore.status, 200);
    assert.ok(pendingBefore.data.some((item) => item.id === row.id && item.status === 'pending'));

    const rejected = await api('/api/approvals/action', {
      method: 'POST',
      body: {
        requestType: 'MaterialRequisition',
        id: row.id,
        action: 'rejected',
        remarks: 'Not needed for this site',
      },
    });
    assert.equal(rejected.status, 200, rejected.data.message);
    assert.equal(rejected.data.success, true);

    await row.reload();
    assert.equal(Boolean(row.rejected), true);
    assert.equal(row.rejectReason, 'Not needed for this site');
    assert.equal(Number(row.subtotal), 0);

    const pendingAfter = await api('/api/approvals?status=pending&type=MaterialRequisition');
    assert.equal(pendingAfter.data.some((item) => item.id === row.id), false);

    const rejectedList = await api('/api/approvals?status=rejected&type=MaterialRequisition');
    const listed = rejectedList.data.find((item) => item.id === row.id);
    assert.ok(listed, 'rejected requisition should appear in the rejected list');
    assert.equal(listed.status, 'rejected');
    assert.equal(Number(listed.amount), 0);
  });

  it('bulk-rejects material and service requisitions', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }

    const stamp = Date.now().toString().slice(-6);
    const material = await makeMaterialRequisition({
      code: `REQ-B${stamp}`,
      title: 'Bulk material',
      amount: 0,
    });
    const service = await ServiceRequisition.create({
      code: `SR-${stamp}`,
      date: '2026-12-28',
      titleOfWork: 'Bulk service',
      grandTotal: 1500,
      status: 'submitted',
      addedBy: 'Super Admin',
    });
    await ServiceRequisitionApproval.create({
      name: 'Admin',
      approved: false,
      serviceRequisitionId: service.id,
    });

    const missingReason = await api('/api/approvals/bulk-action', {
      method: 'POST',
      body: {
        action: 'rejected',
        items: [{ requestType: 'MaterialRequisition', id: material.id }],
      },
    });
    assert.equal(missingReason.status, 400);

    const bulk = await api('/api/approvals/bulk-action', {
      method: 'POST',
      body: {
        action: 'rejected',
        remarks: 'Bulk reject from Approval Center',
        items: [
          { requestType: 'MaterialRequisition', id: material.id },
          { requestType: 'ServiceRequisition', id: service.id },
        ],
      },
    });
    assert.equal(bulk.status, 200, bulk.data.message);
    assert.equal(bulk.data.ok, 2);
    assert.equal(bulk.data.failed, 0);

    await material.reload();
    await service.reload();
    assert.equal(Boolean(material.rejected), true);
    assert.equal(Boolean(service.rejected), true);

    const pending = await api('/api/approvals?status=pending');
    assert.equal(pending.data.some((item) => item.requestType === 'MaterialRequisition' && item.id === material.id), false);
    assert.equal(pending.data.some((item) => item.requestType === 'ServiceRequisition' && item.id === service.id), false);
  });
});
