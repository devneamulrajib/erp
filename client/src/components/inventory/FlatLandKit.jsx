import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { eid, named, num } from './AdjustmentKit';
import { formatBdt } from './inventoryReportExport';

export { eid, named, num, formatBdt };

export const FLAT_TABS = [
  { to: '/inventory-module/flat', label: 'Units', short: 'Units' },
  { to: '/inventory-module/flat-sale', label: 'Sales', short: 'Sales' },
  { to: '/inventory-module/installment-report', label: 'Installments', short: 'Installments' },
];

export const STATUS_STYLE = {
  Available: 'bg-emerald-100 text-emerald-800 ring-1 ring-inset ring-emerald-600/20',
  Booked: 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-500/25',
  Due: 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-500/25',
  Sold: 'bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-500/20',
  Hold: 'bg-sky-100 text-sky-800 ring-1 ring-inset ring-sky-500/20',
};

export const STATUS_TILE = {
  Available: 'border-emerald-200 bg-emerald-50',
  Booked: 'border-amber-200 bg-amber-50',
  Due: 'border-amber-200 bg-amber-50',
  Sold: 'border-rose-200 bg-rose-50',
  Hold: 'border-sky-200 bg-sky-50',
};

export const STATUS_DOT = {
  Available: 'bg-emerald-500',
  Booked: 'bg-amber-500',
  Due: 'bg-amber-500',
  Sold: 'bg-rose-500',
  Hold: 'bg-sky-500',
};

export function FlatLandTabs() {
  const location = useLocation();
  return (
    <nav className="flex gap-1 overflow-x-auto rounded-lg border border-stone-200 bg-white p-1">
      {FLAT_TABS.map((t) => {
        const active = location.pathname === t.to
          || (t.to !== '/inventory-module/flat' && location.pathname.startsWith(t.to));
        return (
          <NavLink
            key={t.to}
            to={t.to}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              active ? 'bg-[#0d5965] text-[#fddb91]' : 'text-stone-600 hover:bg-[#f6f7f9]'
            }`}
          >
            {t.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

export function StatusBadge({ status }) {
  const s = status || 'Available';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[s] || STATUS_STYLE.Available}`}>
      <span className={`size-1.5 rounded-full ${STATUS_DOT[s] || STATUS_DOT.Available}`} />
      {s}
    </span>
  );
}

export function projectName(row, projects = []) {
  const p = row?.project || row?.Project;
  if (p && typeof p === 'object') return p.name || '—';
  const id = row?.projectId || row?.project;
  const match = projects.find((x) => String(eid(x)) === String(id));
  return match?.name || (typeof p === 'string' ? p : '—');
}

export function unitNo(row) {
  const f = row?.Flat || row?.flat || row;
  return f?.flatLandNo || f?.code || '—';
}

export function customerName(row) {
  return row?.customerName
    || named(row?.Customer || row?.customer)
    || named(row?.ChartOfAccount)
    || '—';
}

export function unitType(u) {
  const s = `${u?.unit || ''} ${u?.flatLandNo || ''} ${u?.amenities || ''}`.toLowerCase();
  if (/^land$/i.test(String(u?.unit || '').trim()) || /\bland\b|\bkatha\b|\bplot\b/.test(s)) return 'Land';
  if (/^flat$/i.test(String(u?.unit || '').trim()) || /\bflat\b|\bapt\b|apartment/.test(s)) return 'Flat';
  return String(u?.unit || '').trim() ? String(u.unit) : 'Flat';
}

export function parseFloor(u) {
  const s = `${u?.flatLandNo || ''} ${u?.unit || ''} ${u?.basement || ''}`;
  const m = s.match(/(?:floor|lvl|level|fl\.?)\s*[-:]?\s*(\d+)/i)
    || s.match(/\b(\d+)\s*(?:st|nd|rd|th)\s*(?:floor|fl)\b/i);
  return m ? `Floor ${m[1]}` : null;
}

export function saleOf(row) {
  return {
    id: eid(row),
    project: row.Project || row.project,
    flat: row.Flat || row.flat,
    customer: row.Customer || row.customer || row.ChartOfAccount,
    installments: row.FlatSaleInstallments || row.installments || [],
  };
}

export function paidPct(row) {
  const total = num(row.grandTotal);
  if (total <= 0) return 0;
  return Math.min(100, Math.round((num(row.paid) / total) * 100));
}

export function ProgressBar({ paid, due, total }) {
  const t = num(total) || (num(paid) + num(due));
  const pct = t > 0 ? Math.min(100, (num(paid) / t) * 100) : 0;
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-stone-200">
        <div className="h-full rounded-full bg-[#0d5965]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        <span className="font-medium text-[#0d5965]">{formatBdt(paid)}</span>
        {' '}paid of {formatBdt(t)}
        {num(due) > 0 ? <span className="text-rose-600"> · {formatBdt(due)} due</span> : null}
      </p>
    </div>
  );
}

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold transition ${
        active
          ? 'bg-[#0d5965] text-[#fddb91]'
          : 'border border-stone-200 bg-white text-slate-600 hover:bg-[#f6f7f9]'
      }`}
    >
      {children}
    </button>
  );
}

export function DownloadMenu({ onAction, busy }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    function onDoc(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const items = [
    { id: 'pdf', label: 'Download PDF', icon: FileText },
    { id: 'xlsx', label: 'Download Excel (.xlsx)', icon: FileSpreadsheet },
    { id: 'csv', label: 'Download CSV', icon: FileText },
    { id: 'print', label: 'Print', icon: Printer },
  ];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0d5965] px-4 text-sm font-semibold text-[#fddb91] shadow-sm transition hover:bg-[#0a2c25] disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        Download
        <ChevronDown className="size-3.5 opacity-80" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-56 overflow-hidden rounded-lg border border-stone-200 bg-white py-1 shadow-xl">
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-stone-700 hover:bg-[#f6f7f9]"
              onClick={() => { setOpen(false); onAction(it.id); }}
            >
              <it.icon className="size-4 text-[#0d5965]" />
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function addPeriods(dateStr, count, frequency) {
  const d = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const next = new Date(d);
  if (frequency === 'weekly') next.setDate(next.getDate() + (7 * count));
  else if (frequency === 'quarterly') next.setMonth(next.getMonth() + (3 * count));
  else next.setMonth(next.getMonth() + count);
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
