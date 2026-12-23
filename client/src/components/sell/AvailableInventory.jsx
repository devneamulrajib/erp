import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2, ChevronDown, ChevronUp, Landmark, LayoutGrid, List, Search,
} from 'lucide-react';
import api from '../../api/axios';
import { ConfirmDialog, Toast, useToast } from '../inventory/AdjustmentKit';
import UnitDrawer from './UnitDrawer';
import {
  SORTS,
  amountLabel,
  blockLabel,
  compactMoney,
  copyQuote,
  floorTag,
  groupByProject,
  matchesSearch,
  money,
  occupancyParts,
  rateLabel,
  readStoredView,
  sortItems,
  stackingPlan,
  storeView,
  unitMetaLine,
} from '../../utils/sellInventory';

const TYPE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'flat', label: 'Flats' },
  { id: 'land', label: 'Land' },
];

const fieldClass =
  'h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-[13px] text-[#0F172A] outline-none transition focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15';

function OccupancyBar({ counts, className = 'h-2' }) {
  const { total, parts } = occupancyParts(counts);
  if (!(total > 0)) return null;
  return (
    <div className={`flex overflow-hidden rounded-full bg-[#F1F5F9] ${className}`} aria-hidden>
      {parts.map((part) => (
        part.value > 0 ? (
          <span
            key={part.key}
            style={{ width: `${(part.value / total) * 100}%`, background: part.color }}
          />
        ) : null
      ))}
    </div>
  );
}

function Legend({ counts }) {
  const { parts } = occupancyParts(counts);
  return (
    <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#475569]">
      {parts.filter((part) => part.key !== 'booked' || part.value > 0).map((part) => (
        <span key={part.key} className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: part.color }} />
          {part.label}
        </span>
      ))}
    </div>
  );
}

function SellGhost({ item }) {
  return (
    <Link
      to={item.sellHref}
      onClick={(e) => e.stopPropagation()}
      className="text-[12px] font-medium text-[#0F766E] opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
    >
      Sell →
    </Link>
  );
}

function ElevationCell({ item, onOpen }) {
  const land = item.type === 'land';
  return (
    <article
      className="group relative flex cursor-pointer overflow-hidden rounded-lg border border-[#E2E8F0] bg-white transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
      onClick={() => onOpen(item)}
    >
      <span className={`w-[3px] shrink-0 ${land ? 'bg-[#D97706]' : 'bg-[#10B981]'}`} />
      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
        <span className="w-7 shrink-0 text-[11px] font-medium tabular-nums text-[#94A3B8]">
          {floorTag(item)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[#0F172A]">{item.label}</p>
          <p className="truncate text-[12px] tabular-nums text-[#475569]">
            {unitMetaLine(item) || item.location || '—'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold tabular-nums text-[#0F172A]">
            {item.price ? money(item.price) : amountLabel(item)}
          </p>
          <SellGhost item={item} />
        </div>
      </div>
    </article>
  );
}

function FloorUnit({ item, onOpen }) {
  const land = item.type === 'land';
  return (
    <article
      className="group flex min-w-0 cursor-pointer overflow-hidden rounded-lg border border-[#E2E8F0] bg-white transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
      onClick={() => onOpen(item)}
    >
      <span className={`w-[3px] shrink-0 ${land ? 'bg-[#D97706]' : 'bg-[#10B981]'}`} />
      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[#0F172A]">{item.flatLandNo || item.label}</p>
          <p className="truncate text-[12px] tabular-nums text-[#475569]">
            {unitMetaLine(item) || '—'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold tabular-nums text-[#0F172A]">
            {item.price ? money(item.price) : amountLabel(item)}
          </p>
          <SellGhost item={item} />
        </div>
      </div>
    </article>
  );
}

function PlotCell({ item, onOpen }) {
  const block = blockLabel(item);
  return (
    <article
      className="group relative flex cursor-pointer overflow-hidden rounded-lg border border-[#E2E8F0] bg-white transition hover:border-[#CBD5E1] hover:bg-[#FFFBEB]"
      onClick={() => onOpen(item)}
    >
      <span className="w-[3px] shrink-0 bg-[#B45309]" />
      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-[#0F172A]">{item.label}</p>
          <p className="truncate text-[12px] tabular-nums text-[#475569]">
            {[block, item.sizeLabel, rateLabel(item)].filter(Boolean).join(' · ') || item.location || '—'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold tabular-nums text-[#0F172A]">
            {item.price ? money(item.price) : amountLabel(item)}
          </p>
          <SellGhost item={item} />
        </div>
      </div>
    </article>
  );
}

function ListRow({ item, onOpen, onCopy }) {
  const sub = item.kind === 'land'
    ? (item.location || 'Whole land')
    : [item.floorLabel, item.projectCode, blockLabel(item)].filter(Boolean).join(' · ');
  return (
    <tr
      className="group h-12 cursor-pointer border-t border-[#E2E8F0] hover:bg-[#F8FAFC]"
      onClick={() => onOpen(item)}
    >
      <td className="px-4">
        <div className="flex items-center gap-2.5">
          <span className={`size-1.5 shrink-0 rounded-full ${item.type === 'land' ? 'bg-[#D97706]' : 'bg-[#10B981]'}`} />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-[#0F172A]">{item.label}</p>
            <p className="truncate text-[12px] text-[#94A3B8]">{sub || '—'}</p>
          </div>
        </div>
      </td>
      <td className="px-4 text-[13px] text-[#475569]">{item.projectName || '—'}</td>
      <td className="px-4 text-[13px] tabular-nums text-[#475569]">{item.sizeLabel || '—'}</td>
      <td className="px-4 text-[13px] tabular-nums text-[#475569]">{rateLabel(item) || '—'}</td>
      <td className="px-4 text-right text-[13px] font-semibold tabular-nums text-[#0F172A]">
        {item.price ? money(item.price) : amountLabel(item)}
      </td>
      <td className="px-4">
        <div className="flex items-center justify-end gap-3 text-[#94A3B8] transition group-hover:text-[#475569]">
          <button
            type="button"
            className="text-[12px] font-medium text-[#475569] hover:text-[#0F172A]"
            onClick={(e) => { e.stopPropagation(); onOpen(item); }}
          >
            Details
          </button>
          <button
            type="button"
            className="text-[12px] font-medium text-[#475569] hover:text-[#0F172A]"
            onClick={(e) => { e.stopPropagation(); onCopy(item); }}
          >
            Copy
          </button>
          <Link
            to={item.sellHref}
            className="text-[12px] font-medium text-[#0F766E] hover:text-[#0D5F59]"
            onClick={(e) => e.stopPropagation()}
          >
            Sell
          </Link>
        </div>
      </td>
    </tr>
  );
}

function ProjectStack({ group, sort, collapsed, onToggle, canCollapse, onOpen }) {
  const plan = stackingPlan(group.items, sort);
  const shownCount = (plan.singlePerFloor ? plan.elevation.length : plan.floorRows.reduce((n, row) => n + row.units.length, 0))
    + plan.plotRows.reduce((n, row) => n + row.units.length, 0)
    + plan.whole.length;
  const priceRange = group.startingPrice && group.maxPrice
    ? (group.startingPrice === group.maxPrice
      ? compactMoney(group.startingPrice)
      : `${compactMoney(group.startingPrice)} – ${compactMoney(group.maxPrice)}`)
    : '';
  const occupancy = group.availability || {
    available: group.count,
    hold: 0,
    booked: 0,
    sold: 0,
    total: group.count,
  };

  return (
    <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      <header className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="truncate text-[14px] font-semibold text-[#0F172A]">{group.name}</h3>
          <p className="mt-0.5 truncate text-[12px] text-[#475569]">
            {[group.location, group.code].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-[12px] tabular-nums text-[#475569]">
            {[`${shownCount} available`, priceRange].filter(Boolean).join(' · ')}
          </p>
          <div className="hidden w-[120px] sm:block">
            <OccupancyBar counts={occupancy} className="h-1.5" />
          </div>
          {canCollapse ? (
            <button
              type="button"
              onClick={onToggle}
              className="rounded-md p-1 text-[#94A3B8] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              aria-expanded={!collapsed}
              aria-label={collapsed ? `Expand ${group.name}` : `Collapse ${group.name}`}
            >
              {collapsed ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
            </button>
          ) : null}
        </div>
      </header>

      {collapsed ? null : (
        <div className="bg-[#F8FAFC]">
          {plan.singlePerFloor ? (
            <div className="grid grid-cols-1 gap-2 p-3 md:grid-cols-2 xl:grid-cols-3">
              {plan.elevation.map((item) => (
                <ElevationCell key={item.id} item={item} onOpen={onOpen} />
              ))}
            </div>
          ) : plan.floorRows.length ? (
            <div>
              {plan.floorRows.map((row) => (
                <div key={row.tag} className="flex border-t border-[#E2E8F0] first:border-t-0">
                  <div className="flex w-[72px] shrink-0 items-center justify-center bg-[#F8FAFC] text-[12px] font-medium tabular-nums text-[#475569]">
                    {row.tag}
                  </div>
                  <div
                    className="grid min-w-0 flex-1 grid-cols-1 gap-2 bg-white p-2 sm:[grid-template-columns:repeat(var(--floor-cols),minmax(0,1fr))]"
                    style={{ '--floor-cols': Math.max(plan.maxPerFloor, 1) }}
                  >
                    {row.units.map((item) => (
                      <FloorUnit key={item.id} item={item} onOpen={onOpen} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {plan.plotRows.length ? (
            <div className={plan.floorRows.length || plan.singlePerFloor ? 'border-t border-[#E2E8F0]' : ''}>
              {plan.plotRows.map((row) => (
                <div key={row.key} className="flex border-t border-[#E2E8F0] first:border-t-0">
                  <div className="flex w-[72px] shrink-0 items-center justify-center bg-[#F8FAFC] text-[12px] font-medium tabular-nums text-[#B45309]">
                    {row.tag}
                  </div>
                  <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 bg-white p-2 md:grid-cols-2 xl:grid-cols-3">
                    {row.units.map((item) => (
                      <PlotCell key={item.id} item={item} onOpen={onOpen} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {plan.whole.length ? (
            <div className={`grid grid-cols-1 gap-2 p-3 md:max-w-xl ${plan.floorRows.length || plan.plotRows.length || plan.singlePerFloor ? 'border-t border-[#E2E8F0]' : ''}`}>
              {plan.whole.map((item) => (
                <PlotCell key={item.id} item={item} onOpen={onOpen} />
              ))}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

export default function AvailableInventory({ data, loading, onRefresh }) {
  const navigate = useNavigate();
  const [type, setType] = useState('all');
  const [projectId, setProjectId] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('floor-asc');
  const [view, setView] = useState(readStoredView);
  const [collapsed, setCollapsed] = useState({});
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
  const canCollapse = groups.length > 1;

  const onCopy = async (item) => {
    await copyQuote(item);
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
    : `${counts.all} unit${counts.all === 1 ? '' : 's'} ready${totals.value ? ` · ${totals.valueCompact || compactMoney(totals.value)} total value` : ''}`;

  const filtersOn = type !== 'all' || projectId || search;
  const emptyLand = type === 'land' || (!counts.all && counts.land === 0);

  return (
    <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      <div className="px-5 pb-4 pt-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#0F172A]">Available Inventory</h2>
            <p className="mt-0.5 text-[13px] tabular-nums text-[#475569]">{summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!loading && inventory ? <Legend counts={inventory} /> : null}
            <Link
              to="/inventory-module/flat"
              className="text-[12px] font-medium text-[#475569] transition hover:text-[#0F766E]"
            >
              Full availability board ↗
            </Link>
          </div>
        </div>
        {!loading && inventory ? (
          <div className="mt-4">
            <OccupancyBar counts={inventory} className="h-2" />
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 border-y border-[#E2E8F0] bg-[#F8FAFC] px-5 py-2.5 xl:flex-row xl:items-center">
        <div className="inline-flex h-10 items-center rounded-lg bg-[#F1F5F9] p-0.5">
          {TYPE_TABS.map((tab) => {
            const count = tab.id === 'all' ? counts.all : tab.id === 'flat' ? counts.flats : counts.land;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setType(tab.id)}
                className={`h-9 rounded-md px-3 text-[13px] font-medium tabular-nums transition ${
                  type === tab.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label} {loading ? '—' : count}
              </button>
            );
          })}
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className={`${fieldClass} xl:w-48`}
          aria-label="Project"
        >
          <option value="">All projects</option>
          {(data?.projects || []).map((p) => (
            <option key={p.id} value={p.id}>{p.code ? `${p.code} · ${p.name}` : p.name}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className={`${fieldClass} xl:w-44`}
          aria-label="Sort units"
        >
          {SORTS.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
        </select>
        <label className="relative block min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#94A3B8]" />
          <input
            className={`${fieldClass} w-full pl-9`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search unit, floor, project"
            aria-label="Search available land and flats"
          />
        </label>
        <div className="inline-flex h-10 items-center rounded-lg border border-[#E2E8F0] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setView('stack')}
            className={`inline-flex size-9 items-center justify-center rounded-md transition ${
              view === 'stack' ? 'bg-[#F1F5F9] text-[#0F172A]' : 'text-[#94A3B8] hover:text-[#0F172A]'
            }`}
            aria-label="Stacking plan"
            title="Stacking plan"
          >
            <LayoutGrid className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setView('list')}
            className={`inline-flex size-9 items-center justify-center rounded-md transition ${
              view === 'list' ? 'bg-[#F1F5F9] text-[#0F172A]' : 'text-[#94A3B8] hover:text-[#0F172A]'
            }`}
            aria-label="List"
            title="List"
          >
            <List className="size-4" />
          </button>
        </div>
      </div>

      <div className="p-5">
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-[#F1F5F9]" />)}
          </div>
        ) : !visible.length ? (
          <div className="px-4 py-12 text-center">
            <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8]">
              {emptyLand ? <Landmark className="size-4" /> : <Building2 className="size-4" />}
            </span>
            <p className="mt-3 text-[13px] text-[#475569]">
              {filtersOn
                ? 'No available units match these filters.'
                : emptyLand
                  ? 'No land is available right now.'
                  : 'No available land or flats right now.'}
            </p>
            <div className="mt-4 flex justify-center">
              {filtersOn ? (
                <button
                  type="button"
                  className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                  onClick={resetFilters}
                >
                  Reset filters
                </button>
              ) : (
                <button
                  type="button"
                  className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-3 text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                  onClick={() => navigate('/sell/land')}
                >
                  + Sell land
                </button>
              )}
            </div>
          </div>
        ) : view === 'list' ? (
          <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-left">
                <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-[0.04em] text-[#94A3B8]">
                  <tr className="h-10">
                    <th className="px-4 font-medium">Unit</th>
                    <th className="px-4 font-medium">Project</th>
                    <th className="px-4 font-medium">Size</th>
                    <th className="px-4 font-medium">Rate</th>
                    <th className="px-4 text-right font-medium">Price</th>
                    <th className="px-4 text-right font-medium"> </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <ListRow key={item.id} item={item} onOpen={setSelected} onCopy={onCopy} />
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-[#E2E8F0] md:hidden">
              {visible.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F8FAFC]"
                  onClick={() => setSelected(item)}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className={`size-1.5 rounded-full ${item.type === 'land' ? 'bg-[#D97706]' : 'bg-[#10B981]'}`} />
                      <span className="truncate text-[13px] font-medium text-[#0F172A]">{item.label}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-[#94A3B8]">
                      {[item.projectName, item.floorLabel, item.sizeLabel].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#0F172A]">
                    {item.price ? money(item.price) : amountLabel(item)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <ProjectStack
                key={group.key}
                group={group}
                sort={sort}
                collapsed={Boolean(collapsed[group.key])}
                canCollapse={canCollapse}
                onToggle={() => setCollapsed((s) => ({ ...s, [group.key]: !s[group.key] }))}
                onOpen={setSelected}
              />
            ))}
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
