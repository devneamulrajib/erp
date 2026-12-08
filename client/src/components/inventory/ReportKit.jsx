// Shared pieces for Inventory > Reports pages.
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

export {
  ApprovalStatus,
  EmptyState,
  ErrorBanner,
  Field,
  KpiCard,
  PageHeader,
  PageShell,
  Pagination,
  TableSkeleton,
  Toast,
  ViewDrawer,
  btnOutline,
  btnPrimary,
  cardClass,
  eid,
  employeeLabel,
  inputClass,
  listOf,
  money,
  named,
  nest,
  num,
  qtyFmt,
  shortDate,
  useToast,
} from './AdjustmentKit';

export const CHART_COLORS = ['#0d5965', '#f29a0f', '#1a8291', '#f59e0b', '#838c9a', '#be123c', '#0ea5e9'];

export const chartTooltip = {
  contentStyle: {
    borderRadius: 12,
    border: '1px solid #e2e5ea',
    fontSize: 12,
    boxShadow: '0 8px 24px rgba(15,61,51,0.08)',
  },
};

export function exportCsv(filename, columns, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  rows.forEach((row) => {
    lines.push(columns.map((c) => esc(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(','));
  });
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function useSort(rows, defaultKey, defaultDir = 'desc') {
  const [sort, setSort] = useState({ key: defaultKey, dir: defaultDir });
  const sorted = useMemo(() => {
    const list = [...rows];
    const { key, dir } = sort;
    list.sort((a, b) => {
      const av = a?.[key];
      const bv = b?.[key];
      const an = typeof av === 'number' || (av != null && av !== '' && Number.isFinite(Number(av)));
      const bn = typeof bv === 'number' || (bv != null && bv !== '' && Number.isFinite(Number(bv)));
      let cmp = 0;
      if (an && bn) cmp = Number(av) - Number(bv);
      else cmp = String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return dir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [rows, sort]);
  function toggle(key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }
  return [sorted, sort, toggle];
}

export function SortTh({ label, col, sort, onSort, align = 'left' }) {
  const active = sort.key === col;
  return (
    <th className={`whitespace-nowrap px-3 py-2.5 font-semibold ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button type="button" onClick={() => onSort(col)} className="inline-flex items-center gap-1 hover:text-lime-100">
        {label}
        {active ? (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
      </button>
    </th>
  );
}

export function thClass() {
  return 'border-b border-stone-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500';
}

export function isPoReceived(po) {
  if (!po) return false;
  return Boolean(
    po.deliveryConfirmedAt ||
    po.convertedToBillId ||
    po.deliveryStatus === 'Delivered' ||
    po.status === 'Fulfilled'
  );
}

export function orderedQty(it) {
  const a = Number(it?.purchaseQty);
  if (Number.isFinite(a) && a) return a;
  return Number(it?.quantity) || 0;
}

export function purchaseItemList(p) {
  return Array.isArray(p?.items) ? p.items
    : Array.isArray(p?.PurchaseItems) ? p.PurchaseItems
    : Array.isArray(p?.BillLineItems) ? p.BillLineItems
    : [];
}

export function relName(row, ...keys) {
  for (const k of keys) {
    const v = row?.[k];
    if (v && typeof v === 'object' && v.name) return v.name;
    if (typeof v === 'string' && v) return v;
  }
  return '';
}
