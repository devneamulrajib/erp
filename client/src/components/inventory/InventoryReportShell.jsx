import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ChevronDown, ChevronRight, Download, Eye, FileSpreadsheet, FileText,
  LayoutDashboard, Loader2, Printer, RotateCcw, X,
} from 'lucide-react';
import Topbar from '../Topbar';
import logo from '../../assets/trikon-logo.png';
import { ErrorBanner, ViewDrawer } from './AdjustmentKit';
import {
  COMPANY,
  COMPANY_SUB,
  cellText,
  downloadCsv,
  downloadPdfFromElement,
  downloadXlsx,
  formatBdt,
  formatQty,
  reportFileName,
} from './inventoryReportExport';

export const REPORT_TABS = [
  { to: '/inventory-module/reports/purchase-details', label: 'Purchase Details', short: 'Purchase' },
  { to: '/inventory-module/reports/purchase-order-receive-details', label: 'PO Receive Details', short: 'PO Receive' },
  { to: '/inventory-module/reports/stock', label: 'Stock Report', short: 'Stock' },
  { to: '/inventory-module/reports/material-usage', label: 'Material Usage', short: 'Usage' },
];

export const PROJECT_REPORT_TABS = [
  { to: '/project-module/reports/project-summary', label: 'Summary', short: 'Summary' },
  { to: '/project-module/reports/project-progress', label: 'Progress', short: 'Progress' },
  { to: '/project-module/reports/project-wise-income', label: 'Income & cost', short: 'Income' },
  { to: '/project-module/reports/amount-usage', label: 'Where money went', short: 'Usage' },
];

const CHART_COLORS = ['#0d5965', '#1a8291', '#f29a0f', '#f59e0b', '#5f6979', '#838c9a', '#365c51', '#cbd0d8'];
const CARD = 'rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const KPI_TILES = [
  'bg-[#0d5965] text-[#fddb91]',
  'bg-lime-100 text-[#0d5965]',
  'bg-amber-50 text-amber-800',
  'bg-stone-100 text-[#0d5965]',
];

const PRINT_CSS = `
  .inv-rpt { --forest: #0d5965; --cream: #f6f7f9; --lime: #fddb91; --ink: #151a22; --rule: #cbd0d8; }
  .inv-rpt input[type="date"], .inv-rpt input[type="search"], .inv-rpt input[type="text"], .inv-rpt select {
    height: 34px; border: 1px solid #e2e5ea; background: #fff; border-radius: 6px;
    padding: 0 10px; font-size: 12px; color: #151a22; outline: none;
  }
  .inv-rpt input:focus, .inv-rpt select:focus { border-color: #0d5965; box-shadow: 0 0 0 3px rgba(15,61,51,.12); }
  .inv-paper {
    width: 210mm; max-width: 100%; margin: 0 auto; background: #fff;
    color: #151a22; box-shadow: 0 18px 50px rgba(15,61,51,.10);
    border: 1px solid #e2e5ea; padding: 14mm 14mm 16mm;
  }
  .inv-paper table { width: 100%; border-collapse: collapse; }
  .inv-paper thead th {
    background: #0d5965; color: #fddb91; font-size: 9px; font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase; padding: 6px 6px;
    border: 1px solid #0d5965;
  }
  .inv-paper td { border: 1px solid #e2e5ea; padding: 5px 6px; font-size: 11px; vertical-align: middle; }
  .inv-paper .grp td { background: #0d5965; color: #fddb91; font-weight: 700; letter-spacing: .05em; font-size: 10px; text-transform: uppercase; border-color: #0d5965; }
  .inv-paper .sub td { background: #f6f7f9; color: #0d5965; font-weight: 700; border-top: 1px solid #0d5965; }
  .inv-paper .grand td { background: #0d5965; color: #fddb91; font-weight: 700; border-color: #0d5965; }
  .inv-paper .alert td { background: #fff1f2; color: #9f1239; }
  .inv-paper .lead td { font-weight: 700; }
  .inv-paper .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .inv-bar { height: 7px; background: #e2e5ea; border-radius: 99px; overflow: hidden; }
  .inv-bar > span { display: block; height: 100%; background: #0d5965; border-radius: 99px; }
  /* Off-screen A4 host: laid out at a fixed 210mm width so html2canvas never sees 0×0.
     Never use display:none or visibility:hidden on this node. */
  .inv-paper-host {
    position: fixed;
    left: -10000px;
    top: 0;
    width: 210mm;
    min-height: 1px;
    overflow: visible;
    pointer-events: none;
    z-index: -1;
  }
  .inv-paper-host .inv-paper {
    width: 210mm !important;
    max-width: 210mm !important;
    margin: 0 !important;
  }
  .inv-paper.inv-capture {
    box-shadow: none !important;
    border: none !important;
    width: 210mm !important;
    max-width: none !important;
    margin: 0 !important;
  }
  .inv-dash table { width: 100%; border-collapse: collapse; }
  .inv-dash thead th {
    position: sticky; top: 0; z-index: 1;
    background: #0d5965; color: #fddb91; font-size: 11px; font-weight: 700;
    letter-spacing: .04em; text-transform: uppercase; padding: 10px 12px;
    text-align: left; white-space: nowrap;
  }
  .inv-dash thead th.num, .inv-dash td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .inv-dash td { padding: 9px 12px; font-size: 13px; border-bottom: 1px solid #f6f7f9; vertical-align: middle; color: #151a22; }
  .inv-dash tr.grp td { background: #0d5965; color: #fddb91; font-weight: 700; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; border-bottom: 0; }
  .inv-dash tr.sub td { background: #f6f7f9; color: #0d5965; font-weight: 700; border-top: 1px solid #e2e5ea; border-bottom: 1px solid #e2e5ea; }
  .inv-dash tr.grand td { background: #0d5965; color: #fddb91; font-weight: 700; border: 0; }
  .inv-dash tr.alert td { background: #fff1f2; color: #9f1239; }
  .inv-dash tr.lead td { font-weight: 700; }
  .inv-dash tbody tr.data:hover td { background: #f6f7f9; }
  @media print {
    @page { size: A4 portrait; margin: 10mm 10mm 12mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .inv-print-hide, .inv-dash, .inv-preview { display: none !important; }
    .inv-rpt { background: #fff !important; }
    .inv-paper-host {
      position: static !important;
      left: auto !important;
      top: auto !important;
      width: auto !important;
      z-index: auto !important;
      pointer-events: auto !important;
    }
    .inv-paper {
      width: 100% !important; max-width: none !important; margin: 0 !important;
      border: none !important; box-shadow: none !important; padding: 0 !important;
    }
    .inv-paper thead { display: table-header-group; }
    .inv-paper tr { break-inside: avoid; page-break-inside: avoid; }
    .inv-sign { break-inside: avoid; }
  }
`;

function FilterField({ label, children }) {
  return (
    <label className="flex min-w-[140px] flex-1 flex-col gap-0.5">
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-stone-500">{label}</span>
      {children}
    </label>
  );
}

function DownloadMenu({ onAction, busy }) {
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
        className="inline-flex h-9 items-center gap-2 rounded-md bg-[#0d5965] px-3.5 text-sm font-semibold text-[#fddb91] shadow-sm transition hover:bg-[#0a2c25] disabled:opacity-60"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        Download
        <ChevronDown className="size-3.5 opacity-80" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-56 overflow-hidden rounded-md border border-stone-200 bg-white py-1 shadow-xl">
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

function MiniBars({ title, items, money }) {
  const list = (items || []).slice(0, 6);
  const max = Math.max(...list.map((i) => Math.abs(Number(i.value) || 0)), 1);
  if (!list.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#0d5965]">{title}</h3>
      <ul className="space-y-1.5">
        {list.map((it) => (
          <li key={it.name} className="grid grid-cols-[1fr_90px_72px] items-center gap-2">
            <span className="truncate text-[11px] text-stone-600">{it.name}</span>
            <div className="inv-bar">
              <span style={{ width: `${(Math.abs(Number(it.value) || 0) / max) * 100}%` }} />
            </div>
            <span className="text-right text-[11px] font-semibold tabular-nums text-[#0d5965]">
              {money ? formatBdt(it.value) : formatQty(it.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LedgerTable({ columns, sections, grandTotal, emptyText, onRowClick }) {
  const cols = columns || [];
  const hasRows = (sections || []).some((s) => (s.rows || []).length);
  return (
    <div className="overflow-x-auto">
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : (c.align === 'right' ? 'num' : 'text-left')}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!hasRows ? (
            <tr>
              <td colSpan={cols.length} className="py-10 text-center text-sm italic text-stone-500">
                {emptyText || 'No transactions in this period.'}
              </td>
            </tr>
          ) : (sections || []).map((sec, si) => (
            <LedgerSection key={sec.title || si} sec={sec} cols={cols} onRowClick={onRowClick} />
          ))}
        </tbody>
        {hasRows && grandTotal ? (
          <tfoot>
            <tr className="grand">
              {cols.map((c, i) => (
                <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
                  {c.key in grandTotal ? cellText(c, grandTotal) : (i === 0 ? (grandTotal.label || 'Grand Total') : '')}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

function LedgerSection({ sec, cols, onRowClick }) {
  return (
    <>
      {sec.title ? (
        <tr className="grp">
          <td colSpan={cols.length}>{sec.title}</td>
        </tr>
      ) : null}
      {(sec.rows || []).map((row, i) => (
        <tr
          key={row.__id || i}
          className={`${row.__alert ? 'alert' : ''} ${row.__lead ? 'lead' : ''} ${onRowClick ? 'cursor-pointer hover:bg-[#f6f7f9]' : ''}`}
          onClick={onRowClick ? () => onRowClick(row) : undefined}
        >
          {cols.map((c) => (
            <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
              {c.render ? c.render(row) : (cellText(c, row) || (c.type ? '—' : ''))}
            </td>
          ))}
        </tr>
      ))}
      {sec.subtotal ? (
        <tr className="sub">
          {cols.map((c, i) => (
            <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
              {c.key in sec.subtotal ? cellText(c, sec.subtotal) : (i === 0 ? 'Subtotal' : '')}
            </td>
          ))}
        </tr>
      ) : null}
    </>
  );
}

function ReportPaper({
  title, period, generatedAt, reportNo, filterSummary, description,
  summary, charts, columns, sections, grandTotal, emptyText, onRowClick, notes, paperRef,
  companySub = COMPANY_SUB,
}) {
  return (
    <article ref={paperRef} className="inv-paper" aria-label={title}>
      <header className="flex items-start justify-between gap-6 border-b-2 border-[#0d5965] pb-4">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Trikon Holdings" className="h-12 w-auto object-contain" />
          <div>
            <div className="text-lg font-bold tracking-tight text-[#0d5965]">{COMPANY}</div>
            <div className="text-[11px] text-stone-500">{companySub}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">Official report</div>
          <h1 className="text-xl font-bold text-[#0d5965]">{title}</h1>
          <div className="mt-1 text-[11px] text-stone-600">
            Period: <strong>{period || 'All dates'}</strong>
            <span className="mx-1.5 text-stone-300">·</span>
            Generated: {generatedAt}
          </div>
          <div className="text-[11px] text-stone-500">
            Report no. <span className="font-mono font-semibold text-[#0d5965]">{reportNo}</span>
          </div>
        </div>
      </header>

      {description ? (
        <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-stone-600">{description}</p>
      ) : null}

      {filterSummary ? (
        <p className="mt-3 text-[11px] text-stone-500">
          Filters applied: <span className="text-stone-700">{filterSummary}</span>
        </p>
      ) : null}

      {summary?.length ? (
        <section className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded border border-[#0d5965] bg-[#0d5965] sm:grid-cols-4">
          {summary.map((k) => (
            <div key={k.label} className="bg-white px-3 py-3">
              <div className="text-[9px] font-bold uppercase tracking-[0.1em] text-stone-500">{k.label}</div>
              <div className="mt-1 text-lg font-bold tabular-nums text-[#0d5965]">{k.value}</div>
              {k.hint ? <div className="text-[10px] text-stone-500">{k.hint}</div> : null}
            </div>
          ))}
        </section>
      ) : null}

      {charts?.length ? (
        <section className="mt-5 grid gap-6 sm:grid-cols-2">
          {charts.map((ch) => (
            <MiniBars key={ch.title} title={ch.title} items={ch.items} money={ch.money} />
          ))}
        </section>
      ) : null}

      <section className="mt-6">
        <LedgerTable
          columns={columns}
          sections={sections}
          grandTotal={grandTotal}
          emptyText={emptyText}
          onRowClick={onRowClick}
        />
      </section>

      {notes}

      <footer className="inv-sign mt-10 grid grid-cols-3 gap-8 border-t border-stone-200 pt-8 text-center text-[11px] text-stone-500">
        {['Prepared by', 'Checked by', 'Approved by'].map((l) => (
          <div key={l}>
            <div className="mb-8 border-b border-stone-400" />
            {l}
          </div>
        ))}
      </footer>
      <p className="mt-4 text-center text-[10px] text-stone-400">
        This document was generated electronically by the Trikon Holdings ERP and is valid without a wet signature.
        Page numbers are applied when printed or saved as PDF.
      </p>
    </article>
  );
}

function ChartTooltip({ active, payload, label, money }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-stone-700">{label || payload[0]?.name}</p>
      {payload.map((p) => (
        <p key={p.dataKey || p.name} className="tabular-nums text-[#0d5965]">
          {p.name ? `${p.name}: ` : ''}{money ? formatBdt(p.value) : formatQty(p.value)}
        </p>
      ))}
    </div>
  );
}

function looksLikePie(chart, items) {
  if (/time|date|trend|over time/i.test(chart.title || '')) return false;
  const n = (items || []).length;
  return n >= 2 && n <= 6;
}

function DashChart({ chart }) {
  const items = (chart.items || []).map((it) => ({
    name: String(it.name ?? '—'),
    value: Number(it.value) || 0,
  })).filter((it) => it.name);
  if (!items.length) return null;
  const pie = looksLikePie(chart, items);
  return (
    <div className={`${CARD} p-5`}>
      <h3 className="mb-4 text-sm font-semibold text-[#0d5965]">{chart.title}</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          {pie ? (
            <PieChart>
              <Pie
                data={items}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={86}
                paddingAngle={2}
              >
                {items.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip money={chart.money} />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          ) : (
            <BarChart data={items} margin={{ top: 4, right: 8, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e5ea" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475160' }} interval={0} angle={items.length > 5 ? -25 : 0} height={items.length > 5 ? 56 : 28} />
              <YAxis tick={{ fontSize: 11, fill: '#475160' }} tickFormatter={(v) => (chart.money ? formatBdt(v).replace('৳', '') : formatQty(v))} width={72} />
              <Tooltip content={<ChartTooltip money={chart.money} />} />
              <Bar dataKey="value" name={chart.title} radius={[4, 4, 0, 0]} maxBarSize={36}>
                {items.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function trendFromSections(sections) {
  const map = new Map();
  (sections || []).forEach((sec) => {
    (sec.rows || []).forEach((r) => {
      if (!r.date || r.__lead) return;
      const raw = String(r.date);
      const d = raw.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      const val = Number(r.amount ?? r.closingValue ?? r.value ?? 0);
      map.set(d, (map.get(d) || 0) + val);
    });
  });
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, value]) => ({ name, value }));
}

function KpiCard({ label, value, hint, i }) {
  const negative = /[-(]/.test(String(value || '')) && /loss|due|pending|negative|deficit/i.test(`${label} ${hint || ''}`)
    || /^-|^\(/.test(String(value || '').replace('৳', '').trim())
    || /\(.*\)/.test(String(value || '')) && /loss/i.test(label);
  const rose = typeof value === 'string' && (value.includes('(') && /loss|due/i.test(label));
  return (
    <div className={`${CARD} p-5`}>
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-medium text-slate-500">{label}</p>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${KPI_TILES[i % KPI_TILES.length]}`}>
          {String(i + 1).padStart(2, '0')}
        </span>
      </div>
      <p className={`mt-3 truncate text-2xl font-semibold tabular-nums tracking-tight ${negative || rose ? 'text-rose-600' : 'text-slate-900'}`}>
        {value}
      </p>
      {hint ? <p className="mt-1 truncate text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

function rowSortValue(row, col) {
  if (!col) return '';
  const v = row[col.key];
  if (col.type === 'money' || col.type === 'qty' || col.type === 'number') return Number(v) || 0;
  return String(v ?? '').toLowerCase();
}

function DashTable({ columns, sections, grandTotal, emptyText, onRowClick }) {
  const cols = columns || [];
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [collapsed, setCollapsed] = useState(() => new Set());
  const hasGroups = (sections || []).some((s) => s.title);
  const hasRows = (sections || []).some((s) => (s.rows || []).length);

  const viewed = useMemo(() => (sections || []).map((sec) => {
    const colsNow = columns || [];
    const rows = [...(sec.rows || [])];
    if (sort.key) {
      const col = colsNow.find((c) => c.key === sort.key);
      rows.sort((a, b) => {
        const av = rowSortValue(a, col);
        const bv = rowSortValue(b, col);
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return sort.dir === 'desc' ? -cmp : cmp;
      });
    }
    return { ...sec, rows };
  }), [sections, sort, columns]);

  function toggleSort(key) {
    setSort((s) => (s.key !== key ? { key, dir: 'asc' } : { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }));
  }
  function toggleGroup(title) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title); else next.add(title);
      return next;
    });
  }
  function setAll(open) {
    if (open) setCollapsed(new Set());
    else setCollapsed(new Set((sections || []).map((s) => s.title).filter(Boolean)));
  }

  return (
    <div className={`${CARD} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3">
        <h3 className="text-sm font-semibold text-[#0d5965]">Detailed report</h3>
        {hasGroups ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setAll(true)} className="text-xs font-medium text-[#0d5965] hover:underline">Expand all</button>
            <span className="text-stone-300">·</span>
            <button type="button" onClick={() => setAll(false)} className="text-xs font-medium text-[#0d5965] hover:underline">Collapse all</button>
          </div>
        ) : null}
      </div>
      <div className="inv-dash max-h-[70vh] overflow-auto">
        <table>
          <thead>
            <tr>
              {cols.map((c) => {
                const numeric = c.type === 'money' || c.type === 'qty' || c.align === 'right';
                const active = sort.key === c.key;
                return (
                  <th key={c.key} className={numeric ? 'num' : ''}>
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      {c.header}
                      <span className={`text-[10px] ${active ? 'text-[#fddb91]' : 'opacity-40'}`}>
                        {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {!hasRows ? (
              <tr>
                <td colSpan={cols.length} className="py-16 text-center">
                  <p className="text-sm font-medium text-slate-700">Nothing to show</p>
                  <p className="mt-1 text-xs text-slate-400">{emptyText || 'No transactions in this period.'}</p>
                </td>
              </tr>
            ) : viewed.map((sec, si) => {
              const closed = sec.title && collapsed.has(sec.title);
              return (
                <DashSection
                  key={sec.title || si}
                  sec={sec}
                  cols={cols}
                  closed={closed}
                  onToggle={() => sec.title && toggleGroup(sec.title)}
                  onRowClick={onRowClick}
                />
              );
            })}
          </tbody>
          {hasRows && grandTotal ? (
            <tfoot>
              <tr className="grand">
                {cols.map((c, i) => (
                  <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
                    {c.key in grandTotal ? cellText(c, grandTotal) : (i === 0 ? (grandTotal.label || 'Grand Total') : '')}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {onRowClick ? (
        <p className="border-t border-stone-100 px-5 py-2 text-[11px] text-stone-500">Click a row to view more detail.</p>
      ) : null}
    </div>
  );
}

function DashSection({ sec, cols, closed, onToggle, onRowClick }) {
  return (
    <>
      {sec.title ? (
        <tr className="grp cursor-pointer" onClick={onToggle}>
          <td colSpan={cols.length}>
            <span className="inline-flex items-center gap-2">
              {closed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              {sec.title}
              <span className="font-normal normal-case tracking-normal opacity-70">({(sec.rows || []).length})</span>
            </span>
          </td>
        </tr>
      ) : null}
      {closed ? null : (
        <>
          {(sec.rows || []).map((row, i) => (
            <tr
              key={row.__id || i}
              className={`data ${row.__alert ? 'alert' : ''} ${row.__lead ? 'lead' : ''} ${onRowClick ? 'cursor-pointer' : ''}`}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {cols.map((c) => (
                <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
                  {c.render ? c.render(row) : (cellText(c, row) || (c.type ? '—' : ''))}
                </td>
              ))}
            </tr>
          ))}
          {sec.subtotal ? (
            <tr className="sub">
              {cols.map((c, i) => (
                <td key={c.key} className={c.type === 'money' || c.type === 'qty' ? 'num' : ''}>
                  {c.key in sec.subtotal ? cellText(c, sec.subtotal) : (i === 0 ? 'Subtotal' : '')}
                </td>
              ))}
            </tr>
          ) : null}
        </>
      )}
    </>
  );
}

function PreviewModal({ title, onClose, children }) {
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="inv-preview fixed inset-0 z-50 flex flex-col bg-stone-900/50">
      <div className="inv-print-hide flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-[#0d5965]">Report preview</p>
          <p className="text-xs text-stone-500">{title} — this is the document that PDF, Excel, CSV and Print will use.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 hover:bg-[#f6f7f9]"
        >
          <X className="size-4" /> Close
        </button>
      </div>
      <div className="flex-1 overflow-auto bg-[#f6f7f9] px-3 py-6 sm:px-6">
        {children}
      </div>
    </div>
  );
}

export default function InventoryReportShell({
  title,
  description = '',
  tabs = REPORT_TABS,
  moduleLabel = 'Inventory report',
  companySub = COMPANY_SUB,
  loading,
  error,
  onRetry,
  filters,
  hasFilters,
  onReset,
  period,
  generatedAt,
  reportNo,
  filterSummary,
  summary = [],
  charts = [],
  columns = [],
  sections = [],
  grandTotal,
  emptyText,
  onRowClick,
  notes,
  drawer,
  children,
}) {
  const location = useLocation();
  const paperRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);

  const paperProps = {
    title, description, period, generatedAt, reportNo, filterSummary,
    summary, charts, columns, sections, grandTotal, emptyText, notes,
    companySub,
  };

  const trend = useMemo(() => trendFromSections(sections), [sections]);
  const allCharts = useMemo(() => {
    const list = [...(charts || [])];
    if (trend.length >= 2 && !list.some((c) => /time|date|trend|over time/i.test(c.title || ''))) {
      list.unshift({ title: 'Trend over time', items: trend, money: true });
    }
    return list;
  }, [charts, trend]);

  async function onAction(kind) {
    if (kind === 'print') { window.print(); return; }
    const spec = { title, period, generatedAt, reportNo, filterSummary, columns, sections, grandTotal };
    setBusy(true);
    try {
      if (kind === 'csv') downloadCsv(spec);
      else if (kind === 'xlsx') await downloadXlsx(spec);
      else if (kind === 'pdf') await downloadPdfFromElement(paperRef.current, reportFileName(title, 'pdf'));
    } finally { setBusy(false); }
  }

  return (
    <div className="inv-rpt min-h-screen bg-[#f6f7f9] text-stone-800">
      <style>{PRINT_CSS}</style>
      <div className="inv-print-hide">
        <Topbar />
      </div>

      <div className="inv-dash">
        <div className="inv-print-hide sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-3 py-2 sm:px-6">
            <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
              {tabs.map((t) => (
                <NavLink
                  key={t.to}
                  to={t.to}
                  className={() => `whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    location.pathname === t.to
                      ? 'bg-[#0d5965] text-[#fddb91]'
                      : 'text-stone-600 hover:bg-[#f6f7f9]'
                  }`}
                >
                  <span className="sm:hidden">{t.short || t.label}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </NavLink>
              ))}
            </nav>
            <button
              type="button"
              onClick={() => setPreview(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 text-sm font-medium text-[#0d5965] hover:bg-[#f6f7f9]"
            >
              <Eye className="size-4" />
              <span className="hidden sm:inline">Preview report</span>
              <span className="sm:hidden">Preview</span>
            </button>
            <DownloadMenu onAction={onAction} busy={busy} />
          </div>
          <div className="border-t border-stone-100 bg-[#f6f7f9]/70">
            <div className="mx-auto flex max-w-6xl flex-wrap items-end gap-3 px-3 py-3 sm:px-6">
              {filters}
              {hasFilters && onReset ? (
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex h-[34px] items-center gap-1 rounded-md border border-stone-200 bg-white px-3 text-xs font-medium text-stone-600 hover:bg-white"
                >
                  <RotateCcw className="size-3.5" /> Reset
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
          {error ? <div className="mb-4"><ErrorBanner error={error} onRetry={onRetry} /></div> : null}

          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-stone-500">
                <LayoutDashboard className="size-3.5" /> {moduleLabel}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#0d5965]">{title}</h1>
              {description ? (
                <p className="mt-2 max-w-3xl rounded-xl border border-[#d3ecef] bg-[#edf7f8] px-4 py-3 text-sm leading-relaxed text-[#151a22]">
                  {description}
                </p>
              ) : null}
              <p className="mt-2 text-sm text-stone-500">
                {period ? <>Period: <span className="font-medium text-stone-700">{period}</span></> : 'All dates'}
                {generatedAt ? <><span className="mx-1.5 text-stone-300">·</span>Generated {generatedAt}</> : null}
                {reportNo ? <><span className="mx-1.5 text-stone-300">·</span><span className="font-mono text-xs text-stone-500">{reportNo}</span></> : null}
              </p>
              {filterSummary ? <p className="mt-1 text-xs text-stone-400">Filters: {filterSummary}</p> : null}
            </div>
          </div>

          {loading ? (
            <div className={`${CARD} flex items-center justify-center gap-2 py-20 text-sm text-stone-500`}>
              <Loader2 className="size-4 animate-spin" /> Loading report…
            </div>
          ) : (
            <div className="space-y-5">
              {summary?.length ? (
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {summary.map((k, i) => (
                    <KpiCard key={k.label} label={k.label} value={k.value} hint={k.hint} i={i} />
                  ))}
                </section>
              ) : null}

              {allCharts.length ? (
                <section className={`grid gap-4 ${allCharts.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
                  {allCharts.map((ch) => (
                    <DashChart key={ch.title} chart={ch} />
                  ))}
                </section>
              ) : null}

              <DashTable
                columns={columns}
                sections={sections}
                grandTotal={grandTotal}
                emptyText={emptyText}
                onRowClick={onRowClick}
              />

              {notes ? <div className={`${CARD} px-5 py-4 text-sm text-stone-600`}>{notes}</div> : null}
              {children}
            </div>
          )}
        </div>
      </div>

      <div className="inv-paper-host" aria-hidden="true">
        <ReportPaper {...paperProps} onRowClick={undefined} paperRef={paperRef} />
      </div>

      {preview ? (
        <PreviewModal title={title} onClose={() => setPreview(false)}>
          <ReportPaper {...paperProps} onRowClick={undefined} />
        </PreviewModal>
      ) : null}

      {drawer}
    </div>
  );
}

export { FilterField, ViewDrawer, formatBdt, formatQty, reportFileName };
