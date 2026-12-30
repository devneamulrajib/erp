const router = require('express').Router();
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const {
  Flat, Project, Site, FlatSale, FlatSaleInstallment, FlatSaleInstallmentPayment,
  ChartOfAccount, CrmClient, Customer,
} = require('../models/associations');
const {
  inferFlatStructure,
  planBuildingUnits,
  planLandPlots,
  skipExistingNumbers,
  createPlannedUnits,
  existingNumbersForProject,
  moneyTotals,
} = require('../utils/flatInventoryBoard');
const {
  wantsIncludeSold,
  attachPickerSaleStatus,
  sortPickerUnits,
} = require('../utils/unitSalePicker');
const { hideFromNewBooking } = require('../utils/projectMilestones');

// Flat.belongsTo(Project/Site) uses aliases, so every include must pass `as`.
const includeProjectSite = [
  { model: Project, as: 'project', attributes: ['id', 'name', 'category', 'floors', 'parkingNote', 'unitsPerFloor', 'blocks', 'totalPlots', 'roads', 'sellingFinishedAt'] },
  { model: Site, as: 'site', attributes: ['name'] },
];

const includeSales = [
  {
    model: FlatSale,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name'] },
      { model: ChartOfAccount, attributes: ['id', 'name'] },
      { model: CrmClient, attributes: ['id', 'name', 'customerId'], include: [{ model: Customer, attributes: ['id', 'name'] }] },
    ],
  },
];

const includeSalesWithReceipts = [
  {
    model: FlatSale,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name'] },
      { model: ChartOfAccount, attributes: ['id', 'name'] },
      { model: CrmClient, attributes: ['id', 'name', 'customerId'], include: [{ model: Customer, attributes: ['id', 'name'] }] },
      { model: FlatSaleInstallment, include: [{ model: FlatSaleInstallmentPayment }] },
    ],
  },
];

function generateCode() {
  return 'F' + Math.floor(1000000 + Math.random() * 9000000);
}

function pickSale(sales) {
  const list = Array.isArray(sales) ? [...sales] : [];
  list.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  return list[0] || null;
}

function customerNameFromSale(sale, customersById) {
  if (!sale) return '';
  const customer = customersById.get(Number(sale.customerId));
  return customer?.name
    || sale.customer?.name
    || sale.Customer?.name
    || sale.CrmClient?.Customer?.name
    || sale.ChartOfAccount?.name
    || sale.CrmClient?.name
    || '';
}

async function serializeFlats(rows) {
  const json = rows.map((row) => (row.toJSON ? row.toJSON() : row));
  const customerIds = [...new Set(
    json.flatMap((flat) => (flat.FlatSales || []).map((sale) => sale.customerId).filter(Boolean)),
  )];
  const customers = customerIds.length
    ? await Customer.findAll({ where: { id: { [Op.in]: customerIds } }, attributes: ['id', 'name'] })
    : [];
  const customersById = new Map(customers.map((c) => [Number(c.id), c]));

  return json.map((flat) => {
    const structure = inferFlatStructure(flat);
    (flat.FlatSales || []).forEach((row) => {
      row.customerName = customerNameFromSale(row, customersById);
    });
    const sale = pickSale(flat.FlatSales);
    const soldTo = customerNameFromSale(sale, customersById);
    return {
      ...flat,
      block: flat.block || structure.block,
      floorNumber: flat.floorNumber || structure.floorNumber,
      unitPosition: flat.unitPosition || structure.unitPosition,
      roadNo: flat.roadNo || structure.roadNo,
      sale: sale ? {
        id: sale.id,
        code: sale.code,
        date: sale.date,
        status: sale.status,
        paid: sale.paid,
        due: sale.due,
        grandTotal: sale.grandTotal,
        customerId: sale.customerId,
        customerName: soldTo,
      } : null,
      soldTo: soldTo || flat.customer || '',
      saleDate: sale?.date || null,
      paid: sale?.paid ?? null,
      due: sale?.due ?? null,
    };
  });
}

function applyStructure(target, body) {
  const keys = ['block', 'floorNumber', 'unitPosition', 'roadNo', 'plotSize', 'plotSizeUnit', 'isCorner'];
  keys.forEach((key) => {
    if (body[key] === undefined) return;
    if (key === 'isCorner') target[key] = Boolean(body[key] === true || body[key] === 'true' || body[key] === 1 || body[key] === '1');
    else if (['floorNumber', 'unitPosition', 'roadNo'].includes(key)) {
      const n = parseInt(body[key], 10);
      target[key] = Number.isFinite(n) ? n : null;
    } else if (key === 'plotSize') {
      target[key] = body[key] === '' || body[key] == null ? null : Number(body[key]);
    } else {
      target[key] = body[key] === '' ? null : body[key];
    }
  });
}

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

router.post('/bulk-generate', auth, async (req, res) => {
  try {
    const projectId = req.body.projectId || req.body.project;
    if (!projectId) return res.status(400).json({ message: 'Project is required' });
    const project = await Project.findByPk(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const kind = String(req.body.kind || req.body.unit || (project.category === 'Land' ? 'Land' : 'Flat'));
    let planned = [];
    if (kind === 'Land' || project.category === 'Land') {
      planned = planLandPlots({
        sector: req.body.block || req.body.sector || req.body.blocks || project.blocks || 'Block A',
        roads: req.body.roads || 1,
        road: req.body.road || req.body.roadNo,
        totalPlots: req.body.totalPlots || req.body.count || req.body.numberOfPlots,
        plotsPerRoad: req.body.plotsPerRoad,
        startNumber: req.body.startNumber || 101,
        plotSize: req.body.plotSize || req.body.size || req.body.defaultSize,
        plotSizeUnit: req.body.plotSizeUnit || req.body.sizeUnit || 'Katha',
        rate: req.body.rate || req.body.price,
      });
    } else {
      // Setup bulk-generate uses the floors-from/to range as residential floors.
      const floorsTo = req.body.floorsTo || req.body.floors || project.floors || 1;
      planned = planBuildingUnits({
        floors: floorsTo,
        parking: 'None',
        unitsPerFloor: req.body.flatsPerFloor || req.body.unitsPerFloor || 1,
        blocks: req.body.block || req.body.blocks || 'A',
        floorsFrom: req.body.floorsFrom || 1,
        floorsTo,
        numberingFormat: req.body.numberingFormat || '{Block}-{Floor}0{Unit}',
        size: req.body.size || req.body.defaultSize,
        rate: req.body.rate || req.body.price,
        parkingCost: req.body.parkingCost || req.body.parkingCharge,
        utilityCharge: req.body.utilityCharge,
      });
    }

    const existing = await existingNumbersForProject(Flat, project.id);
    const { kept, skipped } = skipExistingNumbers(planned, existing);
    const created = await createPlannedUnits(Flat, project.id, kept);
    res.status(201).json({
      created: created.length,
      skipped: skipped.length,
      skippedNumbers: skipped.map((row) => row.flatLandNo),
      flats: created,
    });
  } catch (err) {
    console.error('POST /api/flats/bulk-generate failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const { project, site, status } = req.query;
    const includeSold = wantsIncludeSold(req.query);
    const where = {};
    if (project) where.projectId = project;
    if (site) where.siteId = site;
    // Other callers still pass status=Available. The booking picker asks for
    // includeSold=1 so Hold, Due, and Sold units come back with due amounts.
    if (status && !includeSold) where.status = status;

    const flats = await Flat.findAll({
      where,
      include: [...includeProjectSite, ...(includeSold ? includeSalesWithReceipts : includeSales)],
      order: [['createdAt', 'DESC']],
    });

    const serialized = await serializeFlats(flats);
    if (!includeSold) return res.json(serialized);
    const picker = serialized
      .map((flat) => attachPickerSaleStatus(flat))
      .filter((flat) => !hideFromNewBooking(flat, flat.project));
    res.json(sortPickerUnits(picker));
  } catch (err) {
    console.error('GET /api/flats failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const {
      project, site, flatLandNo, unit, bedroom, bathroom, size,
      price, parkingCost, utilityCharge, customer, status,
      drawing, dining, kitchen, balcony, parking, basement,
      facing, amenities, code,
    } = req.body;

    if (!project || !status) {
      return res.status(400).json({ message: 'Project and Status are required' });
    }

    const numPrice = Number(price) || 0;
    const numSize = Number(size) || 0;
    const subtotal = numPrice * numSize;
    const numParkingCost = Number(parkingCost) || 0;
    const numUtilityCharge = Number(utilityCharge) || 0;
    const grandTotal = subtotal + numParkingCost + numUtilityCharge;

    const flat = await Flat.create({
      code: code || generateCode(),
      projectId: project,
      siteId: site,
      flatLandNo, unit,
      bedroom: Number(bedroom) || 0,
      bathroom: Number(bathroom) || 0,
      size: numSize,
      price: numPrice,
      parkingCost: numParkingCost,
      utilityCharge: numUtilityCharge,
      subtotal,
      grandTotal,
      customer: customer || '',
      status,
      drawing, dining, kitchen, balcony, parking, basement, facing, amenities,
    });
    applyStructure(flat, req.body);
    if (flat.plotSize != null && !flat.size) flat.size = flat.plotSize;
    await flat.save();

    const populated = await Flat.findByPk(flat.id, {
      include: [...includeProjectSite, ...includeSales],
    });

    res.status(201).json((await serializeFlats([populated]))[0]);
  } catch (err) {
    console.error('POST /api/flats failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/clone-to-floors', auth, async (req, res) => {
  try {
    const source = await Flat.findByPk(req.params.id);
    if (!source) return res.status(404).json({ message: 'Not found' });
    const structure = inferFlatStructure(source);
    const block = source.block || structure.block;
    const unitPosition = source.unitPosition || structure.unitPosition;

    const siblings = await Flat.findAll({ where: { projectId: source.projectId } });
    const spec = {
      size: source.size,
      bedroom: source.bedroom,
      bathroom: source.bathroom,
      balcony: source.balcony,
      facing: source.facing,
      price: source.price,
      parkingCost: source.parkingCost,
      utilityCharge: source.utilityCharge,
      drawing: source.drawing,
      dining: source.dining,
      kitchen: source.kitchen,
      parking: source.parking,
    };
    const totals = moneyTotals(spec);
    let updated = 0;
    for (const flat of siblings) {
      const inferred = inferFlatStructure(flat);
      const sameBlock = String(flat.block || inferred.block) === String(block);
      const sameUnit = Number(flat.unitPosition || inferred.unitPosition) === Number(unitPosition);
      if (!sameBlock || !sameUnit) continue;
      Object.assign(flat, spec, totals);
      if (!flat.block) flat.block = inferred.block;
      if (!flat.floorNumber) flat.floorNumber = inferred.floorNumber;
      if (!flat.unitPosition) flat.unitPosition = inferred.unitPosition;
      await flat.save();
      updated += 1;
    }
    res.json({ updated, block, unitPosition });
  } catch (err) {
    console.error('POST /api/flats/:id/clone-to-floors failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const flat = await Flat.findByPk(req.params.id);
    if (!flat) return res.status(404).json({ message: 'Not found' });

    if (req.body.project !== undefined) flat.projectId = req.body.project;
    if (req.body.site !== undefined) flat.siteId = req.body.site;

    const fields = [
      'flatLandNo', 'unit', 'bedroom', 'bathroom', 'size',
      'price', 'parkingCost', 'utilityCharge', 'customer', 'status',
      'drawing', 'dining', 'kitchen', 'balcony', 'parking', 'basement',
      'facing', 'amenities',
    ];
    fields.forEach((key) => {
      if (req.body[key] !== undefined) flat[key] = req.body[key];
    });
    applyStructure(flat, req.body);

    flat.subtotal = (Number(flat.price) || 0) * (Number(flat.size) || 0);
    flat.grandTotal = flat.subtotal + (Number(flat.parkingCost) || 0) + (Number(flat.utilityCharge) || 0);

    await flat.save();
    const populated = await Flat.findByPk(flat.id, {
      include: [...includeProjectSite, ...includeSales],
    });

    res.json((await serializeFlats([populated]))[0]);
  } catch (err) {
    console.error('PUT /api/flats/:id failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await Flat.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/flats/:id failed:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
