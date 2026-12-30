const router = require('express').Router();
const auth = require('../middleware/auth');
const sequelize = require('../config/db');
const { Op } = require('sequelize');
const notifyAdmin = require('../utils/notify');
const { listOrPage } = require('../utils/paginate');
const {
  PurchaseOrder, PurchaseOrderItem, PurchaseOrderBoqItem, PurchaseOrderApproval,
  ChartOfAccount, Project, Site, Bill, BillPayment, BillLineItem,
} = require('../models/associations');
const { lineAmount, round2, applyComputedTotals } = require('../utils/billTotals');
const {
  attachReceiptSummaries, receiptSummaryForPo, poHasReceipts, generateBillFromAccepted,
} = require('../utils/grnService');

function generateCode() {
  return 'PO-' + Math.floor(100000 + Math.random() * 900000);
}

function cleanItems(items) {
  return (Array.isArray(items) ? items : []).map((it) => ({
    itemId: it.item || it.itemId || null,
    itemCode: it.itemCode,
    itemName: it.itemName,
    details: it.details,
    unit: it.unit,
    quantity: Number(it.quantity) || 0,
    rate: Number(it.rate) || 0,
    budgetQty: Number(it.budgetQty) || 0,
    purchaseQty: Number(it.purchaseQty) || 0,
    stockQty: Number(it.stockQty) || 0,
    amount: lineAmount({
      quantity: Number(it.purchaseQty) || 0,
      purchaseQty: Number(it.purchaseQty) || 0,
      rate: Number(it.rate) || 0,
    }),
  }));
}

function computeSubtotal(items) {
  return round2(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
}

function overlayBillTotals(bill) {
  if (!bill) return bill;
  const plain = typeof bill.get === 'function' ? bill.get({ plain: true }) : { ...bill };
  if (Array.isArray(plain.BillLineItems) && plain.BillLineItems.length) {
    applyComputedTotals(plain, plain.BillLineItems, plain.BillPayments);
  }
  return plain;
}

function overlayOrderBills(order) {
  if (!order) return order;
  const plain = typeof order.get === 'function' ? order.get({ plain: true }) : { ...order };
  if (Array.isArray(plain.items) && plain.items.length) {
    const subtotal = computeSubtotal(plain.items.map((it) => ({
      amount: lineAmount({
        quantity: it.purchaseQty,
        purchaseQty: it.purchaseQty,
        rate: it.rate,
        amount: it.amount,
      }),
    })));
    plain.subtotal = subtotal;
    plain.grandTotal = subtotal;
  }
  if (plain.bill) plain.bill = overlayBillTotals(plain.bill);
  return plain;
}

function overlayOrderList(payload) {
  if (Array.isArray(payload)) return payload.map(overlayOrderBills);
  if (payload && Array.isArray(payload.rows)) {
    return { ...payload, rows: payload.rows.map(overlayOrderBills) };
  }
  return overlayOrderBills(payload);
}

const includes = [
  { model: PurchaseOrderItem, as: 'items' },
  { model: PurchaseOrderBoqItem, as: 'boqItems' },
  { model: PurchaseOrderApproval, as: 'approvals' },
  { model: ChartOfAccount, as: 'supplier', attributes: ['id', 'name'] },
  { model: Project, as: 'project', attributes: ['id', 'name'] },
  { model: Site, as: 'site', attributes: ['id', 'name'] },
  {
    model: Bill,
    as: 'bill',
    attributes: ['id', 'code', 'subtotal', 'grandTotal', 'paid', 'due', 'status', 'vatIncluded', 'vatPercent', 'aitIncluded', 'aitPercent', 'interestRate'],
    include: [
      { model: BillPayment, attributes: ['id', 'paymentMethod', 'amount', 'date'] },
      { model: BillLineItem, attributes: ['id', 'itemName', 'quantity', 'rate', 'amount'] },
    ],
  },
];

// Summary cards of the PO list over the whole filtered set. One light query
// (no line items), same rules as the client's billDue()/paymentState().
async function purchaseOrderTotals(where) {
  const list = await PurchaseOrder.findAll({
    where,
    attributes: ['id', 'deliveryStatus', 'deliveryConfirmedAt', 'paymentStatus'],
    include: [{
      model: Bill,
      as: 'bill',
      attributes: ['id', 'grandTotal', 'paid', 'due', 'vatIncluded', 'vatPercent', 'aitIncluded', 'aitPercent', 'interestRate'],
      include: [
        { model: BillLineItem, attributes: ['quantity', 'rate', 'amount'] },
        { model: BillPayment, attributes: ['amount'] },
      ],
    }],
  });
  const n = (v) => Number(v) || 0;
  const billDue = (b) => {
    if (!b) return 0;
    const plain = overlayBillTotals(b);
    return Math.max(plain.due !== undefined && plain.due !== null ? n(plain.due) : n(plain.grandTotal) - n(plain.paid), 0);
  };
  const paid = (o) => {
    const b = o.bill;
    if (!b) return (o.paymentStatus || 'Unpaid') === 'Paid';
    const plain = overlayBillTotals(b);
    return n(plain.grandTotal) > 0 && billDue(b) <= 0;
  };
  let pendingConfirm = 0; let notFullyPaid = 0; let spent = 0; let due = 0;
  for (const o of list) {
    if (o.deliveryStatus === 'Delivered' && !o.deliveryConfirmedAt) pendingConfirm += 1;
    if (!paid(o)) notFullyPaid += 1;
    spent += n(o.bill && overlayBillTotals(o.bill).paid);
    due += billDue(o.bill);
  }
  return { pendingConfirm, notFullyPaid, spent, due };
}

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

router.get('/', auth, async (req, res) => {
  try {
    const { from, to, supplier, project, titleOfWork } = req.query;
    const where = {};
    if (supplier) where.supplierId = supplier;
    if (project) where.projectId = project;
    if (titleOfWork) where.titleOfWork = titleOfWork;
    if (from || to) {
      where.date = {};
      if (from) where.date[Op.gte] = from;
      if (to) where.date[Op.lte] = to;
    }

    const orders = await listOrPage(PurchaseOrder, {
      where,
      include: includes,
      order: [['createdAt', 'DESC']],
    }, req.query, { totals: () => purchaseOrderTotals(where) });

    const listed = overlayOrderList(orders);
    if (Array.isArray(listed)) {
      return res.json(await attachReceiptSummaries(listed));
    }
    if (listed && Array.isArray(listed.rows)) {
      listed.rows = await attachReceiptSummaries(listed.rows);
      return res.json(listed);
    }
    res.json(listed);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const order = await PurchaseOrder.findByPk(req.params.id, { include: includes });
    if (!order) return res.status(404).json({ message: 'Not found' });
    const plain = overlayOrderBills(order);
    const [withSummary] = await attachReceiptSummaries([plain]);
    res.json(withSummary);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      code, date, supplier, project, titleOfWork, task,
      site, category, reference, boqItems, items, attachment,
    } = req.body;

    if (!supplier) {
      await t.rollback();
      return res.status(400).json({ message: 'Supplier is required' });
    }

    const orderItems = cleanItems(items);
    const subtotal = computeSubtotal(orderItems);

    const order = await PurchaseOrder.create({
      code: code || generateCode(),
      date, supplierId: supplier, projectId: project || null,
      titleOfWork, task, siteId: site === undefined ? undefined : (site || null), categoryId: category || null, reference,
      subtotal,
      grandTotal: subtotal,
      attachment,
      addedBy: req.user?.name || 'Admin',
    }, { transaction: t });

    if (orderItems.length) {
      await PurchaseOrderItem.bulkCreate(
        orderItems.map((it) => ({ ...it, purchaseOrderId: order.id })),
        { transaction: t },
      );
    }

    const boqRows = (Array.isArray(boqItems) ? boqItems : []).map((label) => ({
      purchaseOrderId: order.id,
      label,
    }));
    if (boqRows.length) await PurchaseOrderBoqItem.bulkCreate(boqRows, { transaction: t });

    await PurchaseOrderApproval.create(
      { purchaseOrderId: order.id, name: 'Admin', approved: false },
      { transaction: t },
    );

    await t.commit();

    const populated = await PurchaseOrder.findByPk(order.id, { include: includes });
    res.status(201).json(overlayOrderBills(populated));
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const order = await PurchaseOrder.findByPk(req.params.id, { transaction: t });
    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: 'Not found' });
    }

    const fieldMap = {
      date: 'date', titleOfWork: 'titleOfWork', task: 'task', reference: 'reference',
      attachment: 'attachment',
      supplier: 'supplierId', project: 'projectId', site: 'siteId', category: 'categoryId',
    };
    Object.entries(fieldMap).forEach(([bodyKey, col]) => {
      if (req.body[bodyKey] !== undefined) order[col] = req.body[bodyKey];
    });

    if (req.body.items !== undefined) {
      const orderItems = cleanItems(req.body.items);
      order.subtotal = computeSubtotal(orderItems);
      order.grandTotal = order.subtotal;
      await PurchaseOrderItem.destroy({ where: { purchaseOrderId: order.id }, transaction: t });
      if (orderItems.length) {
        await PurchaseOrderItem.bulkCreate(
          orderItems.map((it) => ({ ...it, purchaseOrderId: order.id })),
          { transaction: t },
        );
      }
    }

    if (req.body.boqItems !== undefined) {
      await PurchaseOrderBoqItem.destroy({ where: { purchaseOrderId: order.id }, transaction: t });
      const boqRows = (Array.isArray(req.body.boqItems) ? req.body.boqItems : [])
        .map((label) => ({ purchaseOrderId: order.id, label }));
      if (boqRows.length) await PurchaseOrderBoqItem.bulkCreate(boqRows, { transaction: t });
    }

    await order.save({ transaction: t });
    await t.commit();

    const populated = await PurchaseOrder.findByPk(order.id, { include: includes });
    res.json(overlayOrderBills(populated));
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await PurchaseOrder.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/status', auth, async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['Submitted', 'Under Review', 'Approved', 'Sent to Supplier', 'Acknowledged', 'Fulfilled', 'Cancelled'];
    if (!allowed.includes(status)) return res.status(400).json({ message: 'Invalid status' });
    const order = await PurchaseOrder.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: 'Not found' });
    order.status = status;
    await order.save();
    res.json(order);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Shared: build a supplier Bill (acts as the invoice) from a PO's confirmed items.
async function generateBillFromOrder(order, addedByName) {
  const { Bill, BillLineItem, BillApproval } = require('../models/associations');

  const items = (order.items || []).map((it) => {
    const quantity = Number(it.purchaseQty) || 0;
    const rate = Number(it.rate) || 0;
    return {
      itemName: it.itemName,
      description: it.details,
      unit: it.unit,
      quantity,
      rate,
      amount: lineAmount({ quantity, rate }),
    };
  });
  const subtotal = computeSubtotal(items);

  const bill = await Bill.create({
    code: 'Bill' + Math.floor(1000000 + Math.random() * 9000000),
    date: new Date().toISOString().slice(0, 10),
    customerId: order.supplierId,
    projectId: order.projectId,
    siteId: order.siteId,
    refWoNo: order.code,
    contentBody: `Supplier bill for Purchase Order ${order.code}`,
    attachment: order.invoiceFile || null,
    status: 'Unpaid',
    subtotal,
    grandTotal: subtotal,
    paid: 0,
    due: subtotal,
    addedBy: addedByName || 'Admin',
  });

  items.forEach((it) => { it.billId = bill.id; });
  if (items.length) await BillLineItem.bulkCreate(items);
  await BillApproval.create({ name: 'Admin', approved: false, billId: bill.id });

  order.convertedToBillId = bill.id;
  await order.save();

  return bill;
}

// Admin confirms delivery once the supplier has marked the order Delivered.
// Auto-generates the supplier's invoice (Bill) and notifies the supplier.
router.patch('/:id/confirm-delivery', auth, async (req, res) => {
  try {
    const order = await PurchaseOrder.findByPk(req.params.id, { include: includes });
    if (!order) return res.status(404).json({ message: 'Not found' });
    if (order.deliveryStatus !== 'Delivered') {
      return res.status(400).json({ message: 'Order has not been marked Delivered by the supplier yet' });
    }
    if (order.deliveryConfirmedAt) {
      return res.status(400).json({ message: 'Delivery has already been confirmed' });
    }

    order.deliveryConfirmedAt = new Date();
    await order.save();

    let bill = null;
    if (await poHasReceipts(order.id)) {
      const summary = await receiptSummaryForPo(order);
      if (summary.approvedCount) {
        bill = await generateBillFromAccepted(order, summary, req.user?.name || 'Admin');
      }
    } else if (!order.convertedToBillId) {
      bill = await generateBillFromOrder(order, req.user?.name || 'Admin');
    }

    await notifyAdmin.notifySupplier(
      order.supplierId,
      'DeliveryConfirmed',
      `Delivery confirmed for order ${order.code}. An invoice has been generated.`,
      'PurchaseOrder',
      order.id
    );

    const populated = await PurchaseOrder.findByPk(order.id, { include: includes });
    res.json({ purchaseOrder: overlayOrderBills(populated), bill });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Manual fallback if confirm-delivery was skipped for some reason.
router.post('/:id/create-bill', auth, async (req, res) => {
  try {
    const order = await PurchaseOrder.findByPk(req.params.id, { include: includes });
    if (!order) return res.status(404).json({ message: 'Not found' });
    if (order.convertedToBillId) {
      return res.status(400).json({ message: 'A bill has already been created for this order' });
    }
    let bill;
    if (await poHasReceipts(order.id)) {
      const summary = await receiptSummaryForPo(order);
      if (!summary.approvedCount) {
        return res.status(400).json({ message: 'Approve the goods receipt before creating a supplier bill' });
      }
      bill = await generateBillFromAccepted(order, summary, req.user?.name || 'Admin');
    } else {
      bill = await generateBillFromOrder(order, req.user?.name || 'Admin');
    }
    const populated = await PurchaseOrder.findByPk(order.id, { include: includes });
    const [withSummary] = await attachReceiptSummaries([overlayOrderBills(populated)]);
    res.status(201).json({ bill, purchaseOrder: withSummary });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;