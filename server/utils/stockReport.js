// Shared inventory stock figures used by GET /purchase/stock-report/* and
// GET /purchase/stock/:itemId. In this ERP, goods often arrive through a
// delivered purchase order (and its bill), not only through Purchase bills.
// Company-wide stock is inward (purchases + received POs) minus usage.
// Transfers move qty between projects and only affect a project-filtered view.

function ymd(d) {
  if (!d) return '';
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${x.getFullYear()}-${m}-${day}`;
}

function inRange(d, from, to) {
  const v = ymd(d);
  if (!v) return !from && !to;
  if (from && v < from) return false;
  if (to && v > to) return false;
  return true;
}

function beforeFrom(d, from) {
  const v = ymd(d);
  return Boolean(from && v && v < from);
}

const { poReceived } = require('./saleSafety');

function orderedQty(it) {
  const a = Number(it.purchaseQty);
  if (Number.isFinite(a) && a) return a;
  return Number(it.quantity) || 0;
}

function rateOf(it, fallback = 0) {
  const r = Number(it.rate);
  if (Number.isFinite(r) && r) return r;
  return Number(fallback) || 0;
}

async function loadStockSources() {
  const {
    Item, Category, Purchase, PurchaseItem,
    PurchaseOrder, PurchaseOrderItem,
    MaterialUsage, MaterialUsageItem,
    StockTransfer, StockTransferItem,
    GoodsReceipt, GoodsReceiptItem,
  } = require('../models/associations');

  const [items, purchases, purchaseItems, orders, orderItems, usages, usageItems, transfers, transferItems, receipts, receiptItems] = await Promise.all([
    Item.findAll({
      include: [{ model: Category, attributes: ['id', 'name'], required: false }],
    }),
    Purchase.findAll({ raw: true }),
    PurchaseItem.findAll({ raw: true }),
    PurchaseOrder.findAll({ raw: true }),
    PurchaseOrderItem.findAll({ raw: true }),
    MaterialUsage.findAll({ raw: true }).catch(() => []),
    MaterialUsageItem.findAll({ raw: true }).catch(() => []),
    StockTransfer.findAll({ raw: true }).catch(() => []),
    StockTransferItem.findAll({ raw: true }).catch(() => []),
    GoodsReceipt.findAll({ raw: true }).catch(() => []),
    GoodsReceiptItem.findAll({ raw: true }).catch(() => []),
  ]);

  const purchaseById = Object.fromEntries(purchases.map((p) => [p.id, p]));
  const orderById = Object.fromEntries(orders.map((p) => [p.id, p]));
  const usageById = Object.fromEntries(usages.map((p) => [p.id, p]));
  const transferById = Object.fromEntries(transfers.map((p) => [p.id, p]));
  const receiptById = Object.fromEntries((receipts || []).map((p) => [p.id, p]));
  const approvedReceiptPoIds = new Set(
    (receipts || []).filter((r) => String(r.status) === 'Approved').map((r) => Number(r.purchaseOrderId)),
  );

  return {
    items, purchaseById, purchaseItems, orderById, orderItems,
    usageById, usageItems, transferById, transferItems,
    receiptById, receiptItems: receiptItems || [], approvedReceiptPoIds,
  };
}

function collectMovements(src, itemId, { from, to, project } = {}) {
  const projectId = project ? Number(project) : null;
  const item = src.items.find((it) => it.id === Number(itemId));
  const fallbackRate = Number(item?.purchasePrice) || 0;
  const moves = [];

  for (const it of src.purchaseItems) {
    if (Number(it.itemId) !== Number(itemId)) continue;
    const parent = src.purchaseById[it.purchaseId];
    if (!parent) continue;
    if (projectId && Number(parent.projectId) !== projectId) continue;
    const qty = Number(it.purchaseQty) || Number(it.quantity) || 0;
    const rate = rateOf(it, fallbackRate);
    moves.push({
      date: ymd(parent.date) || ymd(parent.createdAt),
      type: 'purchase',
      direction: 'in',
      code: parent.code,
      projectId: parent.projectId || null,
      qty,
      rate,
      amount: qty * rate,
      note: parent.reference || parent.titleOfWork || '',
    });
  }

  for (const it of src.orderItems) {
    if (Number(it.itemId) !== Number(itemId)) continue;
    const parent = src.orderById[it.purchaseOrderId];
    if (!parent) continue;
    if (src.approvedReceiptPoIds && src.approvedReceiptPoIds.has(Number(parent.id))) continue;
    if (!poReceived(parent)) continue;
    if (projectId && Number(parent.projectId) !== projectId) continue;
    const qty = orderedQty(it);
    const rate = rateOf(it, fallbackRate);
    moves.push({
      date: ymd(parent.deliveryConfirmedAt) || ymd(parent.date) || ymd(parent.createdAt),
      type: 'order',
      direction: 'in',
      code: parent.code,
      projectId: parent.projectId || null,
      qty,
      rate,
      amount: qty * rate,
      note: 'Purchase order received',
    });
  }

  for (const line of src.receiptItems || []) {
    const receipt = src.receiptById?.[line.goodsReceiptId];
    if (!receipt || String(receipt.status) !== 'Approved') continue;
    const parent = src.orderById[receipt.purchaseOrderId];
    const poItem = (src.orderItems || []).find((it) => Number(it.id) === Number(line.purchaseOrderItemId));
    const lineItemId = poItem?.itemId || line.itemId;
    if (Number(lineItemId) !== Number(itemId)) continue;
    if (projectId && Number(receipt.projectId || parent?.projectId) !== projectId) continue;
    const qty = Number(line.acceptedQty) || 0;
    if (!qty) continue;
    const rate = rateOf(line, fallbackRate);
    moves.push({
      date: ymd(receipt.receivedDate) || ymd(receipt.approvedAt) || ymd(receipt.createdAt),
      type: 'grn',
      direction: 'in',
      code: receipt.code,
      projectId: receipt.projectId || parent?.projectId || null,
      qty,
      rate,
      amount: qty * rate,
      note: 'Goods receipt accepted',
    });
  }

  for (const it of src.usageItems) {
    if (Number(it.itemId) !== Number(itemId)) continue;
    const parent = src.usageById[it.materialUsageId];
    if (!parent) continue;
    if (projectId && Number(parent.projectId) !== projectId) continue;
    const qty = Number(it.useQty) || 0;
    const rate = rateOf(it, fallbackRate);
    moves.push({
      date: ymd(parent.date) || ymd(parent.createdAt),
      type: 'usage',
      direction: 'out',
      code: parent.code,
      projectId: parent.projectId || null,
      qty,
      rate,
      amount: qty * rate,
      note: parent.titleOfWork || it.details || '',
    });
  }

  if (projectId) {
    for (const it of src.transferItems) {
      if (Number(it.itemId) !== Number(itemId)) continue;
      const parent = src.transferById[it.stockTransferId];
      if (!parent) continue;
      const qty = Number(it.quantity) || 0;
      const fromHere = Number(parent.fromProjectId) === projectId;
      const toHere = Number(parent.toProjectId) === projectId;
      if (!fromHere && !toHere) continue;
      moves.push({
        date: ymd(parent.date) || ymd(parent.createdAt),
        type: 'transfer',
        direction: toHere && !fromHere ? 'in' : 'out',
        code: parent.code,
        projectId: toHere ? parent.toProjectId : parent.fromProjectId,
        qty,
        rate: fallbackRate,
        amount: qty * fallbackRate,
        note: fromHere && toHere ? 'Transfer within project' : (fromHere ? 'Transferred out' : 'Transferred in'),
      });
    }
  } else {
    // Company-wide: transfers do not change total stock, but still appear in the ledger.
    for (const it of src.transferItems) {
      if (Number(it.itemId) !== Number(itemId)) continue;
      const parent = src.transferById[it.stockTransferId];
      if (!parent) continue;
      const qty = Number(it.quantity) || 0;
      moves.push({
        date: ymd(parent.date) || ymd(parent.createdAt),
        type: 'transfer',
        direction: 'move',
        code: parent.code,
        projectId: parent.fromProjectId || null,
        qty,
        rate: fallbackRate,
        amount: qty * fallbackRate,
        note: 'Stock transfer (company total unchanged)',
      });
    }
  }

  moves.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.code).localeCompare(String(b.code)));
  return { item, moves, from, to };
}

function summarizeItem(src, item, { from, to, project, category } = {}) {
  if (category && Number(item.categoryId) !== Number(category)) return null;
  const { moves } = collectMovements(src, item.id, { project });
  const openingMoves = from ? moves.filter((m) => beforeFrom(m.date, from)) : [];
  const periodMoves = moves.filter((m) => inRange(m.date, from, to));

  const net = (list, dir) => list.filter((m) => m.direction === dir).reduce((s, m) => s + (Number(m.qty) || 0), 0);
  const netVal = (list, dir) => list.filter((m) => m.direction === dir).reduce((s, m) => s + (Number(m.amount) || 0), 0);

  // "move" transfers are ignored in company qty; project views use in/out.
  const openingQty = net(openingMoves, 'in') - net(openingMoves, 'out');
  const openingValue = netVal(openingMoves, 'in') - netVal(openingMoves, 'out');
  const inQty = net(periodMoves, 'in');
  const inValue = netVal(periodMoves, 'in');
  const outQty = net(periodMoves, 'out');
  const outValue = netVal(periodMoves, 'out');
  const transferredQty = periodMoves.filter((m) => m.type === 'transfer').reduce((s, m) => s + (Number(m.qty) || 0), 0);
  const closingQty = openingQty + inQty - outQty;
  const closingValue = openingValue + inValue - outValue;
  const cat = item.Category || item.category;
  const unitRate = closingQty ? closingValue / closingQty : (Number(item.purchasePrice) || 0);

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    unit: item.unit,
    categoryId: item.categoryId || null,
    categoryName: cat?.name || null,
    purchasePrice: Number(item.purchasePrice) || 0,
    purchased: inQty,
    used: outQty,
    transferred: transferredQty,
    openingQty,
    inQty,
    outQty,
    closingQty,
    openingValue,
    inValue,
    outValue,
    closingValue,
    stockQty: closingQty,
    stockValue: closingValue,
    unitRate,
  };
}

async function buildStockReport(query = {}) {
  const { from, to, project, category } = query;
  const src = await loadStockSources();
  return src.items
    .map((item) => summarizeItem(src, item, { from, to, project, category }))
    .filter(Boolean);
}

async function stockQtyFor(itemId, query = {}) {
  const src = await loadStockSources();
  const item = src.items.find((it) => it.id === Number(itemId));
  if (!item) return 0;
  return summarizeItem(src, item, query)?.stockQty || 0;
}

async function itemMovements(itemId, query = {}) {
  const src = await loadStockSources();
  const { item, moves, from, to } = collectMovements(src, itemId, query);
  if (!item) return null;
  const summary = summarizeItem(src, item, query);
  const periodMoves = moves.filter((m) => inRange(m.date, from, to));
  return { item: summary, movements: periodMoves };
}

module.exports = {
  ymd,
  poReceived,
  orderedQty,
  buildStockReport,
  stockQtyFor,
  itemMovements,
};
