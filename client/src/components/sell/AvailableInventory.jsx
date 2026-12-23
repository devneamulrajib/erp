import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Landmark, Search } from 'lucide-react';
import { btnOutline, btnPrimary, cardClass, inputClass } from '../inventory/AdjustmentKit';

const money = (v) => `\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

const TYPE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'flat', label: 'Flats' },
  { id: 'land', label: 'Land' },
];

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
  ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
}

function CountPill({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
        active ? 'bg-petrol-700 text-white' : 'bg-stone-100 text-slate-700 hover:bg-stone-200'
      }`}
    >
      {children}
    </button>
  );
}

function InventoryCard({ item }) {
  const Icon = item.kind === 'flat' ? Building2 : Landmark;
  const meta = [item.projectCode, item.floorLabel, item.sizeLabel, item.location].filter(Boolean).join(' · ');
  const amountLabel = item.price ? money(item.price) : (item.cost ? `Cost ${money(item.cost)}` : '');

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-petrol-50 text-petrol-700">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{item.label}</p>
            <p className="truncate text-xs text-slate-500">{item.projectName}{item.projectCode ? ` · ${item.projectCode}` : ''}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/15">
          Available
        </span>
      </div>
      <p className="min-h-[1.25rem] text-xs text-slate-500">{meta || '—'}</p>
      <div className="mt-auto flex items-center justify-between gap-3">
        <span className="text-sm font-semibold tabular-nums text-slate-800">{amountLabel || 'Price on request'}</span>
        <Link to={item.sellHref} className={`${btnPrimary} h-9 px-3 text-xs`}>
          {item.sellLabel}
        </Link>
      </div>
    </article>
  );
}

export default function AvailableInventory({ data, loading }) {
  const [type, setType] = useState('all');
  const [projectId, setProjectId] = useState('');
  const [search, setSearch] = useState('');

  const counts = data?.counts || { all: 0, flats: 0, land: 0 };
  const projects = data?.projects || [];

  const visible = useMemo(() => {
    return (data?.items || []).filter((item) => {
      if (type === 'flat' && item.kind !== 'flat') return false;
      if (type === 'land' && item.type !== 'land') return false;
      if (projectId && String(item.projectId) !== String(projectId)) return false;
      return matchesSearch(item, search);
    });
  }, [data, type, projectId, search]);

  return (
    <section className={`${cardClass} p-5`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Available land & flats</h2>
          <p className="mt-1 text-xs text-slate-500">Live units ready to sell, from the same availability board.</p>
        </div>
        <Link to="/inventory-module/flat" className={`${btnOutline} h-9 text-xs`}>
          View full availability board
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <CountPill active={type === 'all'} onClick={() => setType('all')}>All Available · {loading ? '—' : counts.all}</CountPill>
        <CountPill active={type === 'flat'} onClick={() => setType('flat')}>Flats · {loading ? '—' : counts.flats}</CountPill>
        <CountPill active={type === 'land'} onClick={() => setType('land')}>Land · {loading ? '—' : counts.land}</CountPill>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-[auto_minmax(180px,220px)_1fr]">
        <div className="flex gap-1 rounded-lg border border-stone-200 bg-stone-50 p-1">
          {TYPE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setType(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                type === tab.id ? 'bg-white text-petrol-800 shadow-sm' : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className={inputClass}
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code ? `${p.code} · ${p.name}` : p.name}</option>
          ))}
        </select>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search project, flat, plot, floor, or location"
            aria-label="Search available land and flats"
          />
        </label>
      </div>

      {loading ? (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-stone-100" />)}
        </div>
      ) : !visible.length ? (
        <p className="mt-5 text-sm text-slate-500">
          {counts.all ? 'No available units match these filters.' : 'No available land or flats right now.'}
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => <InventoryCard key={item.id} item={item} />)}
        </div>
      )}
    </section>
  );
}
