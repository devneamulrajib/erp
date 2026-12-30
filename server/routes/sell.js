// Sell dashboard: land sales and flat/unit sales in one place.
// Figures for flats come from the existing flat sale records. Land sales
// come from land_sales. Nothing here is a second ledger.
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const T = require('../utils/dhakaTime');
const { buildAvailableInventory, nextHoldStatus } = require('../utils/sellAvailability');
const { isFlatAvailable } = require('../utils/saleSafety');

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(num(v) * 100) / 100;
const ymd = (v) => {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};

function load(name) {
  try { return require(`../models/${name}`); } catch { return null; }
}

router.get('/available', auth, async (req, res) => {
  try {
    const Flat = load('Flat');
    const LandSale = load('LandSale');
    const Project = load('Project');
    const [projects, flats, landSales] = await Promise.all([
      Project ? Project.findAll({
        attributes: [
          'id', 'name', 'code', 'category', 'location', 'areaValue', 'areaUnit',
          'purchasePrice', 'status', 'description', 'dealNote', 'floors', 'blocks',
          'sellingFinishedAt',
        ],
        raw: true,
      }).catch(() => []) : [],
      Flat ? Flat.findAll({
        attributes: [
          'id', 'projectId', 'code', 'flatLandNo', 'unit', 'size', 'price', 'parkingCost',
          'utilityCharge', 'grandTotal', 'status', 'block', 'floorNumber', 'unitPosition',
          'roadNo', 'plotSize', 'plotSizeUnit', 'bedroom', 'bathroom', 'drawing', 'dining',
          'kitchen', 'balcony', 'parking', 'basement', 'facing', 'amenities', 'isCorner',
        ],
        raw: true,
      }).catch(() => []) : [],
      LandSale ? LandSale.findAll({
        attributes: ['id', 'projectId', 'whole', 'saleArea', 'status'],
        raw: true,
      }).catch(() => []) : [],
    ]);
    res.json(buildAvailableInventory({ projects, flats, landSales }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
});

router.put('/units/:id/hold', auth, async (req, res) => {
  try {
    const Flat = load('Flat');
    if (!Flat) return res.status(500).json({ message: 'Units are not available.' });
    const flat = await Flat.findByPk(req.params.id);
    if (!flat) return res.status(404).json({ message: 'Unit not found.' });
    const release = req.body?.hold === false || req.body?.hold === 'false' || req.body?.release === true;
    const next = nextHoldStatus(flat.status, !release);
    if (!next.ok) return res.status(400).json({ message: next.message });
    if (!release) {
      try {
        await require('../utils/projectMilestones').assertSellingOpen(flat.projectId);
      } catch (err) {
        return res.status(err.status || 409).json({ message: err.message });
      }
    }
    flat.status = next.status;
    await flat.save();
    res.json({
      id: flat.id,
      status: flat.status,
      held: flat.status === 'Hold',
      message: flat.status === 'Hold' ? 'Unit placed on hold.' : 'Hold released.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/summary', auth, async (req, res) => {
  try {
    const FlatSale = load('FlatSale');
    const FlatSaleInstallment = load('FlatSaleInstallment');
    const Flat = load('Flat');
    const LandSale = load('LandSale');
    const Project = load('Project');
    const ChartOfAccount = load('ChartOfAccount');
    const Customer = load('Customer');

    const today = T.todayStr();
    const until = T.addDays(today, 30);
    const [flatSales, landSales, projects] = await Promise.all([
      FlatSale ? FlatSale.findAll({ raw: true }).catch(() => []) : [],
      LandSale ? LandSale.findAll({ raw: true }).catch(() => []) : [],
      Project ? Project.findAll({ attributes: ['id', 'name', 'code', 'category'], raw: true }).catch(() => []) : [],
    ]);
    const projectById = new Map(projects.map((p) => [p.id, p]));
    const saleIds = flatSales.map((s) => s.id);
    const installments = saleIds.length && FlatSaleInstallment
      ? await FlatSaleInstallment.findAll({ where: { flatSaleId: { [Op.in]: saleIds } }, raw: true }).catch(() => [])
      : [];

    let upcoming = 0;
    let overdue = 0;
    const upcomingRows = [];
    installments.forEach((inst) => {
      if (inst.paid) return;
      const left = Math.max(0, num(inst.amount) - num(inst.recovered));
      if (!(left > 0)) return;
      const date = ymd(inst.date);
      const sale = flatSales.find((s) => s.id === inst.flatSaleId);
      const project = sale ? projectById.get(sale.projectId) : null;
      if (date && date < today) {
        overdue += left;
      } else if (date && date <= until) {
        upcoming += left;
        upcomingRows.push({
          date,
          amount: left,
          kind: 'Flat',
          project: project?.name || '',
          code: sale?.code || '',
        });
      }
    });
    landSales.forEach((sale) => {
      const left = num(sale.due);
      const date = ymd(sale.nextCollectionDate);
      if (!(left > 0) || !date) return;
      const project = projectById.get(sale.projectId);
      if (date < today) overdue += left;
      else if (date <= until) {
        upcoming += left;
        upcomingRows.push({
          date,
          amount: left,
          kind: 'Land',
          project: project?.name || '',
          code: sale.code || '',
        });
      }
    });

    const flatValue = flatSales.reduce((s, r) => s + num(r.grandTotal), 0);
    const flatReceived = flatSales.reduce((s, r) => s + num(r.paid), 0);
    const landValue = landSales.reduce((s, r) => s + num(r.salePrice), 0);
    const landReceived = landSales.reduce((s, r) => s + num(r.received), 0);
    const soldValue = round2(flatValue + landValue);
    const received = round2(flatReceived + landReceived);

    const landBuyerIds = [...new Set(landSales.map((s) => s.buyerId).filter(Boolean))];
    const flatBuyerIds = [...new Set(flatSales.map((s) => s.customerId).filter(Boolean))];
    const buyers = landBuyerIds.length && ChartOfAccount
      ? await ChartOfAccount.findAll({ where: { id: { [Op.in]: landBuyerIds } }, attributes: ['id', 'name'], raw: true }).catch(() => [])
      : [];
    const buyerName = new Map(buyers.map((b) => [b.id, b.name]));
    const flatCustomers = flatBuyerIds.length && Customer
      ? await Customer.findAll({ where: { id: { [Op.in]: flatBuyerIds } }, attributes: ['id', 'name'], raw: true }).catch(() => [])
      : [];
    const flatLedgers = flatBuyerIds.length && ChartOfAccount
      ? await ChartOfAccount.findAll({ where: { id: { [Op.in]: flatBuyerIds } }, attributes: ['id', 'name'], raw: true }).catch(() => [])
      : [];
    const flatBuyerName = new Map(flatLedgers.map((b) => [b.id, b.name]));
    flatCustomers.forEach((c) => flatBuyerName.set(c.id, c.name));

    const recent = [
      ...flatSales.map((s) => ({
        kind: 'Flat',
        id: s.id,
        date: ymd(s.date) || String(s.createdAt || '').slice(0, 10),
        code: s.code || '',
        name: flatBuyerName.get(s.customerId) || '',
        project: projectById.get(s.projectId)?.name || '',
        amount: num(s.grandTotal),
        received: num(s.paid),
        due: num(s.due),
        href: `/inventory-module/flat-sale/add/${s.id}`,
      })),
      ...landSales.map((s) => ({
        kind: 'Land',
        id: s.id,
        date: ymd(s.date) || String(s.createdAt || '').slice(0, 10),
        code: s.code || '',
        name: s.buyerName || buyerName.get(s.buyerId) || '',
        project: projectById.get(s.projectId)?.name || '',
        amount: num(s.salePrice),
        received: num(s.received),
        due: num(s.due),
        href: `/sell/land?sale=${s.id}`,
      })),
    ].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8);

    const flats = Flat ? await Flat.findAll({ attributes: ['status'], raw: true }).catch(() => []) : [];
    const flatCounts = { sold: 0, available: 0, booked: 0 };
    flats.forEach((f) => {
      if (f.status === 'Sold') flatCounts.sold += 1;
      else if (f.status === 'Booked') flatCounts.booked += 1;
      else if (isFlatAvailable(f)) flatCounts.available += 1;
    });
    const landProjects = projects.filter((p) => p.category === 'Land');
    const soldLandIds = new Set(landSales.filter((s) => s.whole || s.status === 'sold').map((s) => s.projectId));

    upcomingRows.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    res.json({
      soldValue,
      received,
      due: round2(Math.max(0, soldValue - received)),
      upcoming: round2(upcoming),
      overdue: round2(overdue),
      flatValue: round2(flatValue),
      flatReceived: round2(flatReceived),
      landValue: round2(landValue),
      landReceived: round2(landReceived),
      counts: {
        flatSales: flatSales.length,
        landSales: landSales.length,
        flatsSold: flatCounts.sold,
        flatsAvailable: flatCounts.available,
        flatsBooked: flatCounts.booked,
        landProjects: landProjects.length,
        landSold: landProjects.filter((p) => soldLandIds.has(p.id)).length,
      },
      recent,
      upcomingRows: upcomingRows.slice(0, 8),
      how: {
        soldValue: 'Sale price of flat sales plus land sales.',
        received: 'Cash already collected on those sales.',
        due: 'Sale price minus cash collected.',
        upcoming: 'Amounts dated in the next 30 days that are not fully paid.',
        overdue: 'Amounts whose date has passed and are not fully paid.',
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
