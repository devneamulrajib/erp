// Available inventory for the Sell dashboard. Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAvailableInventory,
  filterAvailableInventory,
  remainingLandArea,
} = require('./sellAvailability');

const rajib = {
  id: 11,
  name: 'Rajib Arham',
  code: 'B-11',
  category: 'Building',
  location: 'Uttara',
};

const greenLand = {
  id: 21,
  name: 'Purbachal Land',
  code: 'L-21',
  category: 'Land',
  location: 'Purbachal',
  areaValue: 10,
  areaUnit: 'katha',
  purchasePrice: 25000000,
};

const soldLand = {
  id: 22,
  name: 'Sold Land',
  code: 'L-22',
  category: 'Land',
  location: 'Savar',
  areaValue: 5,
  areaUnit: 'katha',
  purchasePrice: 8000000,
};

const plotLand = {
  id: 23,
  name: 'Plot Estate',
  code: 'L-23',
  category: 'Land',
  location: 'Keraniganj',
  areaValue: 8,
  areaUnit: 'katha',
  purchasePrice: 12000000,
};

function flatsForRajib() {
  return [
    { id: 1, projectId: 11, unit: 'Flat', flatLandNo: 'A-101', floorNumber: 1, size: 1250, price: 8000, grandTotal: 10000000, status: 'Available' },
    { id: 2, projectId: 11, unit: 'Flat', flatLandNo: 'A-201', floorNumber: 2, size: 1250, price: 8000, grandTotal: 10000000, status: 'Available' },
    { id: 3, projectId: 11, unit: 'Flat', flatLandNo: 'A-301', floorNumber: 3, size: 1250, price: 8000, grandTotal: 10000000, status: 'Sold' },
    { id: 4, projectId: 11, unit: 'Flat', flatLandNo: 'A-401', floorNumber: 4, size: 1250, price: 8000, grandTotal: 10000000, status: 'Booked' },
    { id: 5, projectId: 11, unit: 'Flat', flatLandNo: 'A-501', floorNumber: 5, size: 1250, price: 8000, grandTotal: 10000000, status: 'Hold' },
    { id: 6, projectId: 11, unit: 'Flat', flatLandNo: 'A-601', floorNumber: 6, size: 1250, price: 8000, grandTotal: 10000000, status: 'Available' },
  ];
}

describe('sell available inventory', () => {
  it('lists only Available flats and skips booked, sold, and hold units', () => {
    const inventory = buildAvailableInventory({
      projects: [rajib],
      flats: flatsForRajib(),
      landSales: [],
    });
    const labels = inventory.items.filter((i) => i.kind === 'flat').map((i) => i.flatLandNo);
    assert.deepEqual(labels, ['A-101', 'A-201', 'A-601']);
    assert.equal(inventory.counts.flats, 3);
    assert.ok(inventory.items.every((i) => i.status === 'Available'));
    assert.equal(inventory.items[0].sellHref, '/inventory-module/flat-sale/add?projectId=11&flatId=1');
  });

  it('includes unsold whole land projects and available land plots', () => {
    const inventory = buildAvailableInventory({
      projects: [rajib, greenLand, soldLand, plotLand],
      flats: [
        ...flatsForRajib(),
        { id: 31, projectId: 23, unit: 'Land', flatLandNo: 'P-101', plotSize: 3, plotSizeUnit: 'Katha', price: 4000000, grandTotal: 4000000, status: 'Available' },
        { id: 32, projectId: 23, unit: 'Land', flatLandNo: 'P-102', plotSize: 3, plotSizeUnit: 'Katha', price: 4000000, grandTotal: 4000000, status: 'Sold' },
        { id: 33, projectId: 23, unit: 'Land', flatLandNo: 'P-103', plotSize: 2, plotSizeUnit: 'Katha', price: 3000000, grandTotal: 3000000, status: 'Available' },
      ],
      landSales: [
        { projectId: 22, whole: true, saleArea: 5, salePrice: 9000000 },
      ],
    });

    const landItems = inventory.items.filter((i) => i.type === 'land');
    const kinds = landItems.map((i) => `${i.kind}:${i.projectName}:${i.flatLandNo || i.label}`);
    assert.ok(kinds.includes('land:Purbachal Land:Whole land'));
    assert.ok(kinds.includes('land:Plot Estate:Whole land'));
    assert.ok(kinds.includes('plot:Plot Estate:P-101'));
    assert.ok(kinds.includes('plot:Plot Estate:P-103'));
    assert.equal(landItems.some((i) => i.projectName === 'Sold Land'), false);
    assert.equal(landItems.some((i) => i.flatLandNo === 'P-102'), false);
    assert.equal(inventory.counts.land, 4);
    assert.equal(inventory.counts.plots, 2);
    assert.equal(inventory.counts.landProjects, 2);

    const whole = inventory.items.find((i) => i.id === 'land-21');
    assert.equal(whole.sellHref, '/sell/land?projectId=21');
    assert.equal(whole.location, 'Purbachal');
    assert.match(whole.sizeLabel, /10/);

    const plot = inventory.items.find((i) => i.unitId === 31);
    assert.equal(plot.sellHref, '/inventory-module/flat-sale/add?projectId=23&flatId=31');
    assert.equal(plot.sizeLabel, '3 Katha');
  });

  it('keeps part-sold land available with the remaining area', () => {
    const inventory = buildAvailableInventory({
      projects: [greenLand],
      flats: [],
      landSales: [{ projectId: 21, whole: false, saleArea: 4 }],
    });
    assert.equal(inventory.counts.landProjects, 1);
    assert.equal(inventory.items[0].soldStatus, 'Part sold');
    assert.match(inventory.items[0].sizeLabel, /left/);
    assert.equal(remainingLandArea(greenLand, [{ whole: false, saleArea: 4 }]), 6);
  });

  it('filters by type, project, and search without bringing sold units back', () => {
    const inventory = buildAvailableInventory({
      projects: [rajib, greenLand, plotLand],
      flats: [
        ...flatsForRajib(),
        { id: 31, projectId: 23, unit: 'Land', flatLandNo: 'P-101', plotSize: 3, plotSizeUnit: 'Katha', status: 'Available' },
      ],
      landSales: [],
    });

    const flatsOnly = filterAvailableInventory(inventory, { type: 'flat' });
    assert.ok(flatsOnly.items.every((i) => i.kind === 'flat'));
    assert.equal(flatsOnly.items.length, 3);

    const landOnly = filterAvailableInventory(inventory, { type: 'land' });
    assert.ok(landOnly.items.every((i) => i.type === 'land'));
    assert.equal(landOnly.items.some((i) => i.kind === 'flat'), false);

    const projectOnly = filterAvailableInventory(inventory, { projectId: 11 });
    assert.ok(projectOnly.items.every((i) => i.projectId === 11));

    const search = filterAvailableInventory(inventory, { search: 'uttara' });
    assert.ok(search.items.length >= 3);
    assert.ok(search.items.every((i) => i.projectId === 11));

    const floor = filterAvailableInventory(inventory, { search: 'Floor 2' });
    assert.deepEqual(floor.items.map((i) => i.flatLandNo), ['A-201']);
  });
});
