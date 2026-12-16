// Exercises the land / building / sell flow against a local MySQL database.
// Not a migrate-*.js file, so deploy does not run it.
//
//   DB_NAME=erp_land_test DB_USER=erp_test DB_PASS=erp_test node scripts/verify-land-flow.js
const http = require('http');
const jwt = require('jsonwebtoken');

const sequelize = require('../config/db');
require('../models/associations');
const { run } = require('../migrate-land-building');
const { projectFinancials } = require('../utils/projectFinancials');
const { sendDueReminders } = require('../utils/landReminders');
const T = require('../utils/dhakaTime');

const User = require('../models/User');
const Project = require('../models/Project');
const ChartOfAccount = require('../models/ChartOfAccount');
const Voucher = require('../models/Voucher');
const VoucherEntry = require('../models/VoucherEntry');
const PaymentVoucher = require('../models/PaymentVoucher');
const ReceiptVoucher = require('../models/ReceiptVoucher');
const Notification = require('../models/Notification');
const LandPurchaseInstallment = require('../models/LandPurchaseInstallment');
const LandSale = require('../models/LandSale');
const LandSaleReceipt = require('../models/LandSaleReceipt');

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function request(port, token, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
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

  const user = await User.create({
    name: 'Land Flow Test',
    email: `land-flow-${Date.now()}@example.com`,
    password: 'not-used',
    role: 'admin',
    isActive: true,
  });
  const token = jwt.sign({ id: user.id, role: 'admin', name: user.name }, process.env.JWT_SECRET);

  const landAcc = await ChartOfAccount.create({ code: `ZZL${Date.now()}`, name: 'ZZ Land', contactType: 'Others' });
  const cashAcc = await ChartOfAccount.create({ code: `ZZC${Date.now()}`, name: 'ZZ Cash', contactType: 'Others' });
  const salesAcc = await ChartOfAccount.create({ code: `ZZS${Date.now()}`, name: 'ZZ Land sales', contactType: 'Others' });

  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/projects', require('../routes/landDeal'));
  app.use('/api/projects', require('../routes/project'));
  app.use('/api/land-sales', require('../routes/landSale'));
  app.use('/api/sell', require('../routes/sell'));
  const server = await listen(app);
  const port = server.address().port;
  const call = (method, path, body) => request(port, token, method, path, body);

  const today = T.todayStr();
  const later = T.addDays(today, 10);
  try {
    const created = await call('POST', '/api/projects', {
      dealForm: true,
      name: 'ZZ Test Land',
      category: 'Land',
      location: 'Bashundhara',
      areaValue: 5,
      areaUnit: 'katha',
      sellerName: 'Karim',
      purchasePrice: 1000000,
      openingPaid: 200000,
      recordOpening: true,
      debitAccountId: landAcc.id,
      creditAccountId: cashAcc.id,
      installments: [{ dueDate: today, amount: 300000, remindDays: 1 }, { dueDate: later, amount: 500000, remindDays: 1 }],
    });
    assert(created.status === 201, `create land failed ${created.status} ${JSON.stringify(created.json)}`);
    assert(!created.json.accountingError, `opening payment not posted: ${created.json.accountingError}`);
    const landId = created.json.id;

    const deal = await call('GET', `/api/projects/${landId}/deal`);
    assert(deal.status === 200, 'deal snapshot failed');
    assert(deal.json.installments.length === 2, 'expected 2 installments');
    assert(Number(deal.json.project.stillOwed) === 800000, `still owed ${deal.json.project.stillOwed}`);

    const due = deal.json.installments.find((r) => r.dueDate === today);
    const paid = await call('POST', `/api/projects/${landId}/installments/${due.id}/pay`, {
      debitAccountId: landAcc.id,
      creditAccountId: cashAcc.id,
    });
    assert(paid.status === 201, `pay failed ${paid.status} ${JSON.stringify(paid.json)}`);

    const voucher = await Voucher.findByPk(paid.json.voucherId);
    assert(voucher && voucher.type === 'Payment', 'ledger voucher missing');
    assert(Number(voucher.projectId) === Number(landId), 'voucher not tagged to the project');
    const entries = await VoucherEntry.findAll({ where: { voucherId: voucher.id }, raw: true });
    const debits = entries.reduce((s, e) => s + Number(e.debit), 0);
    const credits = entries.reduce((s, e) => s + Number(e.credit), 0);
    assert(debits === 300000 && credits === 300000, `entries not balanced ${debits}/${credits}`);
    assert(entries.some((e) => e.accountId === landAcc.id && Number(e.debit) === 300000), 'land account not debited');
    assert(entries.some((e) => e.accountId === cashAcc.id && Number(e.credit) === 300000), 'cash account not credited');

    const pv = await PaymentVoucher.findByPk(paid.json.paymentVoucherId);
    assert(pv && pv.project === 'ZZ Test Land' && !pv.invoiceBill, 'payment voucher not linked for P&L');

    const fin = await projectFinancials(landId);
    assert(Math.round(fin.cost.total) === 500000, `P&L cost ${fin.cost.total}, expected 500000 (opening 200000 + installment 300000)`);

    const again = await call('POST', `/api/projects/${landId}/installments/${due.id}/pay`, {
      debitAccountId: landAcc.id,
      creditAccountId: cashAcc.id,
    });
    assert(again.status === 400, 'paying a finished installment should be refused');

    const dayBefore = T.addDays(later, -1);
    const reminders = await sendDueReminders(dayBefore);
    assert(reminders.sent >= 1, 'expected a reminder the day before the next seller payment');
    const remindersAgain = await sendDueReminders(dayBefore);
    assert(remindersAgain.sent === 0, 'reminder ran twice for the same date');

    const linked = await call('POST', '/api/projects', {
      dealForm: true,
      name: 'ZZ Test Building',
      category: 'Building',
      location: 'Bashundhara',
      landSource: 'own_land',
      linkedLandId: landId,
      floors: 6,
      parkingNote: 'Ground floor',
      parkingSpaces: 4,
      totalUnits: 12,
      budget: 2000000,
      startDate: today,
      endDate: later,
    });
    assert(linked.status === 201, `building failed ${linked.status} ${JSON.stringify(linked.json)}`);

    const blocked = await call('POST', '/api/projects', {
      dealForm: true,
      name: 'ZZ Second Building',
      category: 'Building',
      landSource: 'own_land',
      linkedLandId: landId,
      floors: 2,
    });
    assert(blocked.status === 400, 'the same land was linked twice');

    const customer = await call('POST', '/api/projects', {
      dealForm: true,
      name: 'ZZ Customer Building',
      category: 'Building',
      landSource: 'customer_land',
      landownerName: 'Rahim',
      floors: 4,
      parkingSpaces: 2,
      totalUnits: 8,
    });
    assert(customer.status === 201, `customer land building failed ${customer.status} ${JSON.stringify(customer.json)}`);
    assert(customer.json.linkedLandId == null, 'customer land should not link a purchase');

    const summary = await call('GET', '/api/projects/tracking/summary');
    assert(summary.status === 200, 'tracking summary failed');
    const landRow = summary.json.projects.find((p) => p.id === landId);
    const buildingRow = summary.json.projects.find((p) => p.id === linked.json.id);
    assert(landRow && buildingRow, 'new projects missing from the list');
    assert(Math.round(buildingRow.invested) === Math.round(buildingRow.cost + landRow.cost), 'building invested should include the land cost');
    assert(landRow.costInBuilding === true, 'land cost should be marked as counted on the building');
    const invested = summary.json.totals.invested;
    const own = summary.json.projects.reduce((s, p) => s + Number(p.cost || 0), 0);
    assert(Math.round(invested) === Math.round(own), `company invested ${invested} double-counted against own costs ${own}`);
    assert(Math.round(summary.json.totals.profitAmount) === 0, 'unsold projects must not count as profit');
    assert(Math.round(summary.json.totals.lossAmount) === 0, 'unsold projects must not count as a loss');
    assert(Math.round(summary.json.totals.unsoldInvestment) === Math.round(landRow.cost), `unsold investment ${summary.json.totals.unsoldInvestment} should be the land cost`);
    assert(landRow.outcome === 'unsold' && Math.round(landRow.profitAmount) === 0, 'unsold land card is not a profit');
    assert(buildingRow.outcome === 'unsold', 'building with no sales is not a loss');

    const sale = await call('POST', '/api/land-sales', {
      projectId: landId,
      whole: false,
      saleArea: 2,
      buyerName: 'Selina',
      salePrice: 900000,
      receivedNow: 100000,
      date: today,
      nextCollectionDate: later,
      debitAccountId: cashAcc.id,
      creditAccountId: salesAcc.id,
    });
    assert(sale.status === 201, `land sale failed ${sale.status} ${JSON.stringify(sale.json)}`);
    assert(!sale.json.accountingError, `sale receipt not posted: ${sale.json.accountingError}`);
    const finAfter = await projectFinancials(landId);
    assert(Math.round(finAfter.revenue.total) === 900000, `revenue ${finAfter.revenue.total}`);
    assert(Math.round(finAfter.revenue.collected) === 100000, `collected ${finAfter.revenue.collected} (receipt must not be added twice)`);
    const receipts = await ReceiptVoucher.findAll({ where: { project: 'ZZ Test Land' }, raw: true });
    assert(receipts.length === 1 && receipts[0].installment.startsWith('land-sale:'), 'receipt voucher missing the land-sale marker');

    const more = await call('POST', `/api/land-sales/${sale.json.id}/receive`, {
      amount: 50000,
      date: today,
      debitAccountId: cashAcc.id,
      creditAccountId: salesAcc.id,
    });
    assert(more.status === 201, `second receipt failed ${more.status} ${JSON.stringify(more.json)}`);
    assert(Math.round(more.json.received) === 150000, `received ${more.json.received}`);

    const sell = await call('GET', '/api/sell/summary');
    assert(sell.status === 200, 'sell summary failed');
    assert(Math.round(sell.json.landValue) >= 900000, 'sell dashboard missed the land sale');
    assert(Math.round(sell.json.landReceived) >= 150000, 'sell dashboard missed the cash received');

    console.log('Land, building, voucher and sell checks passed.');
  } finally {
    server.close();
    const projects = await Project.findAll({ where: { name: { [require('sequelize').Op.like]: 'ZZ %' } } });
    const ids = projects.map((p) => p.id);
    if (ids.length) {
      const sales = await LandSale.findAll({ where: { projectId: ids } });
      const saleIds = sales.map((s) => s.id);
      if (saleIds.length) await LandSaleReceipt.destroy({ where: { landSaleId: saleIds } });
      await LandSale.destroy({ where: { projectId: ids } });
      await LandPurchaseInstallment.destroy({ where: { projectId: ids } });
      await Project.destroy({ where: { id: ids } });
    }
    await PaymentVoucher.destroy({ where: { project: { [require('sequelize').Op.like]: 'ZZ %' } } });
    await ReceiptVoucher.destroy({ where: { project: { [require('sequelize').Op.like]: 'ZZ %' } } });
    const vouchers = await Voucher.findAll({ where: { narration: { [require('sequelize').Op.like]: '%ZZ Test%' } } });
    const voucherIds = vouchers.map((v) => v.id);
    if (voucherIds.length) await VoucherEntry.destroy({ where: { voucherId: voucherIds } });
    if (voucherIds.length) await Voucher.destroy({ where: { id: voucherIds } });
    await Notification.destroy({ where: { type: 'LandPaymentDue', message: { [require('sequelize').Op.like]: '%ZZ Test%' } } });
    await ChartOfAccount.destroy({ where: { id: [landAcc.id, cashAcc.id, salesAcc.id] } });
    await User.destroy({ where: { id: user.id } });
  }
}

main()
  .then(() => sequelize.close())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error(err);
    try { await sequelize.close(); } catch { /* ignore */ }
    process.exit(1);
  });
