// Flat / plot inventory planning: residential floor counts, numbering,
// bulk generation, and duplicate skipping. Pure helpers have no DB access.

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function int(v, fallback = 0) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parkingKind(parking) {
  const s = String(parking || '').trim().toLowerCase();
  if (!s || s === 'none' || /\bnone\b/.test(s)) return 'none';
  if (s.includes('basement')) return 'basement';
  if (s.includes('ground')) return 'ground';
  return 'none';
}

function parkingUsesGround(parking) {
  return parkingKind(parking) === 'ground';
}

// Ground-floor parking occupies one storey, so a 6-floor building has 5
// residential floors. Basement / None keep every floor residential.
function residentialFloorCount(floors, parking) {
  const n = Math.max(0, int(floors, 0));
  if (n < 1) return 0;
  if (parkingUsesGround(parking)) return Math.max(1, n - 1);
  return n;
}

function parseBlocks(value, fallback = 'A') {
  const raw = String(value == null || value === '' ? fallback : value)
    .split(/[,/|]+/)
    .map((part) => part.replace(/^block\s+/i, '').trim())
    .filter(Boolean);
  return raw.length ? raw : [fallback];
}

function padUnit(unit) {
  return String(Math.max(1, int(unit, 1))).padStart(2, '0');
}

function formatBuildingNo(block, floor, unit, format) {
  const fmt = String(format || '{Block}-{Floor}0{Unit}');
  const unitPad = padUnit(unit);
  if (fmt.includes('{Floor}0{Unit}')) {
    return fmt
      .replaceAll('{Block}', String(block))
      .replaceAll('{Floor}0{Unit}', `${floor}${unitPad}`)
      .replaceAll('{Floor}', String(floor))
      .replaceAll('{Unit}', unitPad);
  }
  return fmt
    .replaceAll('{Block}', String(block))
    .replaceAll('{Floor}', String(floor))
    .replaceAll('{Unit}', unitPad);
}

function plotNumber(index, startNumber) {
  const start = Math.max(1, int(startNumber, 101));
  return `P-${start + index - 1}`;
}

function moneyTotals({ size, price, parkingCost, utilityCharge }) {
  const subtotal = num(price) * num(size);
  const grandTotal = subtotal + num(parkingCost) + num(utilityCharge);
  return { subtotal, grandTotal };
}

function planBuildingUnits(opts = {}) {
  const floors = residentialFloorCount(opts.floors, opts.parking || opts.parkingNote);
  const unitsPerFloor = Math.max(1, int(opts.unitsPerFloor, 1));
  const blocks = parseBlocks(opts.blocks, 'A');
  const format = opts.numberingFormat || '{Block}-{Floor}0{Unit}';
  const from = Math.max(1, int(opts.floorsFrom, 1));
  const to = Math.max(from, int(opts.floorsTo, floors || from));
  const lastFloor = floors > 0 ? Math.min(to, floors) : to;
  const firstFloor = floors > 0 ? Math.min(from, lastFloor) : from;
  const size = num(opts.size ?? opts.defaultSize ?? opts.defaultFlatSize);
  const price = num(opts.rate ?? opts.price ?? opts.defaultRate);
  const parkingCost = num(opts.parkingCost ?? opts.parkingCharge ?? opts.defaultParkingCharge);
  const utilityCharge = num(opts.utilityCharge ?? opts.defaultUtilityCharge);
  const totals = moneyTotals({ size, price, parkingCost, utilityCharge });
  const units = [];
  if (floors < 1 && !(opts.floorsFrom && opts.floorsTo)) return units;

  for (const block of blocks) {
    for (let floor = firstFloor; floor <= lastFloor; floor += 1) {
      for (let unit = 1; unit <= unitsPerFloor; unit += 1) {
        units.push({
          block,
          floorNumber: floor,
          unitPosition: unit,
          roadNo: null,
          flatLandNo: formatBuildingNo(block, floor, unit, format),
          unit: 'Flat',
          status: 'Available',
          size,
          price,
          parkingCost,
          utilityCharge,
          ...totals,
        });
      }
    }
  }
  return units;
}

function planLandPlots(opts = {}) {
  const sector = String(opts.sector || opts.blocks || opts.block || 'Block A').trim() || 'Block A';
  const roads = Math.max(1, int(opts.roads ?? opts.roadCount, 1));
  const plotsPerRoad = Math.max(0, int(opts.plotsPerRoad, 0));
  let total = Math.max(0, int(opts.totalPlots ?? opts.count ?? opts.numberOfPlots, 0));
  if (!total && plotsPerRoad) total = plotsPerRoad * roads;
  const onlyRoad = opts.road != null && opts.road !== '' ? Math.max(1, int(opts.road, 1)) : null;
  const startNumber = Math.max(1, int(opts.startNumber, 101));
  const size = num(opts.plotSize ?? opts.size ?? opts.defaultSize);
  const price = num(opts.rate ?? opts.price ?? opts.defaultRate);
  const plotSizeUnit = String(opts.plotSizeUnit || opts.sizeUnit || 'Katha');
  const totals = moneyTotals({ size, price, parkingCost: 0, utilityCharge: 0 });
  const plots = [];
  if (total < 1) return plots;

  const roadList = onlyRoad ? [onlyRoad] : Array.from({ length: roads }, (_, i) => i + 1);
  const perRoad = plotsPerRoad || Math.ceil(total / roadList.length);
  let created = 0;
  for (const road of roadList) {
    for (let pos = 1; pos <= perRoad && created < total; pos += 1) {
      created += 1;
      plots.push({
        block: sector,
        floorNumber: road,
        roadNo: road,
        unitPosition: pos,
        flatLandNo: plotNumber(created, startNumber),
        unit: 'Land',
        status: 'Available',
        size,
        plotSize: size,
        plotSizeUnit,
        price,
        parkingCost: 0,
        utilityCharge: 0,
        isCorner: false,
        ...totals,
      });
    }
  }
  return plots;
}

function skipExistingNumbers(planned, existingNos) {
  const taken = new Set(
    (existingNos || [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const kept = [];
  const skipped = [];
  for (const row of planned || []) {
    const key = String(row.flatLandNo || '').trim().toLowerCase();
    if (!key || taken.has(key)) skipped.push(row);
    else {
      taken.add(key);
      kept.push(row);
    }
  }
  return { kept, skipped };
}

function inferFlatStructure(flat = {}) {
  const no = String(flat.flatLandNo || flat.code || '').trim();
  const isLand = String(flat.unit || '').toLowerCase() === 'land'
    || /^p[- ]?\d+/i.test(no)
    || /\bplot\b/i.test(no);

  let block = String(flat.block || '').trim();
  let floorNumber = flat.floorNumber != null && flat.floorNumber !== '' ? int(flat.floorNumber, 0) : 0;
  let unitPosition = flat.unitPosition != null && flat.unitPosition !== '' ? int(flat.unitPosition, 0) : 0;
  let roadNo = flat.roadNo != null && flat.roadNo !== '' ? int(flat.roadNo, 0) : 0;

  const building = no.match(/^([A-Za-z]+)\s*[-/]?\s*(\d)(\d{2})$/);
  const plot = no.match(/^P\s*[-/]?\s*(\d+)$/i);
  const short = no.match(/^([A-Za-z]+)\s*[-/]?\s*(\d+)$/);

  if (!block && building) block = building[1].toUpperCase();
  if (!floorNumber && building) floorNumber = int(building[2], 1);
  if (!unitPosition && building) unitPosition = int(building[3], 1);

  if (isLand) {
    if (!block) block = 'Block A';
    if (!roadNo) roadNo = floorNumber || 1;
    if (!floorNumber) floorNumber = roadNo;
    if (!unitPosition && plot) unitPosition = Math.max(1, int(plot[1], 101) - 100);
  } else {
    if (!block && short) block = short[1].toUpperCase();
    if (!unitPosition && short && !building) unitPosition = int(short[2], 1);
    if (!block) block = 'A';
    if (!floorNumber) floorNumber = 1;
    if (!unitPosition) unitPosition = 1;
  }

  return {
    block: block || (isLand ? 'Block A' : 'A'),
    floorNumber: floorNumber || 1,
    unitPosition: unitPosition || 1,
    roadNo: isLand ? (roadNo || 1) : (roadNo || null),
    isLand,
  };
}

function previewBuildingNote(opts = {}) {
  const units = planBuildingUnits(opts);
  if (!units.length) return '';
  const first = units[0].flatLandNo;
  const last = units[units.length - 1].flatLandNo;
  const n = units.length;
  return `Will auto-create ${n} available flat${n === 1 ? '' : 's'} (${first} to ${last}) ready for sale`;
}

function previewLandNote(opts = {}) {
  const plots = planLandPlots(opts);
  if (!plots.length) return '';
  const first = plots[0].flatLandNo;
  const last = plots[plots.length - 1].flatLandNo;
  const n = plots.length;
  return `Will auto-create ${n} available plot${n === 1 ? '' : 's'} (${first} to ${last}) ready for sale`;
}

function nextFlatCode(index = 0) {
  const stamp = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `F${stamp}${String(index).padStart(3, '0')}${rand}`;
}

function shouldAutoGenerateBuilding(body = {}, project = {}) {
  const floors = int(body.floors ?? project.floors, 0);
  return floors >= 1;
}

function shouldAutoGenerateLand(body = {}, project = {}) {
  const total = int(body.totalPlots ?? project.totalPlots, 0);
  const perRoad = int(body.plotsPerRoad, 0);
  const roads = Math.max(1, int(body.roads ?? project.roads, 1));
  return total > 0 || perRoad * roads > 0;
}

async function existingNumbersForProject(Flat, projectId) {
  const rows = await Flat.findAll({
    where: { projectId },
    attributes: ['flatLandNo'],
  });
  return rows.map((r) => r.flatLandNo);
}

async function createPlannedUnits(Flat, projectId, planned) {
  if (!planned.length) return [];
  const payload = planned.map((row, i) => ({
    code: nextFlatCode(i + 1),
    projectId,
    flatLandNo: row.flatLandNo,
    unit: row.unit,
    status: 'Available',
    block: row.block || null,
    floorNumber: row.floorNumber || null,
    unitPosition: row.unitPosition || null,
    roadNo: row.roadNo || null,
    size: num(row.size),
    plotSize: row.plotSize != null ? num(row.plotSize) : null,
    plotSizeUnit: row.plotSizeUnit || null,
    isCorner: Boolean(row.isCorner),
    price: num(row.price),
    parkingCost: num(row.parkingCost),
    utilityCharge: num(row.utilityCharge),
    subtotal: num(row.subtotal),
    grandTotal: num(row.grandTotal),
    bedroom: int(row.bedroom, 0),
    bathroom: int(row.bathroom, 0),
    balcony: row.balcony || '',
    facing: row.facing || '',
    customer: '',
  }));
  return Flat.bulkCreate(payload);
}

async function autoGenerateUnitsForProject(project, body = {}) {
  const Flat = require('../models/Flat');
  const category = project.category === 'Land' ? 'Land' : 'Building';
  let planned = [];
  if (category === 'Building' && shouldAutoGenerateBuilding(body, project)) {
    planned = planBuildingUnits({
      floors: body.floors ?? project.floors,
      parking: body.parkingNote ?? project.parkingNote,
      unitsPerFloor: body.unitsPerFloor ?? project.unitsPerFloor ?? 1,
      blocks: body.blocks ?? project.blocks ?? 'A',
      size: body.defaultFlatSize ?? body.defaultSize ?? project.defaultSize,
      rate: body.defaultRate ?? project.defaultRate,
      parkingCharge: body.defaultParkingCharge ?? project.defaultParkingCharge,
      utilityCharge: body.defaultUtilityCharge ?? project.defaultUtilityCharge,
    });
  } else if (category === 'Land' && shouldAutoGenerateLand(body, project)) {
    planned = planLandPlots({
      sector: body.blocks ?? body.sector ?? project.blocks ?? 'Block A',
      roads: body.roads ?? project.roads ?? 1,
      totalPlots: body.totalPlots ?? project.totalPlots,
      plotsPerRoad: body.plotsPerRoad,
      plotSize: body.defaultPlotSize ?? body.plotSize ?? body.defaultSize ?? project.defaultSize,
      plotSizeUnit: body.plotSizeUnit ?? project.plotSizeUnit ?? 'Katha',
      rate: body.defaultRate ?? project.defaultRate,
    });
  }
  if (!planned.length) return { created: 0, skipped: 0, units: [] };
  const existing = await existingNumbersForProject(Flat, project.id);
  const { kept, skipped } = skipExistingNumbers(planned, existing);
  const units = await createPlannedUnits(Flat, project.id, kept);
  return { created: units.length, skipped: skipped.length, units };
}

module.exports = {
  parkingKind,
  parkingUsesGround,
  residentialFloorCount,
  parseBlocks,
  formatBuildingNo,
  planBuildingUnits,
  planLandPlots,
  skipExistingNumbers,
  inferFlatStructure,
  previewBuildingNote,
  previewLandNote,
  shouldAutoGenerateBuilding,
  shouldAutoGenerateLand,
  autoGenerateUnitsForProject,
  createPlannedUnits,
  existingNumbersForProject,
  moneyTotals,
  nextFlatCode,
};
