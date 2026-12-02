import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import InventoryReportShell, { FilterField, ViewDrawer, formatBdt, formatQty } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatDate,
  formatDhaka,
  listOf,
  num,
  periodLabel,
  reportNo,
} from '../components/inventory/inventoryReportExport';

const MOVE_LABEL = {
  purchase: 'Purchase bill',
  order: 'Purchase order received',
  usage: 'Material usage',
  transfer: 'Stock transfer',
};

export default function StockReportPage() {
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [project, setProject] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [generatedAt, setGeneratedAt] = useState(() => formatDhaka());
  const [active, setActive] = useState(null);
  const [moves, setMoves] = useState(null);
  const [movesLoading, setMovesLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (project) params.project = project;
      if (category) params.category = category;
      const [sRes, pRes, cRes] = await Promise.all([
        api.get('/purchase/stock-report/all', { params }),
        api.get('/projects'),
        api.get('/category'),
      ]);
      setRows(listOf(sRes.data));
      setProjects(listOf(pRes.data));
      setCategories(listOf(cRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the stock report.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, project, category]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const close = num(r.closingQty ?? r.stockQty);
      if (stockFilter === 'out' && close > 0) return false;
      if (stockFilter === 'in' && close <= 0) return false;
      if (!q) return true;
      return [r.name, r.code, r.categoryName, r.unit].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, stockFilter]);

  const ledgerRows = useMemo(() => filtered.map((r) => {
    const close = num(r.closingQty ?? r.stockQty);
    return {
      __id: eid(r),
      __item: r,
      __alert: close <= 0,
      code: r.code,
      name: r.name,
      unit: r.unit || '—',
      openingQty: num(r.openingQty),
      inQty: num(r.inQty ?? r.purchased),
      outQty: num(r.outQty ?? r.used),
      closingQty: close,
      openingValue: num(r.openingValue),
      inValue: num(r.inValue),
      outValue: num(r.outValue),
      closingValue: num(r.stockValue ?? r.closingValue),
      categoryName: r.categoryName || 'Uncategorised',
    };
  }), [filtered]);

  const sections = useMemo(() => {
    const map = new Map();
    ledgerRows.forEach((r) => {
      const key = r.categoryName || 'Uncategorised';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([title, list]) => ({
      title,
      rows: list.sort((a, b) => String(a.name).localeCompare(String(b.name))),
      subtotal: {
        openingQty: list.reduce((s, r) => s + r.openingQty, 0),
        inQty: list.reduce((s, r) => s + r.inQty, 0),
        outQty: list.reduce((s, r) => s + r.outQty, 0),
        closingQty: list.reduce((s, r) => s + r.closingQty, 0),
        openingValue: list.reduce((s, r) => s + r.openingValue, 0),
        inValue: list.reduce((s, r) => s + r.inValue, 0),
        outValue: list.reduce((s, r) => s + r.outValue, 0),
        closingValue: list.reduce((s, r) => s + r.closingValue, 0),
      },
    }));
  }, [ledgerRows]);

  const grandTotal = {
    label: 'Grand Total',
    openingQty: ledgerRows.reduce((s, r) => s + r.openingQty, 0),
    inQty: ledgerRows.reduce((s, r) => s + r.inQty, 0),
    outQty: ledgerRows.reduce((s, r) => s + r.outQty, 0),
    closingQty: ledgerRows.reduce((s, r) => s + r.closingQty, 0),
    openingValue: ledgerRows.reduce((s, r) => s + r.openingValue, 0),
    inValue: ledgerRows.reduce((s, r) => s + r.inValue, 0),
    outValue: ledgerRows.reduce((s, r) => s + r.outValue, 0),
    closingValue: ledgerRows.reduce((s, r) => s + r.closingValue, 0),
  };

  const outCount = ledgerRows.filter((r) => r.__alert).length;
  const top = [...ledgerRows].sort((a, b) => b.closingValue - a.closingValue)[0];
  const summary = [
    { label: 'Stock value', value: formatBdt(grandTotal.closingValue) },
    { label: 'Closing qty', value: formatQty(grandTotal.closingQty) },
    { label: 'Items', value: String(ledgerRows.length), hint: `${outCount} out of stock` },
    { label: 'Highest value', value: top ? top.name : '—', hint: top ? formatBdt(top.closingValue) : '' },
  ];

  const charts = [
    {
      title: 'Stock value by category',
      money: true,
      items: sections.map((s) => ({ name: s.title, value: s.subtotal.closingValue })),
    },
    {
      title: 'Highest value items',
      money: true,
      items: [...ledgerRows].sort((a, b) => b.closingValue - a.closingValue).slice(0, 6)
        .map((r) => ({ name: r.name, value: r.closingValue })),
    },
  ];

  const columns = [
    { key: 'code', header: 'Code', xlsxWidth: 10, pdfWidth: 16 },
    { key: 'name', header: 'Item', xlsxWidth: 24 },
    { key: 'unit', header: 'Unit', xlsxWidth: 8, pdfWidth: 12 },
    { key: 'openingQty', header: 'Op. Qty', type: 'qty', pdfWidth: 16 },
    { key: 'inQty', header: 'In', type: 'qty', pdfWidth: 14 },
    { key: 'outQty', header: 'Out', type: 'qty', pdfWidth: 14 },
    { key: 'closingQty', header: 'Close Qty', type: 'qty', pdfWidth: 18 },
    { key: 'openingValue', header: 'Op. Value', type: 'money', pdfWidth: 22 },
    { key: 'inValue', header: 'In Value', type: 'money', pdfWidth: 20 },
    { key: 'outValue', header: 'Out Value', type: 'money', pdfWidth: 20 },
    { key: 'closingValue', header: 'Close Value', type: 'money', pdfWidth: 22 },
  ];

  const hasFilters = Boolean(from || to || project || category || search.trim() || stockFilter);
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const catName = categories.find((c) => String(eid(c)) === String(category))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : null,
    catName ? `Category: ${catName}` : null,
    stockFilter === 'in' ? 'In stock only' : stockFilter === 'out' ? 'Out of stock only' : null,
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ') || 'All items, company-wide';

  async function openItem(row) {
    const item = row.__item;
    if (!item) return;
    setActive(item);
    setMoves(null);
    setMovesLoading(true);
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (project) params.project = project;
      const res = await api.get(`/purchase/stock-report/${eid(item)}/movements`, { params });
      setMoves(res.data);
    } catch {
      setMoves({ item, movements: [] });
    } finally {
      setMovesLoading(false);
    }
  }

  return (
    <InventoryReportShell
      title="Stock Report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setCategory(''); setSearch(''); setStockFilter(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('STK')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No stock items match this period or these filters."
      onRowClick={openItem}
      rowHint="Click an item to inspect its movements. Out-of-stock items are highlighted."
      filters={(
        <>
          <FilterField label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></FilterField>
          <FilterField label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></FilterField>
          <FilterField label="Project">
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
            </select>
          </FilterField>
          <FilterField label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={eid(c)} value={eid(c)}>{c.name}</option>)}
            </select>
          </FilterField>
          <FilterField label="Stock">
            <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)}>
              <option value="">All items</option>
              <option value="in">In stock</option>
              <option value="out">Out of stock</option>
            </select>
          </FilterField>
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Item or code…" />
          </FilterField>
        </>
      )}
      drawer={(
        <div className="inv-print-hide">
          <ViewDrawer
            open={!!active}
            title={active ? `${active.name} — movements` : ''}
            onClose={() => { setActive(null); setMoves(null); }}
          >
            {movesLoading || !active ? (
              <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-8 animate-pulse rounded bg-stone-100" />)}</div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-stone-400">Closing qty</p>
                    <p className="font-semibold tabular-nums">{formatQty(moves?.item?.closingQty ?? active.closingQty ?? active.stockQty)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-stone-400">Value</p>
                    <p className="font-semibold tabular-nums">{formatBdt(moves?.item?.stockValue ?? active.stockValue ?? active.closingValue)}</p>
                  </div>
                </div>
                {(moves?.movements || []).length === 0 ? (
                  <p className="text-stone-500">No movements in this period.</p>
                ) : (
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="text-left text-[10px] uppercase tracking-wide text-stone-400">
                        <th className="py-1.5">Date</th>
                        <th className="py-1.5">Particulars</th>
                        <th className="py-1.5 text-right">Qty</th>
                        <th className="py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {moves.movements.map((m, i) => (
                        <tr key={i} className="border-t border-stone-100">
                          <td className="py-2 text-stone-600">{formatDate(m.date)}</td>
                          <td className="py-2">
                            <div className="font-medium text-stone-800">{MOVE_LABEL[m.type] || m.type}</div>
                            <div className="text-xs text-stone-400">{[m.code, m.note].filter(Boolean).join(' · ')}</div>
                          </td>
                          <td className={`py-2 text-right font-medium tabular-nums ${m.direction === 'in' ? 'text-emerald-700' : m.direction === 'out' ? 'text-rose-700' : ''}`}>
                            {m.direction === 'in' ? '+' : m.direction === 'out' ? '−' : ''}{formatQty(m.qty)}
                          </td>
                          <td className="py-2 text-right tabular-nums">{formatBdt(m.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </ViewDrawer>
        </div>
      )}
    />
  );
}
