// Available flats, land plots, and unsold land projects for the Sell dashboard.
// Status rules match Flats & plots (unit status Available) and land deals
// (soldStatusOf: Not sold / Part sold). No database access here.
const { inferFlatStructure } = require('./flatInventoryBoard');
const { soldStatusOf, areaLabel } = require('./landDeal');
const { isFlatAvailable } = require('./saleSafety');

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function isLandUnit(flat, project) {
  if (project && project.category === 'Land') return true;
  return Boolean(inferFlatStructure(flat).isLand);
}

function unitPrice(flat) {
  const grand = num(flat.grandTotal);
  if (grand > 0) return grand;
  const size = num(flat.size || flat.plotSize);
  const rate = num(flat.price);
  const extras = num(flat.parkingCost) + num(flat.utilityCharge);
  const computed = rate * (size || 1) + extras;
  return computed > 0 ? computed : (rate > 0 ? rate : 0);
}

function formatSizeNumber(value) {
  const n = num(value);
  if (!(n > 0)) return '';
  return n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function sizeLabel(flat, land) {
  if (land) {
    const size = flat.plotSize || flat.size;
    if (!size) return '';
    const unit = flat.plotSizeUnit || '';
    const pretty = formatSizeNumber(size) || String(size);
    return unit ? `${pretty} ${unit}` : pretty;
  }
  return num(flat.size) > 0 ? `${formatSizeNumber(flat.size)} sft` : '';
}

function remainingLandArea(project, sales) {
  const area = num(project.areaValue);
  if (!(area > 0)) return null;
  const rows = Array.isArray(sales) ? sales : [];
  if (rows.some((s) => s && (s.whole === true || s.whole === 1 || s.whole === 'true'))) return 0;
  const sold = rows.reduce((sum, s) => sum + num(s?.saleArea), 0);
  return Math.max(0, Math.round((area - sold) * 10000) / 10000);
}

function floorLabel(flat, structure) {
  if (structure.isLand) {
    return structure.roadNo ? `Road ${structure.roadNo}` : '';
  }
  return structure.floorNumber ? `Floor ${structure.floorNumber}` : '';
}

function unitLabel(flat, land) {
  const no = String(flat.flatLandNo || flat.code || '').trim();
  if (land) return no ? `Plot ${no.replace(/^plot\s+/i, '')}` : 'Plot';
  if (!no) return 'Flat';
  return /^flat\s+/i.test(no) ? no : `Flat ${no}`;
}

function unitRate(price, size) {
  const amount = num(price);
  const qty = num(size);
  if (!(amount > 0) || !(qty > 0)) return null;
  return Math.round(amount / qty);
}

function rateUnitFor(land, plotSizeUnit, areaUnit) {
  if (!land) return 'sft';
  const unit = String(plotSizeUnit || areaUnit || '').trim();
  return unit || 'unit';
}

function compactBdt(value) {
  const n = Math.abs(num(value));
  if (!(n > 0)) return '';
  const trim = (x) => String(x).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  if (n >= 10000000) return `৳${trim((n / 10000000).toFixed(2))} Cr`;
  if (n >= 100000) return `৳${trim((n / 100000).toFixed(2))}L`;
  return `৳${Math.round(n).toLocaleString('en-IN')}`;
}

function textOrEmpty(v) {
  const s = String(v == null ? '' : v).trim();
  return s;
}

function intOrNull(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function matchesSearch(item, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return [
    item.projectName,
    item.projectCode,
    item.label,
    item.flatLandNo,
    item.floorLabel,
    item.location,
    item.sizeLabel,
    item.kind,
    item.block,
    item.facing,
    item.roadNo ? `Road ${item.roadNo}` : '',
    item.floorNumber ? `Floor ${item.floorNumber}` : '',
    item.floorNumber ? `F${item.floorNumber}` : '',
  ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
}

function inventoryStatusOf(flat) {
  const status = String(flat?.status || '');
  if (status === 'Sold') return 'sold';
  if (status === 'Booked') return 'booked';
  if (status === 'Hold') return 'hold';
  if (isFlatAvailable(flat)) return 'available';
  return 'other';
}

function nextHoldStatus(current, hold) {
  const status = String(current || '');
  if (hold) {
    if (status !== 'Available') {
      return { ok: false, message: 'Only available units can be placed on hold.' };
    }
    return { ok: true, status: 'Hold' };
  }
  if (status !== 'Hold') {
    return { ok: false, message: 'This unit is not on hold.' };
  }
  return { ok: true, status: 'Available' };
}

function projectAvailability(project, flats, sales) {
  const rows = (flats || []).filter((f) => Number(f.projectId) === Number(project.id));
  const counts = { available: 0, booked: 0, hold: 0, sold: 0, total: rows.length };
  rows.forEach((flat) => {
    const key = inventoryStatusOf(flat);
    if (counts[key] != null) counts[key] += 1;
  });
  if (project.category === 'Land') {
    const soldStatus = soldStatusOf(project, sales || []);
    counts.total += 1;
    if (soldStatus === 'Sold') counts.sold += 1;
    else counts.available += 1;
  }
  return counts;
}

function buildAvailableInventory({ projects = [], flats = [], landSales = [] } = {}) {
  const projectById = new Map((projects || []).map((p) => [Number(p.id), p]));
  const salesByProject = new Map();
  (landSales || []).forEach((sale) => {
    const id = Number(sale.projectId);
    if (!salesByProject.has(id)) salesByProject.set(id, []);
    salesByProject.get(id).push(sale);
  });

  const items = [];

  (flats || []).forEach((flat) => {
    if (!isFlatAvailable(flat)) return;
    const project = projectById.get(Number(flat.projectId)) || flat.project || null;
    if (project?.sellingFinishedAt) return;
    const land = isLandUnit(flat, project);
    const structure = inferFlatStructure(flat);
    const price = unitPrice(flat);
    const sizeValue = land ? num(flat.plotSize || flat.size) : num(flat.size);
    const sizeUnit = land ? (flat.plotSizeUnit || '') : (num(flat.size) > 0 ? 'sft' : '');
    const rate = unitRate(price, sizeValue);
    const block = textOrEmpty(flat.block || structure.block);
    const floorNumber = intOrNull(flat.floorNumber || structure.floorNumber);
    const unitPosition = intOrNull(flat.unitPosition || structure.unitPosition);
    const roadNo = intOrNull(flat.roadNo || structure.roadNo);
    items.push({
      id: `unit-${flat.id}`,
      kind: land ? 'plot' : 'flat',
      type: land ? 'land' : 'flat',
      unitId: flat.id,
      projectId: flat.projectId || project?.id || null,
      projectName: project?.name || '',
      projectCode: project?.code || '',
      projectCategory: project?.category || (land ? 'Land' : 'Building'),
      location: project?.location || '',
      description: textOrEmpty(project?.description),
      label: unitLabel(flat, land),
      flatLandNo: flat.flatLandNo || flat.code || '',
      floorLabel: floorLabel(flat, structure),
      sizeLabel: sizeLabel(flat, land),
      sizeValue: sizeValue > 0 ? sizeValue : null,
      sizeUnit,
      price: price > 0 ? price : null,
      priceCompact: price > 0 ? compactBdt(price) : '',
      rate,
      rateUnit: rateUnitFor(land, flat.plotSizeUnit, project?.areaUnit),
      cost: null,
      status: 'Available',
      soldStatus: null,
      holdable: true,
      block,
      floorNumber,
      unitPosition,
      roadNo,
      bedroom: num(flat.bedroom) || null,
      bathroom: num(flat.bathroom) || null,
      drawing: textOrEmpty(flat.drawing),
      dining: textOrEmpty(flat.dining),
      kitchen: textOrEmpty(flat.kitchen),
      balcony: textOrEmpty(flat.balcony),
      parking: textOrEmpty(flat.parking),
      basement: textOrEmpty(flat.basement),
      facing: textOrEmpty(flat.facing),
      amenities: textOrEmpty(flat.amenities),
      isCorner: Boolean(flat.isCorner),
      parkingCost: num(flat.parkingCost) || null,
      utilityCharge: num(flat.utilityCharge) || null,
      sellHref: `/inventory-module/flat-sale/add?projectId=${flat.projectId || ''}&flatId=${flat.id}`,
      sellLabel: land ? 'Sell land' : 'Sell flat',
    });
  });

  (projects || []).forEach((project) => {
    if (project.category !== 'Land') return;
    if (project.sellingFinishedAt) return;
    const sales = salesByProject.get(Number(project.id)) || [];
    const soldStatus = soldStatusOf(project, sales);
    if (soldStatus === 'Sold') return;
    const remaining = remainingLandArea(project, sales);
    const totalArea = areaLabel(project.areaValue, project.areaUnit);
    const remainingLabel = remaining != null
      ? areaLabel(remaining, project.areaUnit)
      : totalArea;
    const sizeLabelText = soldStatus === 'Part sold' && remainingLabel
      ? `${remainingLabel} left`
      : (totalArea || remainingLabel || '');
    const cost = num(project.purchasePrice);
    const sizeValue = remaining != null ? remaining : num(project.areaValue);
    const rate = unitRate(cost, sizeValue);
    items.push({
      id: `land-${project.id}`,
      kind: 'land',
      type: 'land',
      unitId: null,
      projectId: project.id,
      projectName: project.name || '',
      projectCode: project.code || '',
      projectCategory: 'Land',
      location: project.location || '',
      description: textOrEmpty(project.description || project.dealNote),
      label: 'Whole land',
      flatLandNo: '',
      floorLabel: '',
      sizeLabel: sizeLabelText,
      sizeValue: sizeValue > 0 ? sizeValue : null,
      sizeUnit: project.areaUnit || '',
      price: null,
      priceCompact: '',
      rate,
      rateUnit: rateUnitFor(true, '', project.areaUnit),
      cost: cost > 0 ? cost : null,
      costCompact: cost > 0 ? compactBdt(cost) : '',
      status: 'Available',
      soldStatus,
      holdable: false,
      block: '',
      floorNumber: null,
      unitPosition: null,
      roadNo: null,
      bedroom: null,
      bathroom: null,
      drawing: '',
      dining: '',
      kitchen: '',
      balcony: '',
      parking: '',
      basement: '',
      facing: '',
      amenities: '',
      isCorner: false,
      parkingCost: null,
      utilityCharge: null,
      sellHref: `/sell/land?projectId=${project.id}`,
      sellLabel: 'Sell land',
    });
  });

  items.sort((a, b) => {
    const typeOrder = { flat: 0, plot: 1, land: 2 };
    const byType = (typeOrder[a.kind] ?? 9) - (typeOrder[b.kind] ?? 9);
    if (byType) return byType;
    const byProject = String(a.projectName).localeCompare(String(b.projectName));
    if (byProject) return byProject;
    return String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
  });

  const projectOptions = [];
  const seen = new Set();
  items.forEach((item) => {
    const id = item.projectId;
    if (!id || seen.has(id)) return;
    seen.add(id);
    const projectItems = items.filter((row) => Number(row.projectId) === Number(id));
    const hasPlots = projectItems.some((row) => row.kind === 'plot');
    const prices = projectItems
      .filter((row) => !(hasPlots && row.kind === 'land'))
      .map((row) => num(row.price || row.cost))
      .filter((n) => n > 0);
    const project = projectById.get(Number(id));
    const availability = project
      ? projectAvailability(project, flats, salesByProject.get(Number(id)) || [])
      : { available: projectItems.length, booked: 0, hold: 0, sold: 0, total: projectItems.length };
    projectOptions.push({
      id,
      name: item.projectName,
      code: item.projectCode,
      location: item.location,
      category: item.projectCategory,
      available: projectItems.length,
      startingPrice: prices.length ? Math.min(...prices) : null,
      maxPrice: prices.length ? Math.max(...prices) : null,
      availability,
    });
  });
  projectOptions.sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const flatsCount = items.filter((i) => i.kind === 'flat').length;
  const landCount = items.filter((i) => i.type === 'land').length;
  const plotProjectIds = new Set(items.filter((i) => i.kind === 'plot').map((i) => Number(i.projectId)));
  const priced = items
    .filter((i) => !(i.kind === 'land' && plotProjectIds.has(Number(i.projectId))))
    .map((i) => num(i.price || i.cost))
    .filter((n) => n > 0);
  const totalValue = priced.reduce((sum, n) => sum + n, 0);

  const unitCounts = { available: 0, booked: 0, hold: 0, sold: 0, total: 0 };
  (flats || []).forEach((flat) => {
    unitCounts.total += 1;
    const key = inventoryStatusOf(flat);
    if (unitCounts[key] != null) unitCounts[key] += 1;
  });
  (projects || []).forEach((project) => {
    if (project.category !== 'Land') return;
    unitCounts.total += 1;
    const soldStatus = soldStatusOf(project, salesByProject.get(Number(project.id)) || []);
    if (soldStatus === 'Sold') unitCounts.sold += 1;
    else unitCounts.available += 1;
  });

  return {
    items,
    projects: projectOptions,
    counts: {
      all: items.length,
      flats: flatsCount,
      land: landCount,
      plots: items.filter((i) => i.kind === 'plot').length,
      landProjects: items.filter((i) => i.kind === 'land').length,
    },
    totals: {
      units: items.length,
      value: totalValue > 0 ? totalValue : 0,
      valueCompact: totalValue > 0 ? compactBdt(totalValue) : '',
      startingPrice: priced.length ? Math.min(...priced) : null,
    },
    inventory: unitCounts,
  };
}

function filterAvailableInventory(inventory, { type, projectId, search } = {}) {
  const items = (inventory?.items || []).filter((item) => {
    if (type === 'flat' && item.kind !== 'flat') return false;
    if (type === 'land' && item.type !== 'land') return false;
    if (projectId && String(item.projectId) !== String(projectId)) return false;
    return matchesSearch(item, search);
  });
  return { ...inventory, items };
}

module.exports = {
  isLandUnit,
  unitPrice,
  remainingLandArea,
  buildAvailableInventory,
  filterAvailableInventory,
  matchesSearch,
  nextHoldStatus,
  compactBdt,
  unitRate,
};
