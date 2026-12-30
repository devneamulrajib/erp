const router = require('express').Router();
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const { listOrPage, sumColumns } = require('../utils/paginate');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { PassThrough } = require('stream');
const nodemailer = require('nodemailer');
const { Bill, BillLineItem, BillPayment, BillApproval, ChartOfAccount, Project } = require('../models/associations');
const { syncBill, unpost, safeSync } = require('../utils/operationalPosting');
const { buildBillPdf } = require('../utils/billPdf');
const { listCompanyAccountsWithBalances } = require('../utils/companyBankAccounts');
const { prepareBillPayments, attachPaymentAccounts } = require('../utils/billPaymentAccounts');
const { ensureBillPaymentAccountColumn } = require('../utils/ensureBillPaymentAccount');
const {
  cleanBillItems,
  computeBillTotals,
  paymentsExceedBillTotal,
  applyComputedTotals,
} = require('../utils/billTotals');

function generateCode() {
  return 'Bill' + Math.floor(1000000 + Math.random() * 9000000);
}

function cleanItems(items) {
  return cleanBillItems(items);
}

function computeTotals(body, items) {
  const { items: _items, ...totals } = computeBillTotals(body, items);
  return totals;
}

async function serializeBill(bill, { attachAccounts = true } = {}) {
  const plain = typeof bill.get === 'function' ? bill.get({ plain: true }) : { ...bill };
  if (attachAccounts) {
    plain.BillPayments = await attachPaymentAccounts(plain.BillPayments || []);
  }
  return applyComputedTotals(plain, plain.BillLineItems, plain.BillPayments);
}

async function serializeBillList(payload) {
  const opts = { attachAccounts: false };
  if (Array.isArray(payload)) {
    return Promise.all(payload.map((bill) => serializeBill(bill, opts)));
  }
  if (payload && Array.isArray(payload.rows)) {
    return { ...payload, rows: await Promise.all(payload.rows.map((bill) => serializeBill(bill, opts))) };
  }
  return payload;
}

// Keeps the linked PurchaseOrder's payment status in sync whenever a Bill
// created from a PO (see purchaseOrder.js -> generateBillFromOrder) is saved.
// A PO is 'Paid' once its linked bill's due amount hits zero, 'Partial' while
// some (but not all) of it has been paid, and 'Unpaid' otherwise.
async function syncPurchaseOrderPaymentStatus(bill) {
  const { PurchaseOrder } = require('../models/associations');
  const order = await PurchaseOrder.findOne({ where: { convertedToBillId: bill.id } });
  if (!order) return;

  const isPaid = Number(bill.due) <= 0 && Number(bill.grandTotal) > 0;
  const isPartial = !isPaid && Number(bill.paid) > 0;
  const nextStatus = isPaid ? 'Paid' : isPartial ? 'Partial' : 'Unpaid';
  if (order.paymentStatus === nextStatus) return;

  order.paymentStatus = nextStatus;
  order.paidAt = isPaid ? new Date() : null;
  await order.save();

  const notifyAdmin = require('../utils/notify');
  if (isPaid) {
    await notifyAdmin.notifySupplier(
      order.supplierId,
      'PaymentRecorded',
      `Payment recorded for order ${order.code}. Please confirm receipt.`,
      'PurchaseOrder',
      order.id
    );
  } else if (isPartial) {
    await notifyAdmin.notifySupplier(
      order.supplierId,
      'PaymentRecorded',
      `Partial payment of ${Number(bill.paid).toLocaleString()} recorded for order ${order.code}. Remaining due: ${Number(bill.due).toLocaleString()}.`,
      'PurchaseOrder',
      order.id
    );
  }
}

const includeAll = [{ model: BillLineItem }, { model: BillPayment }, { model: BillApproval }];

// ---- File upload (attachments) ----
const uploadDir = path.join(__dirname, '..', 'uploads', 'bills');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

router.post('/upload', auth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
  res.json({ url: `/uploads/bills/${req.file.filename}` });
});

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

// Listed Bank / Cash in Hand accounts with live balances, for Invoice & Payment.
// Inventory users can pay PO bills without access to /bank-accounts.
router.get('/company-accounts', auth, async (req, res) => {
  try {
    await ensureBillPaymentAccountColumn();
    const rows = await listCompanyAccountsWithBalances();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const { from, to, customer, project } = req.query;
    const where = {};
    if (customer) where.customerId = customer;
    if (project) where.projectId = project;
    if (from || to) {
      where.date = {};
      if (from) where.date[Op.gte] = from;
      if (to) where.date[Op.lte] = to;
    }

    const bills = await listOrPage(Bill, {
      where,
      include: [
        { model: ChartOfAccount, attributes: ['name'] },
        { model: Project, attributes: ['name'] },
        { model: BillLineItem }, { model: BillPayment }, { model: BillApproval },
      ],
      order: [['createdAt', 'DESC']],
    }, req.query, { totals: () => sumColumns(Bill, where, ['grandTotal', 'paid', 'due']) });

    res.json(await serializeBillList(bills));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id, {
      include: [
        { model: ChartOfAccount, attributes: ['name'] },
        { model: Project, attributes: ['name'] },
        ...includeAll,
      ],
    });
    if (!bill) return res.status(404).json({ message: 'Not found' });
    res.json(await serializeBill(bill));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- PDF download ----
router.get('/:id/pdf', auth, async (req, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id, {
      include: [
        { model: ChartOfAccount, attributes: ['name'] },
        { model: Project, attributes: ['name'] },
        ...includeAll,
      ],
    });
    if (!bill) return res.status(404).json({ message: 'Not found' });

    const plain = await serializeBill(bill);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice-${bill.code}.pdf"`);
    buildBillPdf(plain, res);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Status update ----
router.patch('/:id/status', auth, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['Draft', 'Sent', 'Paid', 'Partially Paid', 'Unpaid', 'Overdue', 'Cancelled'];
    if (!allowed.includes(status)) return res.status(400).json({ message: 'Invalid status' });

    const bill = await Bill.findByPk(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Not found' });

    bill.status = status;
    await bill.save();
    await safeSync('bill', () => syncBill(bill, { addedBy: req.user?.name }));
    res.json(bill);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Email invoice ----
router.post('/:id/send-email', auth, async (req, res) => {
  try {
    const { to } = req.body;
    if (!to) return res.status(400).json({ message: 'Recipient email is required' });

    const bill = await Bill.findByPk(req.params.id, {
      include: [
        { model: ChartOfAccount, attributes: ['name'] },
        { model: Project, attributes: ['name'] },
        ...includeAll,
      ],
    });
    if (!bill) return res.status(404).json({ message: 'Not found' });

    const plain = await serializeBill(bill);
    const pass = new PassThrough();
    const chunks = [];
    pass.on('data', (c) => chunks.push(c));
    const pdfBuffer = await new Promise((resolve, reject) => {
      pass.on('end', () => resolve(Buffer.concat(chunks)));
      pass.on('error', reject);
      buildBillPdf(plain, pass);
    });

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });

    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      subject: `Invoice ${plain.code} from TRIKON`,
      text: `Please find attached your invoice ${plain.code}.\n\nGrand Total: ${plain.grandTotal}\nDue: ${plain.due}`,
      attachments: [{ filename: `Invoice-${bill.code}.pdf`, content: pdfBuffer }],
    });

    res.json({ sent: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { customer } = req.body;
    if (!customer) return res.status(400).json({ message: 'Customer is required' });

    const items = cleanItems(req.body.items);
    const totals = computeTotals(req.body, items);
    const { derivedStatus, ...totalFields } = totals;

    const bill = await Bill.create({
      code: req.body.code || generateCode(),
      date: req.body.date,
      customerId: req.body.customer,
      ledgerId: req.body.ledger,
      projectId: req.body.project,
      siteId: req.body.site,
      refWoNo: req.body.refWoNo,
      contentBody: req.body.contentBody,
      attachment: req.body.attachment,
      status: req.body.status || derivedStatus,
      ...totalFields,
      addedBy: req.user?.name || 'Admin',
    });

    for (const it of items) {
      await BillLineItem.create({ ...it, billId: bill.id });
    }
    if (Array.isArray(req.body.payments)) {
      const prepared = await prepareBillPayments({
        incoming: req.body.payments,
        existing: [],
        requireCompanyAccount: !!req.body.requireCompanyAccount,
      });
      for (const p of prepared) {
        await BillPayment.create({ ...p, billId: bill.id });
      }
    }
    await BillApproval.create({ name: 'Admin', approved: false, billId: bill.id });
    await syncPurchaseOrderPaymentStatus(bill);
    await safeSync('bill', () => syncBill(bill, { addedBy: req.user?.name }));

    const populated = await Bill.findByPk(bill.id, {
      include: [{ model: ChartOfAccount, attributes: ['name'] }, { model: Project, attributes: ['name'] }, ...includeAll],
    });

    res.status(201).json(await serializeBill(populated));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Not found' });

    // Reject overpayment before anything is changed in the database.
    let preparedPayments;
    if (req.body.payments !== undefined) {
      const preItems = req.body.items !== undefined
        ? cleanItems(req.body.items)
        : await BillLineItem.findAll({ where: { billId: bill.id } });
      const pre = computeTotals(req.body, preItems);
      if (paymentsExceedBillTotal(pre.paid, pre.grandTotal) && !req.body.paymentOverride) {
        return res.status(400).json({
          message: `Total payments (${pre.paid.toLocaleString()}) can't exceed the bill total (${pre.grandTotal.toLocaleString()})`,
        });
      }
      const { PurchaseOrder } = require('../models/associations');
      const { receiptSummaryForPo, poHasReceipts } = require('../utils/grnService');
      const { paymentCapMessage } = require('../utils/grnMath');
      const linkedPo = await PurchaseOrder.findOne({
        where: { convertedToBillId: bill.id },
        include: [{ model: require('../models/associations').PurchaseOrderItem, as: 'items' }],
      });
      if (linkedPo && await poHasReceipts(linkedPo.id)) {
        const summary = await receiptSummaryForPo(linkedPo);
        const capProblem = paymentCapMessage({
          paid: pre.paid,
          payableAmount: summary.payableAmount,
          orderedAmount: summary.orderedAmount,
          override: !!req.body.paymentOverride,
          overrideReason: req.body.paymentOverrideReason,
        });
        if (capProblem) {
          return res.status(400).json({ message: capProblem, needsOverride: !req.body.paymentOverride });
        }
        if (req.body.paymentOverride) {
          bill.paymentOverrideReason = String(req.body.paymentOverrideReason || '').slice(0, 255);
          bill.paymentOverrideBy = req.user?.name || 'Admin';
          bill.paymentOverrideAt = new Date();
        }
      }
      await ensureBillPaymentAccountColumn();
      const existingPayments = await BillPayment.findAll({ where: { billId: bill.id } });
      preparedPayments = await prepareBillPayments({
        incoming: req.body.payments,
        existing: existingPayments,
        requireCompanyAccount: !!req.body.requireCompanyAccount,
      });
    }

    const directFields = {
      date: req.body.date,
      customerId: req.body.customer,
      ledgerId: req.body.ledger,
      projectId: req.body.project,
      siteId: req.body.site,
      refWoNo: req.body.refWoNo,
      contentBody: req.body.contentBody,
      attachment: req.body.attachment,
      status: req.body.status,
      vatIncluded: req.body.vatIncluded,
      vatPercent: req.body.vatPercent,
      aitIncluded: req.body.aitIncluded,
      aitPercent: req.body.aitPercent,
      interestRate: req.body.interestRate,
    };
    Object.keys(directFields).forEach((key) => {
      if (directFields[key] !== undefined) bill[key] = directFields[key];
    });

    let items;
    if (req.body.items !== undefined) {
      items = cleanItems(req.body.items);
      await BillLineItem.destroy({ where: { billId: bill.id } });
      for (const it of items) {
        await BillLineItem.create({ ...it, billId: bill.id });
      }
    } else {
      items = await BillLineItem.findAll({ where: { billId: bill.id } });
    }

    if (req.body.payments !== undefined) {
      await BillPayment.destroy({ where: { billId: bill.id } });
      for (const p of preparedPayments) {
        await BillPayment.create({ ...p, billId: bill.id });
      }
    }

    const totals = computeTotals(req.body, items);
    const { derivedStatus, ...totalFields } = totals;
    Object.assign(bill, totalFields);
    if (req.body.paymentOverride && Number(bill.paid) > Number(bill.grandTotal)) {
      bill.due = 0;
      bill.status = 'Paid';
    } else if (req.body.status === undefined) {
      bill.status = derivedStatus;
    }

    await bill.save();
    await syncPurchaseOrderPaymentStatus(bill);
    if (req.body.payments !== undefined) {
      await syncBill(bill, { addedBy: req.user?.name });
    } else {
      await safeSync('bill', () => syncBill(bill, { addedBy: req.user?.name }));
    }
    const populated = await Bill.findByPk(bill.id, {
      include: [{ model: ChartOfAccount, attributes: ['name'] }, { model: Project, attributes: ['name'] }, ...includeAll],
    });
    res.json(await serializeBill(populated));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await Bill.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    await safeSync('bill', () => unpost('bill', req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;