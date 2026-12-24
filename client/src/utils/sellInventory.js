const VIEW_KEY = 'sell.available.view';

export const money = (v) => `\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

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
    if (stored === 'list' || stored === 'table') return 'list';
    return 'stack';
  } catch {
    return 'stack';
  }
}

export function storeView(view) {
  try {
    window.localStorage.setItem(VIEW_KEY, view === 'list' ? 'list' : 'stack');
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
  { id: 'floor-asc', label: 'Floor' },
  { id: 'price-asc', label: 'Price: Low–High' },
  { id: 'price-desc', label: 'Price: High–Low' },
  { id: 'size-desc', label: 'Size' },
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

export function floorTag(item) {
  if (item?.kind === 'plot') return item.roadNo ? `R${item.roadNo}` : 'Plot';
  if (item?.kind === 'land') return 'Land';
  if (item?.floorNumber) return `F${item.floorNumber}`;
  return '—';
}

export function unitMetaLine(item) {
  return [item?.sizeLabel, rateLabel(item)].filter(Boolean).join(' · ');
}

export function blockLabel(item) {
  if (!item?.block) return '';
  if (item.kind === 'plot') return item.block;
  return String(item.block).replace(/^block\s+/i, '');
}

export function stackingPlan(items, sort = 'floor-asc') {
  const flats = [];
  const plots = [];
  const whole = [];
  (items || []).forEach((item) => {
    if (item.kind === 'flat') flats.push(item);
    else if (item.kind === 'plot') plots.push(item);
    else whole.push(item);
  });

  const byFloor = new Map();
  flats.forEach((item) => {
    const floor = Number(item.floorNumber) || 0;
    if (!byFloor.has(floor)) byFloor.set(floor, []);
    byFloor.get(floor).push(item);
  });

  const floorRows = [...byFloor.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([floor, units]) => ({
      floor,
      tag: floor ? `F${floor}` : '—',
      units: sortItems(units, sort === 'floor-asc' ? 'name' : sort),
    }));

  const maxPerFloor = floorRows.reduce((max, row) => Math.max(max, row.units.length), 0);
  const singlePerFloor = flats.length > 1 && maxPerFloor <= 1;

  const elevation = singlePerFloor
    ? [...flats].sort((a, b) => (Number(b.floorNumber) || 0) - (Number(a.floorNumber) || 0)
      || String(a.label).localeCompare(String(b.label), undefined, { numeric: true }))
    : [];

  const plotRows = [];
  const plotIndex = new Map();
  sortItems(plots, sort).forEach((item) => {
    const key = item.roadNo ? `road-${item.roadNo}` : 'plots';
    if (!plotIndex.has(key)) {
      const row = { key, tag: item.roadNo ? `R${item.roadNo}` : 'Plots', units: [] };
      plotIndex.set(key, row);
      plotRows.push(row);
    }
    plotIndex.get(key).units.push(item);
  });

  return {
    flats,
    plots,
    whole: plots.length ? [] : whole,
    floorRows,
    elevation,
    plotRows,
    singlePerFloor,
    maxPerFloor,
  };
}

export function occupancyParts(counts) {
  const available = Number(counts?.available) || 0;
  const booked = Number(counts?.booked) || 0;
  const hold = Number(counts?.hold) || 0;
  const sold = Number(counts?.sold) || 0;
  const total = Number(counts?.total) || (available + booked + hold + sold);
  return {
    total,
    parts: [
      { key: 'available', label: 'Available', value: available, color: '#10B981' },
      { key: 'hold', label: 'Hold', value: hold, color: '#0EA5E9' },
      { key: 'booked', label: 'Due', value: booked, color: '#F59E0B' },
      { key: 'sold', label: 'Sold', value: sold, color: '#F43F5E' },
    ],
  };
}

export function unitStatusTone(status) {
  const key = String(status || 'Available');
  if (key === 'Hold') {
    return { bar: 'bg-sky-500', card: 'border-sky-200 bg-sky-50 hover:border-sky-300', dot: 'bg-sky-500' };
  }
  if (key === 'Booked' || key === 'Due') {
    return { bar: 'bg-amber-500', card: 'border-amber-200 bg-amber-50 hover:border-amber-300', dot: 'bg-amber-500' };
  }
  if (key === 'Sold') {
    return { bar: 'bg-rose-500', card: 'border-rose-200 bg-rose-50 hover:border-rose-300', dot: 'bg-rose-500' };
  }
  return { bar: 'bg-emerald-500', card: 'border-emerald-200 bg-emerald-50 hover:border-emerald-300', dot: 'bg-emerald-500' };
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

export async function copyQuote(item) {
  const text = quoteText(item);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  return text;
}
