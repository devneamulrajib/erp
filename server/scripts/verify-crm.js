// Exercises the CRM API against a local MySQL database.
// Not a migrate-*.js file, so deploy does not run it.
//
//   node scripts/verify-crm.js
const http = require('http');
const jwt = require('jsonwebtoken');
const sequelize = require('../config/db');
require('../models/associations');
const { run } = require('../migrate-crm');
const User = require('../models/User');
const Project = require('../models/Project');
const Flat = require('../models/Flat');
const ChartOfAccount = require('../models/ChartOfAccount');
const Customer = require('../models/Customer');
const LandSale = require('../models/LandSale');
const T = require('../utils/dhakaTime');

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function request(port, token, method, path, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(data ? { 'Content-Type': headers?.['Content-Type'] || 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  await sequelize.authenticate();
  await sequelize.sync();
  await run();
  await run();
  console.log('Migration ran twice.');

  const stamp = Date.now();
  const admin = await User.create({ name: 'CRM Admin', email: `crm-admin-${stamp}@example.com`, password: 'not-used', role: 'admin', isActive: true });
  const salesA = await User.create({ name: 'Sales A', email: `crm-a-${stamp}@example.com`, password: 'not-used', role: 'sales', isActive: true });
  const salesB = await User.create({ name: 'Sales B', email: `crm-b-${stamp}@example.com`, password: 'not-used', role: 'sales', isActive: true });
  const plain = await User.create({ name: 'Plain User', email: `crm-user-${stamp}@example.com`, password: 'not-used', role: 'user', isActive: true });
  const tokenFor = (user) => jwt.sign({ id: user.id, role: user.role, name: user.name }, process.env.JWT_SECRET);

  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/crm', require('../routes/crm'));
  app.use('/api/land-sales', require('../routes/landSale'));
  app.use('/api/flat-sales', require('../routes/flatSale'));
  const server = await listen(app);
  const port = server.address().port;
  const adminCall = (method, path, body) => request(port, tokenFor(admin), method, path, body);
  const aCall = (method, path, body) => request(port, tokenFor(salesA), method, path, body);
  const bCall = (method, path, body) => request(port, tokenFor(salesB), method, path, body);
  const userCall = (method, path, body) => request(port, tokenFor(plain), method, path, body);

  const today = T.todayStr();
  const yesterday = T.addDays(today, -1);
  const tomorrow = T.addDays(today, 1);

  try {
    const denied = await userCall('GET', '/api/crm/summary');
    assert(denied.status === 403, `plain user should be forbidden, got ${denied.status}`);

    const created = await aCall('POST', '/api/crm/clients', {
      name: 'Karim Ahmed', phone: '01711111111', email: 'karim@example.com',
      type: 'Buyer', source: 'Facebook', priority: 'High', tags: 'hot, gulshan',
      status: 'Lead', budgetMin: '5000000', location: 'Gulshan',
    });
    assert(created.status === 201, `create failed ${created.status} ${JSON.stringify(created.json)}`);
    assert(created.json.status === 'New Lead', `legacy Lead status not mapped: ${created.json.status}`);
    assert(created.json.code.startsWith('CL-'), 'missing code');
    const id = created.json.id;

    const edited = await aCall('PUT', `/api/crm/clients/${id}`, { profession: 'Engineer', company: 'ABC Ltd' });
    assert(edited.status === 200 && edited.json.profession === 'Engineer', 'edit failed');

    const note = await aCall('POST', `/api/crm/clients/${id}/notes`, { body: 'Asked about a south-facing flat' });
    assert(note.status === 201, 'note failed');

    const follow = await aCall('POST', '/api/crm/follow-ups', {
      clientId: id, dueDate: yesterday, priority: 'High', notes: 'Call back',
    });
    assert(follow.status === 201, `follow-up failed ${follow.status} ${JSON.stringify(follow.json)}`);

    const due = await aCall('GET', '/api/crm/follow-ups?due=overdue');
    assert(due.status === 200 && due.json.some((r) => r.id === follow.json.id), 'overdue filter missed the follow-up');

    const done = await aCall('PUT', `/api/crm/follow-ups/${follow.json.id}`, { status: 'completed' });
    assert(done.status === 200 && done.json.status === 'completed', 'complete follow-up failed');

    const call = await aCall('POST', '/api/crm/calls', {
      clientId: id, outcome: 'Answered', method: 'Call', leadStatus: 'Interested',
      notes: 'Wants 1500 sft', dueDate: tomorrow, priority: 'Medium',
    });
    assert(call.status === 201 && call.json.followUp, 'call did not schedule a follow-up');

    const visit = await aCall('POST', '/api/crm/visits', {
      clientId: id, visitDate: tomorrow, location: 'Bashundhara', notes: 'Show plot 4',
    });
    assert(visit.status === 201, 'visit failed');
    const afterVisit = await aCall('GET', `/api/crm/clients/${id}`);
    assert(afterVisit.json.client.status === 'Visit', `stage should be Visit, got ${afterVisit.json.client.status}`);
    assert(afterVisit.json.activities.some((a) => a.kind === 'note'), 'timeline missing the note');

    const claimBlocked = await bCall('PUT', `/api/crm/clients/${id}`, { location: 'Banani' });
    assert(claimBlocked.status === 403, `other sales should not edit, got ${claimBlocked.status}`);

    const hidden = await adminCall('POST', '/api/crm/clients', { name: 'Private Client', phone: '01722222222' });
    await adminCall('POST', `/api/crm/clients/${hidden.json.id}/assign`, { userId: salesB.id });
    const peek = await aCall('GET', `/api/crm/clients/${hidden.json.id}`);
    assert(peek.status === 404, `sales A should not see sales B client, got ${peek.status}`);

    const assignDenied = await aCall('POST', `/api/crm/clients/${id}/assign`, { userId: salesB.id });
    assert(assignDenied.status === 403, 'sales should not assign directly');

    const transfer = await aCall('POST', '/api/crm/transfers', { clientId: id, toUserId: salesB.id, reason: 'On leave' });
    assert(transfer.status === 201, `transfer failed ${transfer.status} ${JSON.stringify(transfer.json)}`);
    const approved = await adminCall('POST', `/api/crm/transfers/${transfer.json.id}/decide`, { decision: 'approved' });
    assert(approved.status === 200 && approved.json.status === 'approved', 'approve failed');
    const moved = await bCall('GET', `/api/crm/clients/${id}`);
    assert(moved.status === 200 && Number(moved.json.client.assignedUserId) === salesB.id, 'client did not move');

    const converted = await bCall('POST', `/api/crm/clients/${id}/convert`, { nid: '1234567890' });
    assert(converted.status === 201 && converted.json.customer?.id, `convert failed ${converted.status} ${JSON.stringify(converted.json)}`);
    assert(converted.json.client.status === 'Booking Completed', 'convert should book the client');
    const customer = await Customer.findByPk(converted.json.customer.id);
    assert(customer && customer.mobile === '01711111111', 'customer row missing');
    const again = await bCall('POST', `/api/crm/clients/${id}/convert`, {});
    assert(again.status === 200 && again.json.already === true, 'second convert should be idempotent');

    const imported = await adminCall('POST', '/api/crm/clients/import', {
      csv: 'name,phone,status,source,tags\nNadia Rahman,01800000000,Contacted,Referral,vip\n,017,,,\n',
    });
    assert(imported.status === 201 && imported.json.imported === 1 && imported.json.skipped === 1, `import ${JSON.stringify(imported.json)}`);

    const search = await adminCall('GET', '/api/crm/clients?q=Nadia&source=Referral&tag=vip');
    assert(search.status === 200 && search.json.total >= 1 && search.json.rows[0].status === 'Follow Up', 'search/filter failed');

    const summary = await adminCall('GET', '/api/crm/summary');
    assert(summary.status === 200 && summary.json.total >= 2, 'summary failed');
    assert(Array.isArray(summary.json.byStatus) && Array.isArray(summary.json.trend), 'summary charts missing');

    const reports = await adminCall('GET', '/api/crm/reports');
    assert(reports.status === 200 && reports.json.converted >= 1 && reports.json.callsThisMonth >= 1, `reports ${JSON.stringify(reports.json)}`);

    const project = await Project.create({
      name: `CRM Land ${stamp}`, code: `CRL${stamp}`, category: 'Land', areaValue: 3, areaUnit: 'katha', status: 'Active',
    });
    const land = await adminCall('POST', '/api/land-sales', {
      projectId: project.id, whole: true, salePrice: 100000, buyerName: '', crmClientId: id, receivedNow: 0,
    });
    assert(land.status === 201 && Number(land.json.crmClientId) === id, `land link failed ${land.status} ${JSON.stringify(land.json)}`);
    assert(land.json.buyerName === 'Karim Ahmed', 'buyer name should come from the CRM client');

    const account = await ChartOfAccount.create({ code: `ZC${stamp}`, name: 'CRM Buyer', contactType: 'Customer' });
    const flat = await Flat.create({ code: `CF${stamp}`, projectId: project.id, flatLandNo: 'A1', size: 1200, status: 'Available' });
    const flatSale = await adminCall('POST', '/api/flat-sales', {
      project: project.id, flat: flat.id, customer: account.id, rate: 1000, bookingMoney: 0, crmClientId: id, date: today,
    });
    assert(flatSale.status === 201 && Number(flatSale.json.crmClientId) === id, `flat link failed ${flatSale.status} ${JSON.stringify(flatSale.json)}`);

    const profile = await adminCall('GET', `/api/crm/clients/${id}`);
    assert(profile.json.landSales.some((s) => s.id === land.json.id), 'profile missing land sale');
    assert(profile.json.flatSales.some((s) => s.id === flatSale.json.id), 'profile missing flat sale');

    const removed = await adminCall('DELETE', `/api/crm/clients/${hidden.json.id}`);
    assert(removed.status === 200, 'delete failed');
    const gone = await adminCall('GET', `/api/crm/clients/${hidden.json.id}`);
    assert(gone.status === 404, 'deleted client still visible');

    console.log('CRM API checks passed.');
  } finally {
    server.close();
    await sequelize.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
