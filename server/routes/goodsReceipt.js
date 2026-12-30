const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const {
  GoodsReceipt, GoodsReceiptItem, PurchaseOrder, PurchaseOrderItem,
  ChartOfAccount, Project, Site, SiteManager,
} = require('../models/associations');
const { receiptSummaryForPo, applyApprovedReceipt } = require('../utils/grnService');

const includes = [
  { model: GoodsReceiptItem, as: 'items' },
  { model: PurchaseOrder, as: 'purchaseOrder', attributes: ['id', 'code', 'date', 'status', 'grandTotal'] },
  { model: ChartOfAccount, as: 'supplier', attributes: ['id', 'name'] },
  { model: Project, as: 'project', attributes: ['id', 'name'] },
  { model: Site, as: 'site', attributes: ['id', 'name'] },
  { model: SiteManager, as: 'siteManager', attributes: ['id', 'name', 'phone', 'code'] },
];

router.get('/', auth, async (req, res) => {
  try {
    const { project, supplier, purchaseOrder, siteManager, from, to, status } = req.query;
    const where = {};
    if (project) where.projectId = project;
    if (supplier) where.supplierId = supplier;
    if (purchaseOrder) where.purchaseOrderId = purchaseOrder;
    if (siteManager) where.siteManagerId = siteManager;
    if (status) where.status = status;
    if (from || to) {
      where.receivedDate = {};
      if (from) where.receivedDate[Op.gte] = from;
      if (to) where.receivedDate[Op.lte] = to;
    }
    const rows = await GoodsReceipt.findAll({
      where,
      include: includes,
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/discrepancies', auth, async (req, res) => {
  try {
    const receipts = await GoodsReceipt.findAll({
      where: { status: { [Op.in]: ['Pending', 'Approved'] } },
      include: includes,
      order: [['createdAt', 'DESC']],
    });
    const rows = [];
    receipts.forEach((receipt) => {
      (receipt.items || []).forEach((line) => {
        const short = Math.max(0, Number(line.orderedQty) - Number(line.previouslyReceivedQty) - Number(line.receivedQty));
        const rejected = Number(line.rejectedQty) || 0;
        if (short > 0 || rejected > 0) {
          rows.push({
            receiptId: receipt.id,
            receiptCode: receipt.code,
            status: receipt.status,
            receivedDate: receipt.receivedDate,
            purchaseOrderId: receipt.purchaseOrderId,
            poCode: receipt.purchaseOrder?.code,
            supplier: receipt.supplier?.name,
            project: receipt.project?.name,
            site: receipt.site?.name,
            siteManager: receipt.siteManager?.name,
            itemName: line.itemName,
            unit: line.unit,
            orderedQty: Number(line.orderedQty) || 0,
            receivedQty: Number(line.receivedQty) || 0,
            acceptedQty: Number(line.acceptedQty) || 0,
            rejectedQty: rejected,
            shortQty: short,
            rejectReason: line.rejectReason,
          });
        }
      });
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/po/:id/summary', auth, async (req, res) => {
  try {
    const order = await PurchaseOrder.findByPk(req.params.id, {
      include: [{ model: PurchaseOrderItem, as: 'items' }],
    });
    if (!order) return res.status(404).json({ message: 'Purchase order not found' });
    res.json(await receiptSummaryForPo(order));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const row = await GoodsReceipt.findByPk(req.params.id, { include: includes });
    if (!row) return res.status(404).json({ message: 'Goods receipt not found' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/approve', auth, async (req, res) => {
  try {
    const receipt = await GoodsReceipt.findByPk(req.params.id, { include: includes });
    if (!receipt) return res.status(404).json({ message: 'Goods receipt not found' });
    if (receipt.status === 'Approved') return res.status(400).json({ message: 'This receipt is already approved' });
    if (receipt.status === 'Rejected') return res.status(400).json({ message: 'A rejected receipt cannot be approved' });
    receipt.status = 'Approved';
    receipt.approvedBy = req.user?.name || 'Admin';
    receipt.approvedAt = new Date();
    receipt.rejectReason = null;
    await receipt.save();
    const result = await applyApprovedReceipt(receipt, req.user?.name || 'Admin');
    const populated = await GoodsReceipt.findByPk(receipt.id, { include: includes });
    res.json({ receipt: populated, summary: result.summary, bill: result.bill });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/reject', auth, async (req, res) => {
  try {
    const receipt = await GoodsReceipt.findByPk(req.params.id);
    if (!receipt) return res.status(404).json({ message: 'Goods receipt not found' });
    if (receipt.status === 'Approved') {
      return res.status(400).json({ message: 'An approved receipt cannot be rejected here' });
    }
    const reason = String(req.body.reason || req.body.remarks || '').trim();
    if (!reason) return res.status(400).json({ message: 'A rejection reason is required' });
    receipt.status = 'Rejected';
    receipt.rejectReason = reason.slice(0, 255);
    receipt.approvedBy = req.user?.name || 'Admin';
    receipt.approvedAt = new Date();
    await receipt.save();
    res.json(receipt);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
