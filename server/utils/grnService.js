const { Op } = require('sequelize');
const {
  PurchaseOrder, PurchaseOrderItem, GoodsReceipt, GoodsReceiptItem,
  SiteManagerAssignment, Bill, BillLineItem, BillApproval,
} = require('../models/associations');
const { lineAmount, round2 } = require('./billTotals');
const { summarizePoReceipts, orderedQty } = require('./grnMath');

const receiptInclude = [
  { model: GoodsReceiptItem, as: 'items' },
];

async function loadAssignments(siteManagerId) {
  return SiteManagerAssignment.findAll({ where: { siteManagerId } });
}

function poMatchesAssignments(po, assignments) {
  if (!po || !assignments?.length) return false;
  return assignments.some((row) => {
    if (Number(row.projectId) !== Number(po.projectId)) return false;
    if (!row.siteId) return true;
    if (!po.siteId) return true;
    return Number(row.siteId) === Number(po.siteId);
  });
}

async function loadPoReceipts(purchaseOrderId) {
  return GoodsReceipt.findAll({
    where: { purchaseOrderId },
    include: receiptInclude,
    order: [['createdAt', 'ASC']],
  });
}

async function receiptSummaryForPo(order) {
  const items = order.items || await PurchaseOrderItem.findAll({ where: { purchaseOrderId: order.id } });
  const receipts = await loadPoReceipts(order.id);
  const plainReceipts = receipts.map((r) => {
    const plain = r.get({ plain: true });
    plain.items = plain.items || [];
    return plain;
  });
  return summarizePoReceipts({ items, receipts: plainReceipts });
}

async function attachReceiptSummaries(orders) {
  const list = Array.isArray(orders) ? orders : [];
  const ids = list.map((o) => o.id).filter(Boolean);
  if (!ids.length) return list;
  const receipts = await GoodsReceipt.findAll({
    where: { purchaseOrderId: { [Op.in]: ids } },
    include: receiptInclude,
  });
  const byPo = {};
  receipts.forEach((r) => {
    const plain = r.get({ plain: true });
    byPo[plain.purchaseOrderId] = byPo[plain.purchaseOrderId] || [];
    byPo[plain.purchaseOrderId].push(plain);
  });
  return list.map((order) => {
    const plain = typeof order.get === 'function' ? order.get({ plain: true }) : { ...order };
    plain.receiptSummary = summarizePoReceipts({
      items: plain.items || [],
      receipts: byPo[plain.id] || [],
    });
    return plain;
  });
}

function nextCode(prefix) {
  return `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
}

async function generateBillFromAccepted(order, summary, addedByName) {
  const items = (summary.lines || [])
    .filter((line) => line.accepted > 0)
    .map((line) => ({
      itemName: line.itemName,
      description: '',
      unit: line.unit,
      quantity: line.accepted,
      rate: line.rate,
      amount: lineAmount({ quantity: line.accepted, rate: line.rate }),
    }));
  const subtotal = round2(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));

  let bill = order.convertedToBillId ? await Bill.findByPk(order.convertedToBillId) : null;
  if (!bill) {
    bill = await Bill.create({
      code: 'Bill' + Math.floor(1000000 + Math.random() * 9000000),
      date: new Date().toISOString().slice(0, 10),
      customerId: order.supplierId,
      projectId: order.projectId,
      siteId: order.siteId,
      refWoNo: order.code,
      contentBody: `Supplier bill for Purchase Order ${order.code} (accepted received qty)`,
      attachment: order.invoiceFile || null,
      status: 'Unpaid',
      subtotal,
      grandTotal: subtotal,
      paid: 0,
      due: subtotal,
      addedBy: addedByName || 'Admin',
    });
    await BillApproval.create({ name: 'Admin', approved: false, billId: bill.id });
    order.convertedToBillId = bill.id;
  } else {
    await BillLineItem.destroy({ where: { billId: bill.id } });
    const paid = Number(bill.paid) || 0;
    bill.subtotal = subtotal;
    bill.grandTotal = subtotal;
    bill.due = round2(Math.max(0, subtotal - paid));
    bill.status = bill.due <= 0 && subtotal > 0 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Unpaid';
    bill.contentBody = `Supplier bill for Purchase Order ${order.code} (accepted received qty)`;
    await bill.save();
  }

  items.forEach((it) => { it.billId = bill.id; });
  if (items.length) await BillLineItem.bulkCreate(items);

  if (!order.deliveryConfirmedAt) order.deliveryConfirmedAt = new Date();
  order.deliveryStatus = 'Delivered';
  if (summary.shortQty <= 0 && summary.pendingCount === 0) order.status = 'Fulfilled';
  await order.save();
  return bill;
}

async function applyApprovedReceipt(receipt, adminName) {
  const order = await PurchaseOrder.findByPk(receipt.purchaseOrderId, {
    include: [{ model: PurchaseOrderItem, as: 'items' }],
  });
  if (!order) throw new Error('Purchase order not found');
  const summary = await receiptSummaryForPo(order);
  const bill = await generateBillFromAccepted(order, summary, adminName);
  try {
    const { syncBill, safeSync } = require('./operationalPosting');
    await safeSync('bill', () => syncBill(bill, { addedBy: adminName }));
  } catch (err) {
    console.error('GRN bill ledger sync failed:', err.message);
  }
  return { order, summary, bill };
}

async function poHasReceipts(purchaseOrderId) {
  const n = await GoodsReceipt.count({ where: { purchaseOrderId } });
  return n > 0;
}

module.exports = {
  loadAssignments,
  poMatchesAssignments,
  loadPoReceipts,
  receiptSummaryForPo,
  attachReceiptSummaries,
  nextCode,
  generateBillFromAccepted,
  applyApprovedReceipt,
  poHasReceipts,
  orderedQty,
};
