import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2, ChevronDown, ChevronUp, Copy, Landmark, LayoutGrid, MapPin,
  Search, Table2, Wallet,
} from 'lucide-react';
import api from '../../api/axios';
import {
  ConfirmDialog, Toast, btnOutline, btnPrimary, cardClass, inputClass, useToast,
} from '../inventory/AdjustmentKit';
import UnitDrawer from './UnitDrawer';
import {
  GROUP_PREVIEW,
  SORTS,
  amountLabel,
  compactMoney,
  groupByLevel,
  groupByProject,
  matchesSearch,
  money,
  paletteFor,
  quoteText,
  rateLabel,
  readStoredView,
  sortItems,
  storeView,
} from '../../utils/sellInventory';

const TYPE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'flat', label: 'Flats' },
  { id: 'land', label: 'Land' },
];

function BuildingArt() {
  return (
    <svg viewBox="0 0 160 88" className="h-16 w-28 opacity-30" aria-hidden>
      <rect x="18" y="22" width="52" height="62" rx="3" fill="white" />
      <rect x="78" y="8" width="64" height="76" rx="3" fill="white" />
      {[0, 1, 2, 3].map((row) => [0, 1, 2].map((col) => (
        <rect key={`a${row}${col}`} x={26 + col * 14} y={30 + row * 12} width="8" height="7" rx="1" fill="#0f6e7c" />
      )))}
      {[0, 1, 2, 3, 4].map((row) => [0, 1, 2, 3].map((col) => (
        <rect key={`b${row}${col}`} x={86 + col * 13} y={16 + row * 12} width="8" height="7" rx="1" fill="#0f6e7c" />
      )))}
    </svg>
  );
}

function LandArt() {
  return (
    <svg viewBox="0 0 160 88" className="h-16 w-28 opacity-30" aria-hidden>
      <path d="M8 70 L40 28 L78 52 L112 18 L152 70 Z" fill="white" />
      <path d="M8 70 H152" stroke="white" strokeWidth="3" />
      <circle cx="118" cy="30" r="8" fill="white" />
    </svg>
  );
}

function AvailabilityBar({ availability }) {
  const total = Number(availability?.total) || 0;
  if (!(total > 0)) return null;
  const parts = [
    { key: 'available', color: '#34d399', value: availability.available },
    { key: 'booked', color: '#38bdf8', value: availability.booked },
    { key: 'hold', color: '#fbbf24', value: availability.hold },
    { key: 'sold', color: '#fb7185', value: availability.sold },
  ];
  return (
    <div className="mt-3">
      <div className="flex h-2 overflow-hidden rounded-full bg-white/20">
        {parts.map((part) => (
          part.value > 0 ? (
            <span key={part.key} style={{ width: `${(part.value / total) * 100}%`, background: part.color }} />
          ) : null
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-white/80">
        {availability.available || 0} available · {availability.booked || 0} booked · {availability.hold || 0} hold · {availability.sold || 0} sold
      </p>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, hint, tone }) {
  const tones = {
    emerald: 'from-emerald-500 to-teal-600',
    amber: 'from-amber-500 to-orange-500',
    petrol: 'from-petrol-600 to-petrol-800',
  };
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${tones[tone]} p-4 text-white shadow-sm`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">{label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
          {hint ? <p className="mt-1 text-xs text-white/80">{hint}</p> : null}
        </div>
        <span className="flex size-10 items-center justify-center rounded-xl bg-white/15">
          <Icon className="size-5" />
        </span>
      </div>
    </div>
  );
}

function MixBar({ inventory }) {
  const total = Number(inventory?.total) || 0;
  if (!(total > 0)) return null;
  const parts = [
    { key: 'Available', color: 'bg-emerald-400', value: inventory.available || 0 },
    { key: 'Booked', color: 'bg-sky-400', value: inventory.booked || 0 },
    { key: 'Hold', color: 'bg-amber-400', value: inventory.hold || 0 },
    { key: 'Sold', color: 'bg-rose-400', value: inventory.sold || 0 },
  ];
  return (
    <div className={`${cardClass} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800">Inventory mix</p>
        <p className="text-xs text-slate-500">{total} units tracked</p>
      </div>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
        {parts.map((part) => (
          part.value > 0 ? <span key={part.key} className={part.color} style={{ width: `${(part.value / total) * 100}%` }} /> : null
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
        {parts.map((part) => (
          <span key={part.key} className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${part.color}`} />
            {part.key} {part.value}
          </span>
        ))}
      </div>
    </div>
  );
}

function UnitTile({ item, onOpen, onCopy }) {
  const land = item.type === 'land';
  const floorBadge = item.kind === 'plot'
    ? (item.roadNo ? `R${item.roadNo}` : 'Plot')
    : (item.floorNumber ? `F${item.floorNumber}` : (item.kind === 'land' ? 'Land' : 'Unit'));
  return (
    <article
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${
        land
          ? 'border-amber-200 from-amber-50 via-white to-emerald-50 hover:shadow-amber-100'
          : 'border-emerald-100 from-emerald-50 via-white to-petrol-50 hover:shadow-emerald-100'
      }`}
      onClick={() => onOpen(item)}
    >
      <span className={`absolute inset-y-0 left-0 w-1.5 ${land ? 'bg-amber-500' : 'bg-emerald-500'}`} />
      <div className="flex items-start justify-between gap-2 pl-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${land ? 'bg-amber-500 text-white' : 'bg-petrol-700 text-white'}`}>
              {floorBadge}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Ready
            </span>
          </div>
          <p className="mt-2 truncate text-sm font-semibold text-slate-900">{item.label}</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {[item.block ? (item.kind === 'plot' ? item.block : `Block ${String(item.block).replace(/^block\s+/i, '')}`) : '', item.sizeLabel].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
        {land ? <Landmark className="size-5 text-amber-600" /> : <Building2 className="size-5 text-petrol-700" />}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5 pl-1.5">
        {item.sizeLabel ? <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">{item.sizeLabel}</span> : null}
        {rateLabel(item) ? <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">{rateLabel(item)}</span> : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2 pl-1.5">
        <div>
          <p className="text-base font-semibold tabular-nums text-slate-900">{item.price ? money(item.price) : amountLabel(item)}</p>
          {item.price ? <p className="text-[11px] text-slate-500">{compactMoney(item.price)}</p> : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-petrol-700"
            aria-label="Copy quote"
            onClick={(e) => { e.stopPropagation(); onCopy(item); }}
          >
            <Copy className="size-3.5" />
          </button>
          <Link
            to={item.sellHref}
            className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-petrol-800 ring-1 ring-petrol-200 transition group-hover:bg-petrol-700 group-hover:text-white group-hover:ring-petrol-700"
            onClick={(e) => e.stopPropagation()}
          >
            Sell →
          </Link>
        </div>
      </div>
    </article>
  );
}

function UnitRow({ item, onOpen, onCopy }) {
  const sub = item.kind === 'land'
    ? (item.location || 'Whole land')
    : [item.block ? (item.kind === 'plot' ? item.block : `Block ${String(item.block).replace(/^block\s+/i, '')}`) : item.projectCode, item.floorLabel].filter(Boolean).join(' · ');
  return (
    <tr className="group cursor-pointer border-t border-slate-100 hover:bg-petrol-50/60" onClick={() => onOpen(item)}>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-emerald-500" />
          <div>
            <p className="text-sm font-semibold text-slate-900">{item.label}</p>
            <p className="text-xs text-slate-500">{sub || '—'}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-sm tabular-nums text-slate-700">{item.sizeLabel || '—'}</td>
      <td className="px-4 py-3 text-sm tabular-nums text-slate-700">{rateLabel(item) || '—'}</td>
      <td className="px-4 py-3">
        <p className="text-sm font-semibold tabular-nums text-slate-900">{item.price ? money(item.price) : amountLabel(item)}</p>
        {item.price ? <p className="text-[11px] text-slate-500">{compactMoney(item.price)}</p> : null}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1.5">
          <button type="button" className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white" onClick={(e) => { e.stopPropagation(); onOpen(item); }}>
            Details
          </button>
          <button type="button" className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-petrol-700" aria-label="Copy quote" onClick={(e) => { e.stopPropagation(); onCopy(item); }}>
            <Copy className="size-3.5" />
          </button>
          <Link
            to={item.sellHref}
            className="rounded-lg border border-petrol-200 bg-white px-3 py-1.5 text-xs font-semibold text-petrol-800 transition group-hover:border-petrol-700 group-hover:bg-petrol-700 group-hover:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            Sell
          </Link>
        </div>
      </td>
    </tr>
  );
}

export default function AvailableInventory({ data, loading, onRefresh }) {
  const navigate = useNavigate();
  const [type, setType] = useState('all');
  const [projectId, setProjectId] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('floor-asc');
  const [view, setView] = useState(readStoredView);
  const [expanded, setExpanded] = useState({});
  const [floorPick, setFloorPick] = useState({});
  const [selected, setSelected] = useState(null);
  const [pendingHold, setPendingHold] = useState(null);
  const [holding, setHolding] = useState(false);
  const [toast, setToast] = useToast();

  const counts = data?.counts || { all: 0, flats: 0, land: 0 };
  const totals = data?.totals || {};
  const inventory = data?.inventory || null;

  useEffect(() => { storeView(view); }, [view]);

  const visible = useMemo(() => {
    const rows = (data?.items || []).filter((item) => {
      if (type === 'flat' && item.kind !== 'flat') return false;
      if (type === 'land' && item.type !== 'land') return false;
      if (projectId && String(item.projectId) !== String(projectId)) return false;
      return matchesSearch(item, search);
    });
    return sortItems(rows, sort);
  }, [data, type, projectId, search, sort]);

  const groups = useMemo(() => groupByProject(visible, data?.projects || []), [visible, data]);

  const copyQuote = async (item) => {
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
    setToast({ type: 'ok', message: 'WhatsApp quote copied.' });
  };

  const confirmHold = async () => {
    if (!pendingHold?.unitId) return;
    setHolding(true);
    try {
      await api.put(`/sell/units/${pendingHold.unitId}/hold`, { hold: true });
      setToast({ type: 'ok', message: `${pendingHold.label} is on hold.` });
      setPendingHold(null);
      setSelected(null);
      onRefresh?.();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not hold this unit.' });
    } finally {
      setHolding(false);
    }
  };

  const resetFilters = () => {
    setType('all');
    setProjectId('');
    setSearch('');
  };

  const summary = loading
    ? 'Loading available units…'
    : `${counts.all} unit${counts.all === 1 ? '' : 's'} available${totals.value ? ` · Total value ${totals.valueCompact || compactMoney(totals.value)}` : ''}`;

  return (
    <section className={`${cardClass} overflow-hidden`}>
      <div className="border-b border-slate-100 bg-gradient-to-r from-petrol-50 via-white to-amber-50 px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Available land & flats</h2>
            <p className="mt-1 text-sm text-slate-500">{summary}</p>
          </div>
          <Link to="/inventory-module/flat" className={`${btnOutline} h-9 text-xs`}>
            Full availability board →
          </Link>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <StatCard icon={Building2} label="Available flats" value={loading ? '—' : counts.flats} hint="Ready to sell" tone="emerald" />
          <StatCard icon={Landmark} label="Available land" value={loading ? '—' : counts.land} hint="Plots and whole land" tone="amber" />
          <StatCard icon={Wallet} label="Total inventory value" value={loading ? '—' : (totals.value ? (totals.valueCompact || compactMoney(totals.value)) : '—')} hint={totals.startingPrice ? `From ${money(totals.startingPrice)}` : 'Asking prices of available units'} tone="petrol" />
        </div>
        {!loading && inventory ? <MixBar inventory={inventory} /> : null}

        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            {TYPE_TABS.map((tab) => {
              const count = tab.id === 'all' ? counts.all : tab.id === 'flat' ? counts.flats : counts.land;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setType(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    type === tab.id ? 'bg-white text-petrol-800 shadow-sm' : 'text-slate-600 hover:text-slate-800'
                  }`}
                >
                  {tab.label} ({loading ? '—' : count})
                </button>
              );
            })}
          </div>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={`${inputClass} xl:w-52`} aria-label="Project">
            <option value="">All projects</option>
            {(data?.projects || []).map((p) => (
              <option key={p.id} value={p.id}>{p.code ? `${p.code} · ${p.name}` : p.name}</option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className={`${inputClass} xl:w-52`} aria-label="Sort units">
            {SORTS.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
          </select>
          <label className="relative block min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${inputClass} pl-9`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search unit, floor, project, location…"
              aria-label="Search available land and flats"
            />
          </label>
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button type="button" onClick={() => setView('board')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'board' ? 'bg-white text-petrol-800 shadow-sm' : 'text-slate-600'}`}>
              <LayoutGrid className="size-3.5" /> Board
            </button>
            <button type="button" onClick={() => setView('table')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'table' ? 'bg-white text-petrol-800 shadow-sm' : 'text-slate-600'}`}>
              <Table2 className="size-3.5" /> Table
            </button>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-100" />)}
          </div>
        ) : !visible.length ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-white text-petrol-700 shadow-sm ring-1 ring-slate-200">
              {type === 'land' ? <Landmark className="size-6" /> : <Building2 className="size-6" />}
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              {(type !== 'all' || projectId || search)
                ? 'No available units match these filters.'
                : (type === 'land' || counts.land === 0) && counts.flats > 0
                  ? 'No land is available right now.'
                  : 'No available land or flats right now.'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {(type !== 'all' || projectId || search)
                ? 'Try another project or search, or reset the filters.'
                : type === 'land'
                  ? 'Record a land sale, or open Flats & plots to add or release units.'
                  : 'Add units on the availability board, or record a sale from the buttons above.'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {counts.all ? <button type="button" className={btnOutline} onClick={resetFilters}>Reset filters</button> : null}
              {type === 'land' || !counts.all ? (
                <button type="button" className={btnPrimary} onClick={() => navigate('/sell/land')}>+ Sell land</button>
              ) : null}
              <Link to="/inventory-module/flat" className={btnOutline}>Manage flats & plots</Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {groups.map((group, index) => {
              const palette = paletteFor(index);
              const landGroup = group.land && !group.flats;
              const floorKey = floorPick[group.key] || '';
              const floorFiltered = floorKey
                ? group.items.filter((item) => String(item.floorNumber || item.roadNo || '') === String(floorKey))
                : group.items;
              const preview = expanded[group.key] ? floorFiltered : floorFiltered.slice(0, GROUP_PREVIEW);
              const hidden = floorFiltered.length - preview.length;
              const levels = view === 'board' && sort === 'floor-asc' ? groupByLevel(preview) : [{ key: 'all', label: '', items: preview }];
              const landLevels = Boolean(group.land && !group.flats);
              const chips = landLevels
                ? (group.roads.length > 1 ? group.roads : [])
                : (group.floors.length > 1 ? group.floors : []);
              return (
                <section key={group.key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="relative overflow-hidden px-4 py-4 text-white sm:px-5" style={{ background: palette.banner }}>
                    <div className="pointer-events-none absolute right-3 top-2 hidden sm:block">
                      {landGroup ? <LandArt /> : <BuildingArt />}
                    </div>
                    <div className="relative flex flex-col gap-3 sm:pr-32 lg:flex-row lg:items-end lg:justify-between">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">{group.code || (landGroup ? 'Land project' : 'Building')}</p>
                        <h3 className="mt-1 text-lg font-semibold text-white">{group.name}</h3>
                        <p className="mt-1 flex items-center gap-1.5 text-sm text-white/85">
                          <MapPin className="size-3.5" />
                          {[group.location, `${group.count} ${group.flats ? `flat${group.flats === 1 ? '' : 's'}` : `unit${group.count === 1 ? '' : 's'}`}`, group.startingPrice ? `From ${compactMoney(group.startingPrice)}` : '']
                            .filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">{group.count} available</span>
                        {group.startingPrice && group.maxPrice && group.maxPrice !== group.startingPrice ? (
                          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                            {compactMoney(group.startingPrice)} – {compactMoney(group.maxPrice)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <AvailabilityBar availability={group.availability} />
                  </div>

                  {chips.length ? (
                    <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setFloorPick((s) => ({ ...s, [group.key]: '' }))}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${!floorKey ? 'bg-petrol-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
                      >
                        {landLevels ? 'All roads' : 'All floors'}
                      </button>
                      {chips.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setFloorPick((s) => ({ ...s, [group.key]: String(n) }))}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${String(floorKey) === String(n) ? 'bg-petrol-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
                        >
                          {landLevels ? `R${n}` : `F${n}`}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {view === 'table' ? (
                    <>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="min-w-full text-left">
                        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5">Unit</th>
                            <th className="px-4 py-2.5">Size</th>
                            <th className="px-4 py-2.5">Rate</th>
                            <th className="px-4 py-2.5">Price</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.map((item) => (
                            <UnitRow key={item.id} item={item} onOpen={setSelected} onCopy={copyQuote} />
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="divide-y divide-slate-100 md:hidden">
                      {preview.map((item) => (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          className="flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3 text-left"
                          onClick={() => setSelected(item)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(item); } }}
                        >
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="size-2 rounded-full bg-emerald-500" />
                              <span className="truncate text-sm font-semibold text-slate-900">{item.label}</span>
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {[item.floorLabel, item.sizeLabel, rateLabel(item)].filter(Boolean).join(' · ') || '—'}
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-sm font-semibold tabular-nums text-slate-900">{item.price ? money(item.price) : amountLabel(item)}</span>
                            <span className="mt-1 inline-flex gap-1">
                              <span
                                role="link"
                                tabIndex={0}
                                className="rounded-md border border-petrol-200 px-2 py-1 text-[11px] font-semibold text-petrol-800"
                                onClick={(e) => { e.stopPropagation(); copyQuote(item); }}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); copyQuote(item); } }}
                              >
                                Copy
                              </span>
                              <Link
                                to={item.sellHref}
                                className="rounded-md bg-petrol-700 px-2 py-1 text-[11px] font-semibold text-white"
                                onClick={(e) => e.stopPropagation()}
                              >
                                Sell
                              </Link>
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                    </>
                  ) : (
                    <div className="space-y-4 p-4">
                      {levels.map((level) => (
                        <div key={level.key}>
                          {level.label ? <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{level.label}</p> : null}
                          <div className={`grid grid-cols-1 gap-3 ${level.items.length === 1 ? 'sm:max-w-xl' : 'sm:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]'}`}>
                            {level.items.map((item) => (
                              <UnitTile key={item.id} item={item} onOpen={setSelected} onCopy={copyQuote} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {hidden > 0 || expanded[group.key] ? (
                    <div className="border-t border-slate-100 px-4 py-3">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-sm font-semibold text-petrol-700"
                        onClick={() => setExpanded((s) => ({ ...s, [group.key]: !s[group.key] }))}
                      >
                        {expanded[group.key] ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                        {expanded[group.key] ? 'Show fewer units' : `Show all ${floorFiltered.length} units`}
                      </button>
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <UnitDrawer item={selected} onClose={() => setSelected(null)} onHold={setPendingHold} holding={holding} />
      <ConfirmDialog
        open={!!pendingHold}
        title="Place this unit on hold?"
        text={pendingHold ? `${pendingHold.label} will leave the available list until the hold is released from Flats & plots.` : ''}
        confirmLabel="Hold unit"
        busy={holding}
        onConfirm={confirmHold}
        onCancel={() => setPendingHold(null)}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </section>
  );
}
