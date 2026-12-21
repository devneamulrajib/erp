// Selling a land project (whole or a part) and receiving the money.
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { isAdminUser, canAccessAnyModule } = require('../config/permissions');
const Project = require('../models/Project');
const LandSale = require('../models/LandSale');
const LandSaleReceipt = require('../models/LandSaleReceipt');
const ChartOfAccount = require('../models/ChartOfAccount');
const CrmClient = require('../models/CrmClient');
const { postProjectCash, httpError, round2, num } = require('../utils/landPosting');
const { landSaleBlockReason } = require('../utils/saleSafety');
const T = require('../utils/dhakaTime');

function canSell(req, res, next) {
  if (isAdminUser(req.user) || canAccessAnyModule(req.user, ['project', 'accounts', 'sell', 'inventory'])) return next();
  return res.status(403).json({ message: 'You need access to Sell to record a land sale' });
}

function sendErr(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: err.message });
}

function ymd(v) {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

async function nextCode() {
  const rows = await LandSale.findAll({ attributes: ['code'], where: { code: { [Op.like]: 'LS-%' } } });
  let max = 0;
  rows.forEach((row) => {
    const match = String(row.code || '').trim().match(/^LS-(\d+)$/i);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  });
  return `LS-${String(max + 1).padStart(2, '0')}`;
}

async function shape(sale) {
  const plain = sale.get ? sale.get({ plain: true }) : sale;
  const [project, receipts] = await Promise.all([
    Project.findByPk(plain.projectId, { attributes: ['id', 'name', 'code', 'areaValue', 'areaUnit', 'location'] }),
    LandSaleReceipt.findAll({ where: { landSaleId: plain.id }, order: [['date', 'ASC']], raw: true }),
  ]);
  return {
    ...plain,
    salePrice: num(plain.salePrice),
    received: num(plain.received),
    due: num(plain.due),
    saleArea: plain.saleArea == null ? null : num(plain.saleArea),
    project: project ? { id: project.id, name: project.name, code: project.code, location: project.location || '' } : null,
    receipts: receipts.map((r) => ({ ...r, amount: num(r.amount) })),
  };
}

async function receive(sale, body, user) {
  const project = await Project.findByPk(sale.projectId);
  if (!project) throw httpError(400, 'That land project is missing');
  const remaining = round2(num(sale.salePrice) - num(sale.received));
  const amount = round2(body.amount);
  if (!(amount > 0)) throw httpError(400, 'Amount must be greater than 0');
  if (amount - remaining > 0.009) throw httpError(400, 'That is more than the buyer still owes');
  const posted = await postProjectCash({
    direction: 'in',
    amount,
    date: ymd(body.date) || T.todayStr(),
    project,
    debitAccountId: body.debitAccountId,
    creditAccountId: body.creditAccountId,
    narration: `Land sale · ${project.name}${sale.buyerName ? ` · ${sale.buyerName}` : ''}`,
    reference: sale.code || `LS-${sale.id}`,
    addedBy: user?.name || 'Admin',
    installmentMarker: `land-sale:${sale.id}`,
  });
  await LandSaleReceipt.create({
    landSaleId: sale.id,
    date: ymd(body.date) || T.todayStr(),
    amount,
    voucherId: posted.voucher?.id || null,
    receiptVoucherId: posted.receiptVoucher?.id || null,
    note: body.note || '',
  });
  sale.received = round2(num(sale.received) + amount);
  sale.due = round2(Math.max(0, num(sale.salePrice) - num(sale.received)));
  sale.status = sale.due <= 0.009 ? 'sold' : 'partial';
  await sale.save();
  return posted;
}

router.get('/', auth, async (req, res) => {
  try {
    const where = {};
    if (req.query.projectId) where.projectId = req.query.projectId;
    const sales = await LandSale.findAll({ where, order: [['date', 'DESC'], ['id', 'DESC']] });
    const projects = await Project.findAll({
      where: { id: { [Op.in]: sales.map((s) => s.projectId).filter(Boolean).concat(0) } },
      attributes: ['id', 'name', 'code'],
      raw: true,
    });
    const byId = new Map(projects.map((p) => [p.id, p]));
    res.json(sales.map((s) => {
      const plain = s.get({ plain: true });
      const project = byId.get(plain.projectId);
      return {
        ...plain,
        salePrice: num(plain.salePrice),
        received: num(plain.received),
        due: num(plain.due),
        saleArea: plain.saleArea == null ? null : num(plain.saleArea),
        projectName: project?.name || '',
        projectCode: project?.code || '',
      };
    }));
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const sale = await LandSale.findByPk(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Land sale not found' });
    res.json(await shape(sale));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/', auth, canSell, async (req, res) => {
  try {
    const body = req.body || {};
    const project = await Project.findByPk(body.projectId);
    if (!project || project.category !== 'Land') {
      return res.status(400).json({ message: 'Choose a land project to sell' });
    }
    const salePrice = round2(body.salePrice);
    if (!(salePrice > 0)) return res.status(400).json({ message: 'Add the sale price' });
    const whole = body.whole === true || body.whole === 'true';
    const saleArea = whole ? (project.areaValue == null ? null : num(project.areaValue)) : (body.saleArea === '' || body.saleArea == null ? null : num(body.saleArea));
    if (!whole && !(saleArea > 0)) return res.status(400).json({ message: 'Add how much land is being sold, or mark it as the whole land' });
    const existingSales = await LandSale.findAll({
      where: { projectId: project.id },
      attributes: ['id', 'whole', 'saleArea'],
      raw: true,
    });
    const oversell = landSaleBlockReason({
      existingSales,
      whole,
      saleArea,
      projectArea: project.areaValue,
    });
    if (oversell) return res.status(409).json({ message: oversell });
    let buyerName = String(body.buyerName || '').trim();
    if (body.buyerId) {
      const buyer = await ChartOfAccount.findByPk(body.buyerId, { attributes: ['name'] });
      if (buyer && !buyerName) buyerName = buyer.name;
    }
    let crmClientId = null;
    if (body.crmClientId) {
      const crmClient = await CrmClient.findByPk(body.crmClientId, { attributes: ['id', 'name'] });
      if (!crmClient) return res.status(400).json({ message: 'That CRM client was not found' });
      crmClientId = crmClient.id;
      if (!buyerName) buyerName = crmClient.name;
    }
    if (!buyerName) return res.status(400).json({ message: 'Add the buyer’s name' });
    const receivedNow = round2(body.receivedNow || 0);
    if (receivedNow - salePrice > 0.009) return res.status(400).json({ message: 'Money received now is higher than the sale price' });

    const sale = await LandSale.create({
      code: await nextCode(),
      projectId: project.id,
      date: ymd(body.date) || T.todayStr(),
      buyerId: body.buyerId || null,
      buyerName,
      crmClientId,
      saleArea,
      areaUnit: whole ? (project.areaUnit || null) : (body.areaUnit || project.areaUnit || null),
      whole,
      salePrice,
      received: 0,
      due: salePrice,
      status: 'agreed',
      nextCollectionDate: ymd(body.nextCollectionDate) || null,
      note: body.note || '',
    });

    let accountingError = null;
    if (receivedNow > 0) {
      try {
        await receive(sale, {
          amount: receivedNow,
          date: sale.date,
          debitAccountId: body.debitAccountId,
          creditAccountId: body.creditAccountId,
        }, req.user);
      } catch (err) {
        accountingError = err.message;
      }
    }
    res.status(201).json({ ...(await shape(sale)), accountingError });
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/:id/receive', auth, canSell, async (req, res) => {
  try {
    const sale = await LandSale.findByPk(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Land sale not found' });
    await receive(sale, req.body || {}, req.user);
    res.status(201).json(await shape(sale));
  } catch (err) {
    sendErr(res, err);
  }
});

module.exports = router;
