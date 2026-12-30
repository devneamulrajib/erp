const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { Op } = require('sequelize');
const { portalAuth, requireRole } = require('../middleware/portalAuth');
const {
  SiteManager, PurchaseOrder, PurchaseOrderItem, GoodsReceipt, GoodsReceiptItem,
  ChartOfAccount, Project, Site,
} = require('../models/associations');
const {
  loadAssignments, poMatchesAssignments, loadPoReceipts, receiptSummaryForPo, nextCode,
} = require('../utils/grnService');
const {
  validateReceiptLine, receiptHasLines, orderedQty, round2,
} = require('../utils/grnMath');

const PHOTO_DIR = path.join(__dirname, '..', 'uploads', 'grn-photos');
fs.mkdirSync(PHOTO_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, PHOTO_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const poInclude = [
  { model: PurchaseOrderItem, as: 'items' },
  { model: ChartOfAccount, as: 'supplier', attributes: ['id', 'name'] },
  { model: Project, as: 'project', attributes: ['id', 'name'] },
  { model: Site, as: 'site', attributes: ['id', 'name'] },
];

router.use(portalAuth, requireRole('site_manager'));

async function managerOrThrow(req) {
  const manager = await SiteManager.findByPk(req.portalUser.id);
  if (!manager) {
    const err = new Error('Site manager not found');
    err.status = 404;
    throw err;
  }
  return manager;
}

async function visibleOrders(managerId) {
  const assignments = await loadAssignments(managerId);
  if (!assignments.length) return [];
  const projectIds = [...new Set(assignments.map((a) => a.projectId))];
  const orders = await PurchaseOrder.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      status: { [Op.ne]: 'Cancelled' },
    },
    include: poInclude,
    order: [['createdAt', 'DESC']],
  });
  return orders.filter((po) => poMatchesAssignments(po, assignments));
}

router.get('/me', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const assignments = await loadAssignments(manager.id);
    res.json({
      id: manager.id,
      name: manager.name,
      phone: manager.phone,
      email: manager.email,
      photo: manager.photo,
      assignments,
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/dashboard', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const orders = await visibleOrders(manager.id);
    const pending = [];
    for (const order of orders) {
      const summary = await receiptSummaryForPo(order);
      if (summary.lines.some((l) => l.remaining > 0)) {
        pending.push({
          id: order.id,
          code: order.code,
          date: order.date,
          supplier: order.supplier?.name,
          project: order.project?.name,
          site: order.site?.name,
          remainingLines: summary.lines.filter((l) => l.remaining > 0).length,
          receiveStatus: summary.receiveStatus,
        });
      }
    }
    const receipts = await GoodsReceipt.findAll({
      where: { siteManagerId: manager.id },
      include: [
        { model: GoodsReceiptItem, as: 'items' },
        { model: PurchaseOrder, as: 'purchaseOrder', attributes: ['id', 'code'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: 8,
    });
    const discrepancies = [];
    receipts.forEach((r) => {
      (r.items || []).forEach((line) => {
        if (Number(line.rejectedQty) > 0 || Number(line.receivedQty) < Number(line.orderedQty) - Number(line.previouslyReceivedQty)) {
          discrepancies.push({
            receiptId: r.id,
            code: r.code,
            poCode: r.purchaseOrder?.code,
            itemName: line.itemName,
            rejectedQty: Number(line.rejectedQty) || 0,
            receivedQty: Number(line.receivedQty) || 0,
            status: r.status,
          });
        }
      });
    });
    res.json({
      pendingCount: pending.length,
      pending,
      recent: receipts,
      discrepancies: discrepancies.slice(0, 8),
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/orders', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const orders = await visibleOrders(manager.id);
    const rows = [];
    for (const order of orders) {
      const summary = await receiptSummaryForPo(order);
      rows.push({
        id: order.id,
        code: order.code,
        date: order.date,
        status: order.status,
        supplier: order.supplier?.name,
        project: order.project?.name,
        site: order.site?.name,
        receiveStatus: summary.receiveStatus,
        remainingLines: summary.lines.filter((l) => l.remaining > 0).length,
        summary,
      });
    }
    res.json(rows.filter((r) => r.remainingLines > 0));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/orders/:id', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const assignments = await loadAssignments(manager.id);
    const order = await PurchaseOrder.findByPk(req.params.id, { include: poInclude });
    if (!order || !poMatchesAssignments(order, assignments)) {
      return res.status(404).json({ message: 'Purchase order not found for your sites' });
    }
    const summary = await receiptSummaryForPo(order);
    const receipts = await loadPoReceipts(order.id);
    res.json({ order, summary, receipts });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/receipts', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const rows = await GoodsReceipt.findAll({
      where: { siteManagerId: manager.id },
      include: [
        { model: GoodsReceiptItem, as: 'items' },
        { model: PurchaseOrder, as: 'purchaseOrder', attributes: ['id', 'code'] },
        { model: Project, as: 'project', attributes: ['id', 'name'] },
        { model: Site, as: 'site', attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/receipts/:id', async (req, res) => {
  try {
    const manager = await managerOrThrow(req);
    const row = await GoodsReceipt.findByPk(req.params.id, {
      include: [
        { model: GoodsReceiptItem, as: 'items' },
        { model: PurchaseOrder, as: 'purchaseOrder', attributes: ['id', 'code'] },
        { model: Project, as: 'project', attributes: ['id', 'name'] },
        { model: Site, as: 'site', attributes: ['id', 'name'] },
      ],
    });
    if (!row || Number(row.siteManagerId) !== Number(manager.id)) {
      return res.status(404).json({ message: 'Receipt not found' });
    }
    res.json(row);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/receipts', upload.single('photo'), async (req, res) => {
  const sequelize = require('../config/db');
  const t = await sequelize.transaction();
  try {
    const manager = await managerOrThrow(req);
    const assignments = await loadAssignments(manager.id);
    const body = req.body || {};
    const order = await PurchaseOrder.findByPk(body.purchaseOrderId, {
      include: [{ model: PurchaseOrderItem, as: 'items' }],
      transaction: t,
    });
    if (!order || !poMatchesAssignments(order, assignments)) {
      await t.rollback();
      return res.status(404).json({ message: 'Purchase order not found for your sites' });
    }
    if (order.status === 'Cancelled') {
      await t.rollback();
      return res.status(400).json({ message: 'This purchase order is cancelled' });
    }

    const incoming = typeof body.items === 'string' ? JSON.parse(body.items || '[]') : (body.items || []);
    const summary = await receiptSummaryForPo(order);
    const byItem = Object.fromEntries(summary.lines.map((l) => [l.purchaseOrderItemId, l]));
    const lines = [];
    for (const raw of incoming) {
      const poItem = (order.items || []).find((it) => Number(it.id) === Number(raw.purchaseOrderItemId));
      if (!poItem) continue;
      const state = byItem[poItem.id] || { remaining: orderedQty(poItem), received: 0, pendingReceived: 0 };
      const previouslyReceived = round2((state.received || 0) + (state.pendingReceived || 0));
      const receivedQty = Number(raw.receivedQty) || 0;
      const acceptedQty = raw.acceptedQty === undefined || raw.acceptedQty === ''
        ? receivedQty
        : Number(raw.acceptedQty) || 0;
      const rejectedQty = Number(raw.rejectedQty) || 0;
      const problem = validateReceiptLine({
        ordered: orderedQty(poItem),
        previouslyReceived,
        receivedQty,
        acceptedQty,
        rejectedQty,
        rejectReason: raw.rejectReason,
      });
      if (problem) {
        await t.rollback();
        return res.status(400).json({ message: `${poItem.itemName}: ${problem}` });
      }
      if (receivedQty <= 0) continue;
      lines.push({
        purchaseOrderItemId: poItem.id,
        itemId: poItem.itemId,
        itemName: poItem.itemName,
        unit: poItem.unit,
        orderedQty: orderedQty(poItem),
        previouslyReceivedQty: previouslyReceived,
        receivedQty,
        acceptedQty,
        rejectedQty,
        rejectReason: raw.rejectReason || null,
        notes: raw.notes || null,
        rate: Number(poItem.rate) || 0,
      });
    }

    if (!receiptHasLines(lines)) {
      await t.rollback();
      return res.status(400).json({ message: 'Enter a received quantity for at least one item' });
    }

    const receipt = await GoodsReceipt.create({
      code: nextCode('GRN'),
      purchaseOrderId: order.id,
      siteManagerId: manager.id,
      projectId: order.projectId,
      siteId: order.siteId,
      supplierId: order.supplierId,
      receivedDate: body.receivedDate || new Date().toISOString().slice(0, 10),
      challanNo: body.challanNo || null,
      vehicleNo: body.vehicleNo || null,
      notes: body.notes || null,
      photo: req.file ? `/uploads/grn-photos/${req.file.filename}` : (body.photo || null),
      status: 'Pending',
      addedBy: manager.name,
    }, { transaction: t });

    await GoodsReceiptItem.bulkCreate(
      lines.map((line) => ({ ...line, goodsReceiptId: receipt.id })),
      { transaction: t },
    );
    await t.commit();

    const populated = await GoodsReceipt.findByPk(receipt.id, {
      include: [{ model: GoodsReceiptItem, as: 'items' }],
    });
    res.status(201).json(populated);
  } catch (err) {
    await t.rollback();
    res.status(err.status || 500).json({ message: err.message });
  }
});

module.exports = router;
