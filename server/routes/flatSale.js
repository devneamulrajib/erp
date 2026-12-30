const router = require('express').Router();
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const { buildMoneyReceiptPdf, receiptNoFor } = require('../utils/moneyReceiptPdf');
const {
  FlatSale, FlatSaleInstallment, FlatSaleInstallmentPayment,
  Flat, Project, Site, ChartOfAccount, Customer,
} = require('../models/associations');
const CrmClient = require('../models/CrmClient');
const { syncFlatSale, unpost } = require('../utils/operationalPosting');
const {
  isFlatAvailable,
  recomputeFlatSalePaid,
  shouldMarkSold,
} = require('../utils/saleSafety');
const { listCompanyAccountsWithBalances } = require('../utils/companyBankAccounts');
const {
  prepareSaleReceipt,
  attachSalePaymentAccounts,
  accountNameMap,
} = require('../utils/salePaymentAccounts');
const { ensureSalePaymentAccountColumns } = require('../utils/ensureSalePaymentAccount');
const { attachFlatSaleCustomers } = require('../utils/flatSaleCustomer');

async function markSoldIfPaid(sale) {
  if (!shouldMarkSold(sale.due)) return;
  sale.status = 'Sold';
  await sale.save();
  if (sale.flatId) {
    await Flat.update({ status: 'Sold' }, { where: { id: sale.flatId } });
  }
}

function generateCode() {
  return 'Sale' + Math.floor(1000000 + Math.random() * 9000000);
}

const includeAll = [
  { model: Project, attributes: ['name'] },
  { model: Site, attributes: ['name'] },
  { model: Flat },
  { model: Customer, as: 'customer', attributes: ['id', 'code', 'name', 'mobile', 'email', 'address'] },
  { model: ChartOfAccount, attributes: ['id', 'name', 'code', 'mobile'] },
  { model: FlatSaleInstallment, include: [{ model: FlatSaleInstallmentPayment }] },
];

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

// Listed Bank / Cash in Hand accounts with live balances. Inventory users
// recording a sale cannot call /bank-accounts (accounts-only).
router.get('/company-accounts', auth, async (req, res) => {
  try {
    await ensureSalePaymentAccountColumns();
    const rows = await listCompanyAccountsWithBalances();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const { from, to, salesBy, project, customer } = req.query;
    const where = {};
    if (project) where.projectId = project;
    if (customer) where.customerId = customer;
    if (salesBy) where.salesBy = salesBy;
    if (from || to) {
      where.date = {};
      if (from) where.date[Op.gte] = from;
      if (to) where.date[Op.lte] = to;
    }

    const sales = await FlatSale.findAll({
      where,
      include: [
        { model: Project, attributes: ['name'] },
        { model: Site, attributes: ['name'] },
        { model: Flat, attributes: ['flatLandNo'] },
        { model: Customer, as: 'customer', attributes: ['id', 'name', 'code', 'mobile'] },
        { model: ChartOfAccount, attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
    });

    const withCustomers = await attachFlatSaleCustomers(sales);
    const names = await accountNameMap(withCustomers.map((sale) => sale.bankAccountId));
    res.json(withCustomers.map((sale) => ({
      ...sale,
      accountName: sale.bankAccountId ? (names[sale.bankAccountId] || null) : null,
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Must stay ABOVE GET /:id
router.get('/installment-report', auth, async (req, res) => {
  try {
    const { from, to, salesBy, project } = req.query;
    const where = {};
    if (project) where.projectId = project;
    if (salesBy) where.salesBy = salesBy;

    const sales = await FlatSale.findAll({
      where,
      include: [
        { model: Project, attributes: ['name'] },
        { model: Flat, attributes: ['flatLandNo'] },
        { model: Customer, as: 'customer', attributes: ['id', 'name'] },
        { model: ChartOfAccount, attributes: ['id', 'name'] },
        { model: FlatSaleInstallment, include: [{ model: FlatSaleInstallmentPayment }] },
      ],
    });

    const paymentIds = [];
    sales.forEach((sale) => {
      (sale.FlatSaleInstallments || []).forEach((inst) => {
        (inst.FlatSaleInstallmentPayments || []).forEach((payment) => paymentIds.push(payment.bankAccountId));
      });
    });
    const names = await accountNameMap(paymentIds);
    const salesWithCustomers = await attachFlatSaleCustomers(sales);

    const rows = [];
    salesWithCustomers.forEach((sale) => {
      (sale.FlatSaleInstallments || []).forEach((inst) => {
        if (from && inst.date && inst.date < from) return;
        if (to && inst.date && inst.date > to) return;
        const payments = [...(inst.FlatSaleInstallmentPayments || [])].sort((a, b) => Number(b.id) - Number(a.id));
        const latest = payments[0] || null;
        rows.push({
          saleId: sale.id,
          installmentId: inst.id,
          project: sale.Project,
          flat: sale.Flat,
          customerName: sale.customerName || sale.customer?.name || sale.Customer?.name || '-',
          totalValue: sale.grandTotal,
          paid: sale.paid,
          due: sale.due,
          installmentDate: inst.date,
          installmentAmount: inst.amount,
          recovered: inst.recovered || 0,
          installmentDue: (inst.amount || 0) - (inst.recovered || 0),
          salesBy: sale.salesBy,
          lastPaymentMethod: latest?.method || null,
          lastAccountName: latest?.bankAccountId ? (names[latest.bankAccountId] || null) : null,
          payments: payments.map((payment) => ({
            id: payment.id,
            date: payment.date,
            amount: payment.amount,
            method: payment.method,
            receiptNo: payment.receiptNo,
            bankAccountId: payment.bankAccountId,
            accountName: payment.bankAccountId ? (names[payment.bankAccountId] || null) : null,
          })),
        });
      });
    });

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:saleId/installments/:installmentId/pay', auth, async (req, res) => {
  try {
    const { saleId, installmentId } = req.params;
    const { amount, method, receiptNo, comment, bankAccountId, chequeDate, paymentMethod } = req.body;
    const prepared = await prepareSaleReceipt({
      paymentMethod: paymentMethod || method,
      method,
      bankAccountId,
      amount,
      receiptNo,
      chequeReceiptNo: receiptNo,
      chequeDate,
      requireAccount: true,
    });

    const sale = await FlatSale.findByPk(saleId);
    if (!sale) return res.status(404).json({ message: 'Sale not found' });

    const installment = await FlatSaleInstallment.findOne({ where: { id: installmentId, flatSaleId: sale.id } });
    if (!installment) return res.status(404).json({ message: 'Installment not found' });

    installment.recovered = (installment.recovered || 0) + prepared.amount;
    await FlatSaleInstallmentPayment.create({
      amount: prepared.amount,
      method: prepared.paymentMethod,
      receiptNo: prepared.receiptNo,
      chequeDate: prepared.chequeDate,
      bankAccountId: prepared.bankAccountId,
      comment,
      date: new Date(),
      installmentId: installment.id,
      receivedBy: req.user?.name || null,
    });
    if (installment.recovered >= installment.amount) installment.paid = true;
    await installment.save();

    sale.paid = (Number(sale.paid) || 0) + prepared.amount;
    sale.due = Math.max(0, (Number(sale.grandTotal) || 0) - (Number(sale.paid) || 0));
    await sale.save();
    await markSoldIfPaid(sale);
    await syncFlatSale(sale, { addedBy: req.user?.name });

    const populated = await FlatSale.findByPk(sale.id, { include: includeAll });
    res.json(await attachFlatSaleCustomers(await attachSalePaymentAccounts(populated)));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Money receipt PDF for one installment collection. Without ?paymentId the
// latest payment on that installment is used. Must stay ABOVE GET /:id.
router.get('/:saleId/installments/:installmentId/receipt', auth, async (req, res) => {
  try {
    const { saleId, installmentId } = req.params;
    const sale = await FlatSale.findByPk(saleId, {
      include: [
        { model: Project, attributes: ['name'] },
        { model: Flat, attributes: ['flatLandNo'] },
        { model: Customer, as: 'customer', attributes: ['id', 'name'] },
        { model: ChartOfAccount, attributes: ['id', 'name'] },
        { model: FlatSaleInstallment, attributes: ['id', 'date', 'type', 'amount', 'recovered'] },
      ],
    });
    if (!sale) return res.status(404).json({ message: 'Sale not found' });

    const installments = [...(sale.FlatSaleInstallments || [])].sort((a, b) => a.id - b.id);
    const index = installments.findIndex((i) => String(i.id) === String(installmentId));
    if (index === -1) return res.status(404).json({ message: 'Installment not found' });
    const installment = installments[index];

    const where = { installmentId: installment.id };
    if (req.query.paymentId) where.id = req.query.paymentId;
    const payment = await FlatSaleInstallmentPayment.findOne({ where, order: [['id', 'DESC']] });
    if (!payment) return res.status(404).json({ message: 'No payment has been collected on this installment yet' });

    const paymentJson = payment.toJSON();
    if (paymentJson.bankAccountId) {
      const names = await accountNameMap([paymentJson.bankAccountId]);
      paymentJson.accountName = names[paymentJson.bankAccountId] || null;
    }

    const fileName = `Money-Receipt-${receiptNoFor(payment)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename="${fileName}"`);
    const saleJson = await attachFlatSaleCustomers(sale);
    buildMoneyReceiptPdf({
      payment: paymentJson,
      installment: installment.toJSON(),
      installmentNo: index + 1,
      installmentCount: installments.length,
      sale: saleJson,
      buyer: saleJson.customerName || saleJson.customer?.name,
      project: sale.Project?.name,
      unit: sale.Flat?.flatLandNo,
      receivedBy: payment.receivedBy || sale.collectionOfficer || '',
    }, res);
  } catch (err) {
    if (res.headersSent) return res.end();
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const sale = await FlatSale.findByPk(req.params.id, { include: includeAll });
    if (!sale) return res.status(404).json({ message: 'Not found' });
    res.json(await attachFlatSaleCustomers(await attachSalePaymentAccounts(sale)));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const {
      code, date, bookingNo, project, site, flat, customer,
      collectionOfficer, salesBy, ledger, attachment,
      rate, parking, utilityCharge, otherCost, discount,
      bookingMoney, paymentMethod, chequeReceiptNo, chequeDate, bankAccountId, installments,
    } = req.body;

    if (!project || !flat || !customer) {
      return res.status(400).json({ message: 'Project, Flat/Land and Customer are required' });
    }

    let crmClientId = null;
    if (req.body.crmClientId) {
      const crmClient = await CrmClient.findByPk(req.body.crmClientId, { attributes: ['id'] });
      if (!crmClient) return res.status(400).json({ message: 'That CRM client was not found' });
      crmClientId = crmClient.id;
    }

    const flatDoc = await Flat.findByPk(flat);
    if (!flatDoc) {
      return res.status(400).json({ message: 'That flat/unit was not found' });
    }
    if (!isFlatAvailable(flatDoc)) {
      return res.status(409).json({ message: 'This flat/unit is not available and cannot be sold again' });
    }
    try {
      await require('../utils/projectMilestones').assertSellingOpen(flatDoc.projectId || project);
    } catch (err) {
      return res.status(err.status || 409).json({ message: err.message });
    }
    const size = flatDoc.size;

    const numRate = Number(rate) || 0;
    const numParking = Number(parking) || 0;
    const numUtility = Number(utilityCharge) || 0;
    const numOther = Number(otherCost) || 0;
    const numDiscount = Number(discount) || 0;

    const subtotal = numRate * size;
    const grandTotal = subtotal + numParking + numUtility + numOther - numDiscount;
    const numBooking = Number(bookingMoney) || 0;
    const due = grandTotal - numBooking;
    const receipt = await prepareSaleReceipt({
      paymentMethod,
      bankAccountId,
      amount: numBooking,
      chequeReceiptNo,
      chequeDate,
      requireAccount: numBooking > 0,
    });

    const sale = await FlatSale.create({
      code: code || generateCode(),
      date, bookingNo,
      projectId: project,
      siteId: site,
      flatId: flat,
      customerId: customer,
      crmClientId,
      collectionOfficer, salesBy,
      ledger: ledger || 'Flat Sales',
      attachment,
      size,
      rate: numRate, parking: numParking, utilityCharge: numUtility,
      otherCost: numOther, discount: numDiscount,
      subtotal, grandTotal,
      bookingMoney: numBooking,
      paymentMethod: receipt.paymentMethod,
      chequeReceiptNo: receipt.chequeReceiptNo,
      chequeDate: receipt.chequeDate,
      bankAccountId: receipt.bankAccountId,
      paid: numBooking,
      due: Math.max(0, due),
      status: shouldMarkSold(due) ? 'Sold' : 'Booked',
    });

    if (Array.isArray(installments)) {
      for (const inst of installments) {
        await FlatSaleInstallment.create({ ...inst, flatSaleId: sale.id });
      }
    }
    await syncFlatSale(sale, { addedBy: req.user?.name });

    flatDoc.status = shouldMarkSold(due) ? 'Sold' : 'Booked';
    await flatDoc.save();

    const populated = await FlatSale.findByPk(sale.id, { include: includeAll });
    res.status(201).json(await attachFlatSaleCustomers(await attachSalePaymentAccounts(populated)));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const sale = await FlatSale.findByPk(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Not found' });
    const previousFlatId = sale.flatId;

    if (req.body.flat !== undefined && String(req.body.flat) !== String(sale.flatId)) {
      const nextFlat = await Flat.findByPk(req.body.flat);
      if (!nextFlat) return res.status(400).json({ message: 'That flat/unit was not found' });
      if (!isFlatAvailable(nextFlat)) {
        return res.status(409).json({ message: 'This flat/unit is not available and cannot be sold again' });
      }
    }

    if (req.body.crmClientId !== undefined) {
      if (!req.body.crmClientId) sale.crmClientId = null;
      else {
        const crmClient = await CrmClient.findByPk(req.body.crmClientId, { attributes: ['id'] });
        if (!crmClient) return res.status(400).json({ message: 'That CRM client was not found' });
        sale.crmClientId = crmClient.id;
      }
    }

    const map = { project: 'projectId', site: 'siteId', flat: 'flatId', customer: 'customerId' };
    const fields = [
      'date', 'bookingNo', 'project', 'site', 'flat', 'customer',
      'collectionOfficer', 'salesBy', 'ledger', 'attachment', 'size',
      'rate', 'parking', 'utilityCharge', 'otherCost', 'discount',
      'bookingMoney', 'paymentMethod', 'chequeReceiptNo', 'chequeDate', 'bankAccountId',
    ];
    fields.forEach((key) => {
      if (req.body[key] !== undefined) {
        const target = map[key] || key;
        sale[target] = req.body[key];
      }
    });

    if (req.body.installments !== undefined) {
      await FlatSaleInstallment.destroy({ where: { flatSaleId: sale.id } });
      for (const inst of req.body.installments) {
        await FlatSaleInstallment.create({ ...inst, flatSaleId: sale.id });
      }
    }

    sale.subtotal = (Number(sale.rate) || 0) * (Number(sale.size) || 0);
    sale.grandTotal = sale.subtotal + (Number(sale.parking) || 0) + (Number(sale.utilityCharge) || 0)
      + (Number(sale.otherCost) || 0) - (Number(sale.discount) || 0);

    const installments = await FlatSaleInstallment.findAll({ where: { flatSaleId: sale.id } });
    const totals = recomputeFlatSalePaid({
      bookingMoney: sale.bookingMoney,
      installments,
      grandTotal: sale.grandTotal,
    });
    sale.paid = totals.paid;
    sale.due = totals.due;

    const receipt = await prepareSaleReceipt({
      paymentMethod: sale.paymentMethod,
      bankAccountId: sale.bankAccountId,
      amount: sale.bookingMoney,
      chequeReceiptNo: sale.chequeReceiptNo,
      chequeDate: sale.chequeDate,
      requireAccount: Number(sale.bookingMoney) > 0,
    });
    sale.paymentMethod = receipt.paymentMethod;
    sale.bankAccountId = receipt.bankAccountId;
    sale.chequeReceiptNo = receipt.chequeReceiptNo;
    sale.chequeDate = receipt.chequeDate;

    await sale.save();
    if (previousFlatId && String(previousFlatId) !== String(sale.flatId)) {
      await Flat.update({ status: 'Available' }, { where: { id: previousFlatId } });
      if (sale.flatId) {
        await Flat.update(
          { status: shouldMarkSold(sale.due) ? 'Sold' : 'Booked' },
          { where: { id: sale.flatId } },
        );
      }
    }
    await markSoldIfPaid(sale);
    await syncFlatSale(sale, { addedBy: req.user?.name });
    const populated = await FlatSale.findByPk(sale.id, { include: includeAll });
    res.json(await attachFlatSaleCustomers(await attachSalePaymentAccounts(populated)));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const sale = await FlatSale.findByPk(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Not found' });

    const flatId = sale.flatId;
    await unpost('flatSale', sale.id);
    await sale.destroy();

    if (flatId) {
      await Flat.update({ status: 'Available' }, { where: { id: flatId } });
    }

    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;