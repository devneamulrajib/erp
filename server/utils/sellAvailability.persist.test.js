// Loads available flats and land from MySQL, then checks the Sell inventory
// builder. Skips when MySQL is not configured.
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('sell available inventory from the database', () => {
  let ready = false;
  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('returns available flats and land, and excludes sold or booked units', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { Project, Flat, LandSale } = require('../models/associations');
    const { buildAvailableInventory } = require('./sellAvailability');
    const stamp = Date.now().toString().slice(-6);

    const building = await Project.create({
      name: `Rajib Arham ${stamp}`,
      code: `B-AV-${stamp}`,
      category: 'Building',
      location: 'Uttara',
      status: 'Active',
    });
    const land = await Project.create({
      name: `Purbachal Land ${stamp}`,
      code: `L-AV-${stamp}`,
      category: 'Land',
      location: 'Purbachal',
      areaValue: 10,
      areaUnit: 'katha',
      purchasePrice: 18000000,
      status: 'Active',
    });
    const soldLand = await Project.create({
      name: `Sold Land ${stamp}`,
      code: `L-SD-${stamp}`,
      category: 'Land',
      location: 'Savar',
      areaValue: 4,
      areaUnit: 'katha',
      status: 'Active',
    });
    const plotLand = await Project.create({
      name: `Plot Estate ${stamp}`,
      code: `L-PL-${stamp}`,
      category: 'Land',
      location: 'Keraniganj',
      areaValue: 8,
      areaUnit: 'katha',
      status: 'Active',
    });

    const availableFlat = await Flat.create({
      code: `FA${stamp}1`,
      projectId: building.id,
      unit: 'Flat',
      flatLandNo: 'A-101',
      floorNumber: 1,
      size: 1200,
      price: 7500,
      grandTotal: 9000000,
      status: 'Available',
    });
    await Flat.create({
      code: `FA${stamp}2`,
      projectId: building.id,
      unit: 'Flat',
      flatLandNo: 'A-201',
      floorNumber: 2,
      size: 1200,
      status: 'Sold',
    });
    await Flat.create({
      code: `FA${stamp}3`,
      projectId: building.id,
      unit: 'Flat',
      flatLandNo: 'A-301',
      floorNumber: 3,
      size: 1200,
      status: 'Booked',
    });
    const availablePlot = await Flat.create({
      code: `FP${stamp}1`,
      projectId: plotLand.id,
      unit: 'Land',
      flatLandNo: 'P-101',
      plotSize: 3,
      plotSizeUnit: 'Katha',
      status: 'Available',
    });
    await Flat.create({
      code: `FP${stamp}2`,
      projectId: plotLand.id,
      unit: 'Land',
      flatLandNo: 'P-102',
      plotSize: 3,
      plotSizeUnit: 'Katha',
      status: 'Sold',
    });
    await LandSale.create({
      code: `LS-AV-${stamp}`,
      projectId: soldLand.id,
      whole: true,
      saleArea: 4,
      salePrice: 5000000,
      received: 0,
      due: 5000000,
      status: 'agreed',
    });

    const [projects, flats, landSales] = await Promise.all([
      Project.findAll({ raw: true }),
      Flat.findAll({ raw: true }),
      LandSale.findAll({ raw: true }),
    ]);
    const inventory = buildAvailableInventory({ projects, flats, landSales });

    const flatHit = inventory.items.find((i) => i.unitId === availableFlat.id);
    assert.ok(flatHit, 'available flat should be listed');
    assert.equal(flatHit.kind, 'flat');
    assert.equal(flatHit.status, 'Available');

    const soldOrBooked = inventory.items.filter((i) => i.projectId === building.id && i.kind === 'flat');
    assert.equal(soldOrBooked.length, 1);
    assert.equal(soldOrBooked[0].flatLandNo, 'A-101');

    const landHit = inventory.items.find((i) => i.id === `land-${land.id}`);
    assert.ok(landHit, 'unsold whole land should be listed');
    assert.equal(landHit.sellHref, `/sell/land?projectId=${land.id}`);

    assert.equal(inventory.items.some((i) => i.id === `land-${soldLand.id}`), false);

    const plotHit = inventory.items.find((i) => i.unitId === availablePlot.id);
    assert.ok(plotHit, 'available land plot should be listed');
    assert.equal(plotHit.kind, 'plot');
    assert.equal(inventory.items.some((i) => i.flatLandNo === 'P-102' && i.projectId === plotLand.id), false);
  });
});
