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

function sizeLabel(flat, land) {
  if (land) {
    const size = flat.plotSize || flat.size;
    if (!size) return '';
    const unit = flat.plotSizeUnit || '';
    return unit ? `${size} ${unit}` : String(size);
  }
  return num(flat.size) > 0 ? `${flat.size} sft` : '';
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
  ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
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
    const land = isLandUnit(flat, project);
    const structure = inferFlatStructure(flat);
    const price = unitPrice(flat);
    items.push({
      id: `unit-${flat.id}`,
      kind: land ? 'plot' : 'flat',
      type: land ? 'land' : 'flat',
      unitId: flat.id,
      projectId: flat.projectId || project?.id || null,
      projectName: project?.name || '',
      projectCode: project?.code || '',
      location: project?.location || '',
      label: unitLabel(flat, land),
      flatLandNo: flat.flatLandNo || flat.code || '',
      floorLabel: floorLabel(flat, structure),
      sizeLabel: sizeLabel(flat, land),
      price: price > 0 ? price : null,
      cost: null,
      status: 'Available',
      soldStatus: null,
      sellHref: `/inventory-module/flat-sale/add?projectId=${flat.projectId || ''}&flatId=${flat.id}`,
      sellLabel: land ? 'Sell land' : 'Sell flat',
    });
  });

  (projects || []).forEach((project) => {
    if (project.category !== 'Land') return;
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
    items.push({
      id: `land-${project.id}`,
      kind: 'land',
      type: 'land',
      unitId: null,
      projectId: project.id,
      projectName: project.name || '',
      projectCode: project.code || '',
      location: project.location || '',
      label: 'Whole land',
      flatLandNo: '',
      floorLabel: '',
      sizeLabel: sizeLabelText,
      price: null,
      cost: cost > 0 ? cost : null,
      status: 'Available',
      soldStatus,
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
    projectOptions.push({
      id,
      name: item.projectName,
      code: item.projectCode,
    });
  });
  projectOptions.sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const flatsCount = items.filter((i) => i.kind === 'flat').length;
  const landCount = items.filter((i) => i.type === 'land').length;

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
};
