const VIEW_KEY = 'sell.available.view';

export const money = (v) => `\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export function compactMoney(value) {
  const n = Math.abs(Number(value) || 0);
  if (!(n > 0)) return '';
  const trim = (x) => String(x).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  if (n >= 10000000) return `\u09f3${trim((n / 10000000).toFixed(2))} Cr`;
  if (n >= 100000) return `\u09f3${trim((n / 100000).toFixed(2))}L`;
  return money(n);
}

export function rateLabel(item) {
  if (!item?.rate) return '';
  const unit = item.rateUnit || (item.kind === 'flat' ? 'sft' : 'unit');
  return `${money(item.rate)} / ${unit}`;
}

export function amountOf(item) {
  return Number(item?.price || item?.cost || 0) || 0;
}

export function amountLabel(item) {
  if (item?.price) return money(item.price);
  if (item?.cost) return `Cost ${money(item.cost)}`;
  return 'Price on request';
}

export function readStoredView() {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY);
    return stored === 'table' ? 'table' : 'board';
  } catch {
    return 'board';
  }
}

export function storeView(view) {
  try {
    window.localStorage.setItem(VIEW_KEY, view === 'table' ? 'table' : 'board');
  } catch {
    /* ignore quota / private mode */
  }
}

export function matchesSearch(item, query) {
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
    item.floorNumber ? `Floor ${item.floorNumber}` : '',
    item.floorNumber ? `F${item.floorNumber}` : '',
    item.roadNo ? `Road ${item.roadNo}` : '',
  ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
}

export const SORTS = [
  { id: 'floor-asc', label: 'Floor: Low \u2192 High' },
  { id: 'price-asc', label: 'Price: Low \u2192 High' },
  { id: 'price-desc', label: 'Price: High \u2192 Low' },
  { id: 'size-desc', label: 'Size: Large \u2192 Small' },
  { id: 'name', label: 'Unit name' },
];

function floorValue(item) {
  if (item.kind === 'land') return 9999;
  if (item.roadNo) return Number(item.roadNo);
  if (item.floorNumber) return Number(item.floorNumber);
  return 9998;
}

export function sortItems(items, sort) {
  const rows = [...(items || [])];
  rows.sort((a, b) => {
    if (sort === 'price-asc') return amountOf(a) - amountOf(b) || String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
    if (sort === 'price-desc') return amountOf(b) - amountOf(a) || String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
    if (sort === 'size-desc') return (Number(b.sizeValue) || 0) - (Number(a.sizeValue) || 0);
    if (sort === 'name') return String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
    const byFloor = floorValue(a) - floorValue(b);
    if (byFloor) return byFloor;
    return String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
  });
  return rows;
}

export function groupByProject(items, projectMeta = []) {
  const meta = new Map((projectMeta || []).map((p) => [String(p.id), p]));
  const groups = [];
  const index = new Map();
  (items || []).forEach((item) => {
    const key = String(item.projectId || item.projectName || 'unknown');
    if (!index.has(key)) {
      const info = meta.get(String(item.projectId)) || {};
      const group = {
        key,
        projectId: item.projectId,
        name: item.projectName || 'Project',
        code: item.projectCode || '',
        location: item.location || info.location || '',
        category: item.projectCategory || info.category || '',
        availability: info.availability || null,
        items: [],
      };
      index.set(key, group);
      groups.push(group);
    }
    index.get(key).items.push(item);
  });
  groups.forEach((group) => {
    const hasPlots = group.items.some((i) => i.kind === 'plot');
    const prices = group.items
      .filter((i) => !(hasPlots && i.kind === 'land'))
      .map(amountOf)
      .filter((n) => n > 0);
    group.count = group.items.length;
    group.flats = group.items.filter((i) => i.kind === 'flat').length;
    group.land = group.items.filter((i) => i.type === 'land').length;
    group.startingPrice = prices.length ? Math.min(...prices) : null;
    group.maxPrice = prices.length ? Math.max(...prices) : null;
    group.floors = [...new Set(group.items.map((i) => i.floorNumber).filter(Boolean))].sort((a, b) => a - b);
    group.roads = [...new Set(group.items.map((i) => i.roadNo).filter(Boolean))].sort((a, b) => a - b);
  });
  return groups;
}

export function groupByLevel(items) {
  const levels = [];
  const index = new Map();
  (items || []).forEach((item) => {
    let key = 'other';
    let label = 'Units';
    if (item.kind === 'land') {
      key = 'whole';
      label = 'Whole land';
    } else if (item.kind === 'plot') {
      key = item.roadNo ? `road-${item.roadNo}` : 'plots';
      label = item.roadNo ? `Road ${item.roadNo}` : 'Plots';
    } else if (item.floorNumber) {
      key = `floor-${item.floorNumber}`;
      label = `Floor ${item.floorNumber}`;
    }
    if (!index.has(key)) {
      const level = { key, label, items: [] };
      index.set(key, level);
      levels.push(level);
    }
    index.get(key).items.push(item);
  });
  return levels;
}

export function quoteText(item) {
  if (!item) return '';
  const loc = item.location ? ` (${item.location})` : '';
  const price = item.price
    ? `${money(item.price)}${item.rate ? ` (${money(item.rate)}/${item.rateUnit || 'sft'})` : ''}`
    : (item.cost ? `Cost ${money(item.cost)}` : '');
  return [
    item.label,
    `${item.projectName || ''}${loc}`.trim(),
    item.floorLabel,
    item.sizeLabel,
    price,
  ].filter(Boolean).join(' | ');
}

export const PROJECT_PALETTES = [
  {
    banner: 'linear-gradient(135deg, #0f6e7c 0%, #0d5965 48%, #0b6a4c 100%)',
    chip: '#d3ecef',
    accent: '#0f6e7c',
    tile: 'from-emerald-50 via-white to-petrol-50',
    bar: '#16a473',
  },
  {
    banner: 'linear-gradient(135deg, #b45309 0%, #d97706 46%, #0c855d 100%)',
    chip: '#feedc8',
    accent: '#d97706',
    tile: 'from-amber-50 via-white to-emerald-50',
    bar: '#f59e0b',
  },
  {
    banner: 'linear-gradient(135deg, #9f1239 0%, #be123c 42%, #0f6e7c 100%)',
    chip: '#ffe4e6',
    accent: '#e11d48',
    tile: 'from-rose-50 via-white to-petrol-50',
    bar: '#fb7185',
  },
  {
    banner: 'linear-gradient(135deg, #0c4851 0%, #0f6e7c 50%, #d67c08 100%)',
    chip: '#edf7f8',
    accent: '#0d5965',
    tile: 'from-petrol-50 via-white to-amber-50',
    bar: '#1a8291',
  },
];

export function paletteFor(index) {
  return PROJECT_PALETTES[Math.abs(Number(index) || 0) % PROJECT_PALETTES.length];
}

export const GROUP_PREVIEW = 8;
