// Shared UI for Inventory › Adjustment (Material Usage + Stock Transfer).
// Forest / cream / lime, no dark mode, no indigo table headers.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import Topbar from '../Topbar';
import { Skeleton } from '../dashboard/DashboardKit';

export const inputClass =
  'h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-sm text-slate-700 outline-none transition-colors focus:border-forest/50 focus:ring-4 focus:ring-forest/10 disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-slate-400';

export const btnPrimary =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white transition hover:bg-forest-900 disabled:opacity-60';

export const btnOutline =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-stone-50 disabled:opacity-60';

export const btnDanger =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60';

export const cardClass =
  'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';

export function eid(x) {
  if (x == null || x === '') return '';
  if (typeof x === 'object') return String(x.id ?? x._id ?? '');
  return String(x);
}

export function listOf(d) {
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.rows)) return d.rows;
  if (Array.isArray(d?.data)) return d.data;
  return [];
}

export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function money(v) {
  return `\u09f3${num(v).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
}

export function qtyFmt(v) {
  const n = num(v);
  return Number.isInteger(n) ? n.toLocaleString('en-BD') : n.toLocaleString('en-BD', { maximumFractionDigits: 3 });
}

export function shortDate(d) {
  if (!d) return '\u2014';
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return String(d);
  return x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function todayISO() {
  const x = new Date();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${x.getFullYear()}-${m}-${day}`;
}

export function monthPrefix(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function inMonth(dateStr, prefix = monthPrefix()) {
  return String(dateStr || '').startsWith(prefix);
}

export function nest(row, ...keys) {
  for (const k of keys) {
    if (row?.[k]) return row[k];
  }
  return null;
}

export function usageItems(row) {
  return listOf(row?.items || row?.MaterialUsageItems);
}

export function usageApprovals(row) {
  return listOf(row?.approvals || row?.MaterialUsageApprovals);
}

export function transferItems(row) {
  return listOf(row?.items || row?.StockTransferItems);
}

export function projectOf(row) {
  return nest(row, 'project', 'Project');
}

export function siteOf(row) {
  return nest(row, 'site', 'Site');
}

export function named(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj.name || '';
}

export function sitesForProject(sites, projectId) {
  if (!projectId) return sites;
  return sites.filter((s) => !s.projectId || String(s.projectId) === String(projectId));
}

export function employeeLabel(employees, value) {
  if (!value) return '';
  const hit = employees.find((e) => eid(e) === String(value) || e.name === value);
  return hit?.name || String(value);
}

export function PageShell({ children }) {
  return (
    <div className="min-h-screen w-full bg-slate-50 text-left text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-[1480px] space-y-5 px-4 pb-10 pt-5 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}

export function PageHeader({ crumbs = [], title, subtitle, children }) {
  return (
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
            {crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3.5 text-slate-300" />}
                {c.to ? (
                  <Link to={c.to} className="hover:text-petrol-700">{c.label}</Link>
                ) : (
                  <span className="font-medium text-slate-700">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-slate-950">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

const TONE = {
  forest: { icon: 'bg-petrol-50 text-petrol-700 ring-petrol-100' },
  lime: { icon: 'bg-saffron-50 text-saffron-700 ring-saffron-100' },
  amber: { icon: 'bg-amber-50 text-amber-700 ring-amber-100' },
  slate: { icon: 'bg-slate-50 text-slate-600 ring-slate-200' },
  rose: { icon: 'bg-rose-50 text-rose-700 ring-rose-100' },
};

export function KpiCard({ label, value, hint, icon: Icon, tone = 'forest', loading }) {
  const t = TONE[tone] || TONE.forest;
  return (
    <div className={`${cardClass} flex items-start gap-3 p-4`}>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${t.icon}`}>
        {Icon && <Icon className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        {loading ? (
          <Skeleton className="mt-1.5 h-7 w-24" />
        ) : (
          <p className="mt-0.5 truncate text-[22px] font-semibold leading-tight tabular-nums tracking-tight text-slate-950">{value}</p>
        )}
        {hint && !loading && <p className="mt-0.5 truncate text-xs text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}

export function Field({ label, required, error, hint, children, className = '', name }) {
  return (
    <div className={className} data-field={name}>
      {label && (
        <label className="mb-1 block text-sm font-medium text-slate-700">
          {label}
          {required && <span className="text-rose-500"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, actionLabel, onAction, resetLabel, onReset }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {Icon && (
        <span className="flex size-11 items-center justify-center rounded-xl bg-white text-petrol-700 shadow-sm ring-1 ring-slate-200">
          <Icon className="size-6" />
        </span>
      )}
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {onReset && (
          <button type="button" onClick={onReset} className={btnOutline}>{resetLabel || 'Reset filters'}</button>
        )}
        {onAction && (
          <button type="button" onClick={onAction} className={btnPrimary}>{actionLabel}</button>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, text, confirmLabel = 'Delete', danger, busy, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close" onClick={busy ? undefined : onCancel} />
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className={`${cardClass} relative z-10 w-full max-w-md p-6`}>
        <h3 id="confirm-title" className="text-base font-semibold text-slate-900">{title}</h3>
        {text && <p className="mt-2 text-sm text-slate-500">{text}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className={danger ? btnDanger : btnPrimary} onClick={onConfirm} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  const ok = toast.type !== 'err';
  return (
    <div className="fixed bottom-6 right-4 z-50 sm:right-6">
      <div className={`flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${ok ? 'border-emerald-200 bg-white text-slate-800' : 'border-rose-200 bg-white text-slate-800'}`}>
        <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
          {ok ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
        </span>
        <p className="text-sm font-medium">{toast.message}</p>
        <button type="button" onClick={onClose} className="ml-1 text-slate-400 hover:text-slate-700" aria-label="Dismiss">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);
  return [toast, setToast];
}

// Distance from the viewport top to the bottom of the sticky app header
// (top bar + module menu). The header is z-[9999]; a full-screen drawer at
// z-50 used to start at y=0, so the header painted over the drawer's title.
function appHeaderOffset() {
  if (typeof document === 'undefined') return 0;
  const header = document.querySelector('[data-app-header]');
  if (!header) return 0;
  const bottom = header.getBoundingClientRect().bottom;
  return bottom > 0 ? Math.round(bottom) : 0;
}

export function ViewDrawer({ open, title, onClose, children, footer }) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!open) return undefined;
    const header = document.querySelector('[data-app-header]');
    const measure = () => bump((n) => n + 1);
    const observer = header && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (header && observer) observer.observe(header);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open]);

  if (!open) return null;
  const top = appHeaderOffset();
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-end" style={{ top }}>
      <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col bg-cream shadow-2xl">
        <header className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4">
          <h3 className="truncate text-base font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-stone-50 hover:text-slate-700" aria-label="Close">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="border-t border-stone-200 bg-white px-5 py-3">{footer}</div>}
      </aside>
    </div>
  );
}

export function ProductPicker({ items, stockById, onAdd, addedIds = [], disabled }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const matches = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = query
      ? items.filter((it) => [it.name, it.code, it.unit].filter(Boolean).some((v) => String(v).toLowerCase().includes(query)))
      : items;
    return list.slice(0, 12);
  }, [items, q]);

  useEffect(() => {
    function onDoc(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function pick(it) {
    onAdd(it);
    setQ('');
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          disabled={disabled}
          placeholder="Search materials by name or code"
          className={`${inputClass} h-12 pl-9`}
          autoComplete="off"
        />
      </div>
      {open && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg">
          {matches.length === 0 ? (
            <p className="px-3 py-3 text-sm text-slate-400">No items match “{q}”.</p>
          ) : (
            matches.map((it) => {
              const id = eid(it);
              const added = addedIds.includes(id);
              const stock = stockById[id];
              return (
                <button
                  key={id || it.code}
                  type="button"
                  disabled={added}
                  onClick={() => pick(it)}
                  className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-forest-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium text-slate-800">{it.name}</span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      {[it.code, it.unit].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs">
                    {added ? (
                      <span className="font-medium text-slate-400">Added</span>
                    ) : stock == null ? (
                      <span className="text-slate-400">Stock {'\u2014'}</span>
                    ) : (
                      <span className={num(stock) <= 0 ? 'font-medium text-rose-600' : 'font-medium text-forest'}>
                        {qtyFmt(stock)} in stock
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage, onPageSize }) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <span>Show</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-8 rounded-lg border border-stone-200 bg-white px-2 text-sm"
        >
          {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <span>
          {from}{'\u2013'}{to} of {total}
        </span>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${btnOutline} h-8 px-3 text-xs`}>Previous</button>
        <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-forest px-2 text-xs font-semibold text-white">{page}</span>
        <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} className={`${btnOutline} h-8 px-3 text-xs`}>Next</button>
      </div>
    </div>
  );
}

export function RowActions({ onView, onEdit, onDelete, onDuplicate }) {
  const btn = 'inline-flex size-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-slate-600 transition hover:border-forest/30 hover:bg-forest-50 hover:text-forest';
  return (
    <div className="flex items-center gap-1.5">
      {onView && <button type="button" title="View" onClick={onView} className={btn}><Eye className="size-3.5" /></button>}
      {onDuplicate && <button type="button" title="Duplicate" onClick={onDuplicate} className={btn}><Copy className="size-3.5" /></button>}
      {onEdit && <button type="button" title="Edit" onClick={onEdit} className={btn}><Pencil className="size-3.5" /></button>}
      {onDelete && <button type="button" title="Delete" onClick={onDelete} className={`${btn} hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600`}><Trash2 className="size-3.5" /></button>}
    </div>
  );
}

export function FromToVisual({ fromTitle = 'From', toTitle = 'To', fromLines = [], toLines = [] }) {
  const Col = ({ title, lines }) => (
    <div className="flex-1 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</p>
      <ul className="mt-2 space-y-1">
        {lines.map((l) => (
          <li key={l.label} className="text-sm">
            <span className="text-slate-400">{l.label}: </span>
            <span className="font-medium text-slate-800">{l.value || '\u2014'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
      <Col title={fromTitle} lines={fromLines} />
      <div className="flex justify-center">
        <span className="flex size-9 items-center justify-center rounded-full bg-lime-200 text-forest">
          <ArrowRight className="size-4" />
        </span>
      </div>
      <Col title={toTitle} lines={toLines} />
    </div>
  );
}

export function ApprovalStatus({ approvals, empty = "No approvals" }) {
  const list = listOf(approvals);
  if (!list.length) return <span className="text-xs text-slate-400">{empty}</span>;
  const allDone = list.every((a) => a.approved);
  return (
    <div className="space-y-0.5">
      {allDone && <div className="text-xs font-medium text-emerald-700">All approvals completed</div>}
      {list.map((a, i) => (
        <div key={a.id || i} className={`text-xs ${a.approved ? 'text-emerald-700' : 'text-amber-700'}`}>
          {a.approved ? '\u2713' : '\u25CB'} {a.name || 'Approver'}
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }) {
  return (
    <div className="space-y-2.5 p-5">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className={`${cardClass} flex items-start gap-3 border-rose-200 px-4 py-3 text-sm text-rose-800`}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1">
        <p>{message}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-1 font-semibold text-rose-700 hover:underline">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function StepCard({ step, title, hint, error, name, children }) {
  return (
    <section className={`${cardClass} grid gap-5 p-5 sm:p-6 xl:grid-cols-[240px_minmax(0,1fr)] xl:gap-8`} data-field={name}>
      <div className="flex items-start gap-3 xl:block">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-petrol-50 text-xs font-semibold text-petrol-700 ring-1 ring-inset ring-petrol-100 xl:mb-3">
          {step}
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-slate-950">{title}</h2>
          {hint && <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{hint}</p>}
          {error && <p className="mt-1.5 text-sm font-medium text-rose-600">{error}</p>}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function QtyStepper({ value, onChange, min = 0, error, name }) {
  const n = num(value);
  function bump(delta) {
    const base = value === '' || value == null ? 0 : n;
    const next = Math.max(min, Math.round((base + delta) * 1000) / 1000);
    onChange(next);
  }
  return (
    <div data-field={name}>
      <div className={`inline-flex h-10 items-stretch overflow-hidden rounded-lg border bg-white ${error ? 'border-rose-400' : 'border-stone-200'}`}>
        <button type="button" onClick={() => bump(-1)} className="flex w-10 items-center justify-center text-slate-600 hover:bg-stone-50" aria-label="Decrease quantity">
          <Minus className="size-4" />
        </button>
        <input
          type="number"
          min={min}
          step="any"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-16 border-x border-stone-200 bg-white text-center text-sm text-slate-800 outline-none"
        />
        <button type="button" onClick={() => bump(1)} className="flex w-10 items-center justify-center text-slate-600 hover:bg-stone-50" aria-label="Increase quantity">
          <Plus className="size-4" />
        </button>
      </div>
      {error && <p className="mt-1 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

export function Accordion({ title, hint, defaultOpen = false, forceOpen, error, children, name }) {
  const [open, setOpen] = useState(defaultOpen);
  const shown = forceOpen || open;
  return (
    <section className={`${cardClass} overflow-hidden`} data-field={name}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start justify-between gap-3 px-5 py-4 text-left sm:px-7"
        aria-expanded={shown}
      >
        <span>
          <span className="block text-sm font-semibold text-slate-800">{title}</span>
          {hint && <span className="mt-0.5 block text-sm text-slate-500">{hint}</span>}
          {error && <span className="mt-1 block text-sm font-medium text-rose-600">{error}</span>}
        </span>
        <ChevronDown className={`mt-1 size-5 shrink-0 text-slate-400 transition ${shown ? 'rotate-180' : ''}`} />
      </button>
      {shown && <div className="border-t border-stone-100 px-5 pb-6 pt-4 sm:px-7">{children}</div>}
    </section>
  );
}

export function StickyFormBar({ summary, children }) {
  return (
    <div className="sticky bottom-3 z-30 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-slate-600">{summary}</div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  );
}

export function scrollToField(name) {
  if (!name) return;
  const el = document.querySelector(`[data-field="${name}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable = el.querySelector('input, select, textarea, button');
  if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 280);
}

export function TaskInput({ label, value, onChange, tasks, placeholder = 'Optional' }) {
  const titles = tasks.map((t) => t.title).filter(Boolean);
  const listId = `task-list-${label.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <Field label={label} hint={titles.length ? 'Pick a project task, or type your own.' : undefined}>
      <input
        list={titles.length ? listId : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
        placeholder={placeholder}
      />
      {titles.length > 0 && (
        <datalist id={listId}>
          {titles.map((t) => <option key={t} value={t} />)}
        </datalist>
      )}
    </Field>
  );
}
