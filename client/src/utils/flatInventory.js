export function int(v, fallback = 0) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function parkingUsesGround(parking) {
  return /ground/i.test(String(parking || ''));
}

export function residentialFloorCount(floors, parking) {
  const n = Math.max(0, int(floors, 0));
  if (n < 1) return 0;
  if (parkingUsesGround(parking)) return Math.max(1, n - 1);
  return n;
}

export function parseBlocks(value, fallback = 'A') {
  const raw = String(value == null || value === '' ? fallback : value)
    .split(/[,/|]+/)
    .map((part) => part.replace(/^block\s+/i, '').trim())
    .filter(Boolean);
  return raw.length ? raw : [fallback];
}

function padUnit(unit) {
  return String(Math.max(1, int(unit, 1))).padStart(2, '0');
}

export function formatBuildingNo(block, floor, unit, format = '{Block}-{Floor}0{Unit}') {
  const unitPad = padUnit(unit);
  if (String(format).includes('{Floor}0{Unit}')) {
    return String(format)
      .replaceAll('{Block}', String(block))
      .replaceAll('{Floor}0{Unit}', `${floor}${unitPad}`)
      .replaceAll('{Floor}', String(floor))
      .replaceAll('{Unit}', unitPad);
  }
  return String(format)
    .replaceAll('{Block}', String(block))
    .replaceAll('{Floor}', String(floor))
    .replaceAll('{Unit}', unitPad);
}

export function planBuildingUnits(opts = {}) {
  const floors = residentialFloorCount(opts.floors, opts.parking || opts.parkingNote);
  const unitsPerFloor = Math.max(1, int(opts.unitsPerFloor, 1));
  const blocks = parseBlocks(opts.blocks, 'A');
  const units = [];
  for (const block of blocks) {
    for (let floor = 1; floor <= floors; floor += 1) {
      for (let unit = 1; unit <= unitsPerFloor; unit += 1) {
        units.push({
          block,
          floorNumber: floor,
          unitPosition: unit,
          flatLandNo: formatBuildingNo(block, floor, unit, opts.numberingFormat),
        });
      }
    }
  }
  return units;
}

export function planLandPlots(opts = {}) {
  const roads = Math.max(1, int(opts.roads, 1));
  const plotsPerRoad = Math.max(0, int(opts.plotsPerRoad, 0));
  let total = Math.max(0, int(opts.totalPlots, 0));
  if (!total && plotsPerRoad) total = plotsPerRoad * roads;
  const start = Math.max(1, int(opts.startNumber, 101));
  const plots = [];
  for (let i = 1; i <= total; i += 1) {
    plots.push({ flatLandNo: `P-${start + i - 1}`, unitPosition: i });
  }
  return plots;
}

export function previewBuildingNote(opts = {}) {
  const units = planBuildingUnits(opts);
  if (!units.length) return '';
  return `Will auto-create ${units.length} available flat${units.length === 1 ? '' : 's'} (${units[0].flatLandNo} to ${units[units.length - 1].flatLandNo}) ready for sale`;
}

export function previewLandNote(opts = {}) {
  const plots = planLandPlots(opts);
  if (!plots.length) return '';
  return `Will auto-create ${plots.length} available plot${plots.length === 1 ? '' : 's'} (${plots[0].flatLandNo} to ${plots[plots.length - 1].flatLandNo}) ready for sale`;
}

export function inferFlatStructure(flat = {}) {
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

export const BOARD_STATUS = {
  Available: { tile: 'bg-emerald-500 text-white border-emerald-600', pill: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  Booked: { tile: 'bg-amber-500 text-white border-amber-600', pill: 'bg-amber-100 text-amber-900', dot: 'bg-amber-500' },
  Due: { tile: 'bg-amber-500 text-white border-amber-600', pill: 'bg-amber-100 text-amber-900', dot: 'bg-amber-500' },
  Sold: { tile: 'bg-rose-500 text-white border-rose-600', pill: 'bg-rose-100 text-rose-800', dot: 'bg-rose-500' },
  Hold: { tile: 'bg-sky-500 text-white border-sky-600', pill: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500' },
};

export function statusStyle(status) {
  return BOARD_STATUS[status] || BOARD_STATUS.Available;
}

export function plotSizeLabel(flat) {
  const size = flat?.plotSize || flat?.size;
  if (!size) return '—';
  const unit = flat?.plotSizeUnit || '';
  return unit ? `${size} ${unit}` : String(size);
}
