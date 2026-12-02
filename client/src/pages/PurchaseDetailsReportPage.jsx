import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import InventoryReportShell, { FilterField } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatBdt,
  formatDhaka,
  isPoReceived,
  listOf,
  num,
  orderedQty,
  periodLabel,
  purchaseItemList,
  relName,
  reportNo,
} from '../components/inventory/inventoryReportExport';

function voucherPaidDue(row) {
  return { paid: num(row.paid), due: num(row.due) };
}

export default function PurchaseDetailsReportPage() {
  const [purchases, setPurchases] = useState([]);
  const [orders, setOrders] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [project, setProject] = useState('');
  const [supplier, setSupplier] = useState('');
  const [search, setSearch] = useState('');
  const [generatedAt, setGeneratedAt] = useState(() => formatDhaka());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      if (project) params.project = project;
      const [pRes, oRes, projRes] = await Promise.all([
        api.get('/purchase', { params }),
        api.get('/purchase-order', { params }),
        api.get('/projects'),
      ]);
      setPurchases(listOf(pRes.data));
      setOrders(listOf(oRes.data));
      setProjects(listOf(projRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load purchase details.');
      setPurchases([]);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const vouchers = useMemo(() => {
    const fromPurchases = purchases.map((p) => {
      const items = purchaseItemList(p);
      return {
        id: `purchase-${eid(p)}`,
        source: 'Purchase bill',
        href: eid(p) ? `/inventory-module/purchase/${eid(p)}` : '',
        code: p.code,
        date: p.date,
        supplier: relName(p, 'supplier', 'ChartOfAccount') || 'Unassigned supplier',
        project: relName(p, 'project', 'Project') || '—',
        site: relName(p, 'site', 'Site'),
        items,
        amount: num(p.grandTotal),
        paid: num(p.paid),
        due: num(p.due),
      };
    });
    const fromOrders = orders.map((o) => {
      const items = listOf(o.items);
      const bill = o.bill;
      const paid = bill ? num(bill.paid) : (o.paymentStatus === 'Paid' ? num(o.grandTotal) : 0);
      const due = bill ? num(bill.due) : Math.max(0, num(o.grandTotal) - paid);
      return {
        id: `order-${eid(o)}`,
        source: isPoReceived(o) ? 'Purchase order (received)' : 'Purchase order',
        href: eid(o) ? `/procurement-module/purchase-order/${eid(o)}` : '',
        code: o.code,
        date: o.date,
        supplier: relName(o, 'supplier') || 'Unassigned supplier',
        project: relName(o, 'project') || '—',
        site: relName(o, 'site'),
        items,
        amount: num(o.grandTotal),
        paid,
        due,
      };
    });
    return [...fromPurchases, ...fromOrders];
  }, [purchases, orders]);

  const suppliers = useMemo(
    () => [...new Set(vouchers.map((v) => v.supplier).filter(Boolean))].sort(),
    [vouchers],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (supplier && v.supplier !== supplier) return false;
      if (!q) return true;
      const hay = [v.code, v.supplier, v.project, v.site, v.source, ...v.items.map((it) => it.itemName)]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [vouchers, supplier, search]);

  const lines = useMemo(() => {
    const out = [];
    filtered.forEach((v) => {
      const items = v.items.length ? v.items : [{ itemName: '—', unit: '', purchaseQty: 0, quantity: 0, rate: 0, amount: v.amount }];
      items.forEach((it, i) => {
        const qty = orderedQty(it) || num(it.purchaseQty) || num(it.quantity);
        const first = i === 0;
        const pd = voucherPaidDue(v);
        out.push({
          __id: `${v.id}-${i}`,
          __voucher: v,
          date: v.date,
          code: v.code,
          source: v.source,
          href: v.href,
          supplier: v.supplier,
          project: v.project,
          item: it.itemName || '—',
          unit: it.unit || '',
          qty,
          rate: num(it.rate),
          amount: num(it.amount ?? num(it.rate) * qty),
          paid: first ? pd.paid : '',
          due: first ? pd.due : '',
        });
      });
    });
    out.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.code || '').localeCompare(String(b.code || '')));
    return out;
  }, [filtered]);

  const bySupplier = useMemo(() => {
    const map = new Map();
    lines.forEach((r) => {
      const key = r.supplier || 'Unassigned supplier';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [lines]);

  const sections = useMemo(() => bySupplier.map(([name, rows]) => ({
    title: name,
    rows,
    subtotal: {
      qty: rows.reduce((s, r) => s + num(r.qty), 0),
      amount: rows.reduce((s, r) => s + num(r.amount), 0),
      paid: rows.reduce((s, r) => s + num(r.paid), 0),
      due: rows.reduce((s, r) => s + num(r.due), 0),
    },
  })), [bySupplier]);

  const itemSections = useMemo(() => {
    const map = new Map();
    lines.forEach((r) => {
      const key = r.item || '—';
      const cur = map.get(key) || { item: key, qty: 0, amount: 0 };
      cur.qty += num(r.qty);
      cur.amount += num(r.amount);
      map.set(key, cur);
    });
    const rows = [...map.values()].sort((a, b) => b.amount - a.amount);
    if (!rows.length) return [];
    return [{
      title: 'Item-wise summary',
      rows: rows.map((r) => ({
        __id: `item-${r.item}`,
        date: '',
        code: '',
        source: '',
        supplier: '',
        project: '',
        item: r.item,
        qty: r.qty,
        rate: r.qty ? r.amount / r.qty : 0,
        amount: r.amount,
        paid: '',
        due: '',
      })),
      subtotal: {
        qty: rows.reduce((s, r) => s + r.qty, 0),
        amount: rows.reduce((s, r) => s + r.amount, 0),
      },
    }];
  }, [lines]);

  const allSections = [...sections, ...itemSections];

  const grandTotal = {
    label: 'Grand Total',
    qty: lines.reduce((s, r) => s + num(r.qty), 0),
    amount: filtered.reduce((s, v) => s + v.amount, 0),
    paid: filtered.reduce((s, v) => s + v.paid, 0),
    due: filtered.reduce((s, v) => s + v.due, 0),
  };

  const summary = [
    { label: 'Vouchers', value: String(filtered.length) },
    { label: 'Purchase value', value: formatBdt(grandTotal.amount) },
    { label: 'Paid', value: formatBdt(grandTotal.paid) },
    { label: 'Due', value: formatBdt(grandTotal.due) },
  ];

  const charts = [
    {
      title: 'Value by supplier',
      money: true,
      items: sections.map((s) => ({ name: s.title, value: s.subtotal.amount })),
    },
    {
      title: 'Value by item',
      money: true,
      items: (itemSections[0]?.rows || []).map((r) => ({ name: r.item, value: r.amount })),
    },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14, pdfWidth: 22 },
    {
      key: 'code',
      header: 'Voucher',
      xlsxWidth: 16,
      render: (row) => (row.href && row.code
        ? <Link to={row.href} className="font-semibold text-[#0f3d33] underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>{row.code}</Link>
        : (row.code || '')),
    },
    { key: 'source', header: 'Source', xlsxWidth: 22 },
    { key: 'project', header: 'Project', xlsxWidth: 18 },
    { key: 'item', header: 'Item', xlsxWidth: 22 },
    { key: 'qty', header: 'Qty', type: 'qty' },
    { key: 'rate', header: 'Rate', type: 'money' },
    { key: 'amount', header: 'Amount', type: 'money' },
    { key: 'paid', header: 'Paid', type: 'money' },
    { key: 'due', header: 'Due', type: 'money' },
  ];

  const hasFilters = Boolean(from || to || project || supplier || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : null,
    supplier ? `Supplier: ${supplier}` : null,
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ') || 'All suppliers and projects';

  return (
    <InventoryReportShell
      title="Purchase Details"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setSupplier(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('PD')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={allSections}
      grandTotal={grandTotal}
      emptyText="No purchase bills or purchase orders in this period."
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
          <FilterField label="Supplier">
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">All suppliers</option>
              {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </FilterField>
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Voucher, item…" />
          </FilterField>
        </>
      )}
    />
  );
}
