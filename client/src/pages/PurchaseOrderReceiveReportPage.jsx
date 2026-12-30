import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import InventoryReportShell, { FilterField } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatDhaka,
  formatQty,
  isPoReceived,
  listOf,
  num,
  orderedQty,
  periodLabel,
  relName,
  reportNo,
} from '../components/inventory/inventoryReportExport';

function receiveLines(orders) {
  const rows = [];
  orders.forEach((po) => {
    const received = isPoReceived(po);
    const items = listOf(po.items);
    const project = relName(po, 'project', 'Project') || '—';
    const site = relName(po, 'site', 'Site');
    const supplier = relName(po, 'supplier') || 'Unassigned supplier';
    const bill = po.bill || {};
    const list = items.length ? items : [{ itemName: '—', unit: '', purchaseQty: 0, quantity: 0, rate: 0, amount: num(po.grandTotal) }];
    list.forEach((it, i) => {
      const ord = orderedQty(it);
      const line = (po.receiptSummary?.lines || []).find((l) => Number(l.purchaseOrderItemId) === Number(it.id));
      const rec = line ? num(line.received) : (received ? ord : 0);
      rows.push({
        __id: `${eid(po)}-${i}`,
        date: po.date,
        code: po.code,
        href: eid(po) ? `/procurement-module/purchase-order/${eid(po)}` : '',
        supplier,
        project,
        site,
        item: it.itemName || '—',
        unit: it.unit || '',
        ordered: ord,
        received: rec,
        pending: Math.max(0, ord - rec),
        rate: num(it.rate),
        amount: num(it.amount ?? num(it.rate) * ord),
        receivedFlag: received,
        status: received ? 'Received' : (po.deliveryStatus || po.status || 'Open'),
        bill: bill.code || '',
        poId: eid(po),
        projectId: po.projectId ?? po.project?.id ?? po.Project?.id,
      });
    });
  });
  return rows;
}

export default function PurchaseOrderReceiveReportPage() {
  const [orders, setOrders] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [project, setProject] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [generatedAt, setGeneratedAt] = useState(() => formatDhaka());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [oRes, pRes] = await Promise.all([api.get('/purchase-order'), api.get('/projects')]);
      setOrders(listOf(oRes.data));
      setProjects(listOf(pRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load purchase order receive details.');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const lines = useMemo(() => receiveLines(orders), [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((r) => {
      if (from && String(r.date || '').slice(0, 10) < from) return false;
      if (to && String(r.date || '').slice(0, 10) > to) return false;
      if (project && String(r.projectId || '') !== String(project)) return false;
      if (status === 'received' && !r.receivedFlag) return false;
      if (status === 'pending' && r.receivedFlag) return false;
      if (!q) return true;
      return [r.code, r.supplier, r.project, r.site, r.item, r.bill, r.status]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    }).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }, [lines, from, to, project, status, search]);

  const bySupplier = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const key = r.supplier || 'Unassigned supplier';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const sections = bySupplier.map(([name, rows]) => ({
    title: name,
    rows,
    subtotal: {
      ordered: rows.reduce((s, r) => s + r.ordered, 0),
      received: rows.reduce((s, r) => s + r.received, 0),
      pending: rows.reduce((s, r) => s + r.pending, 0),
      amount: rows.reduce((s, r) => s + r.amount, 0),
    },
  }));

  const grandTotal = {
    label: 'Grand Total',
    ordered: filtered.reduce((s, r) => s + r.ordered, 0),
    received: filtered.reduce((s, r) => s + r.received, 0),
    pending: filtered.reduce((s, r) => s + r.pending, 0),
    amount: filtered.reduce((s, r) => s + r.amount, 0),
  };

  const poCount = new Set(filtered.map((r) => r.code)).size;
  const summary = [
    { label: 'Purchase orders', value: String(poCount), hint: `${filtered.length} line${filtered.length === 1 ? '' : 's'}` },
    { label: 'Ordered qty', value: formatQty(grandTotal.ordered) },
    { label: 'Received qty', value: formatQty(grandTotal.received) },
    { label: 'Pending qty', value: formatQty(grandTotal.pending) },
  ];

  const charts = [
    {
      title: 'Value by supplier',
      money: true,
      items: sections.map((s) => ({ name: s.title, value: s.subtotal.amount })),
    },
    {
      title: 'Received vs pending lines',
      money: false,
      items: [
        { name: 'Received', value: filtered.filter((r) => r.receivedFlag).length },
        { name: 'Pending', value: filtered.filter((r) => !r.receivedFlag).length },
      ].filter((x) => x.value > 0),
    },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14 },
    {
      key: 'code',
      header: 'PO',
      render: (row) => (row.href
        ? <Link to={row.href} className="font-semibold text-[#0d5965] underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>{row.code}</Link>
        : row.code),
    },
    { key: 'project', header: 'Project' },
    { key: 'item', header: 'Item' },
    { key: 'ordered', header: 'Ordered', type: 'qty' },
    { key: 'received', header: 'Received', type: 'qty' },
    { key: 'pending', header: 'Pending', type: 'qty' },
    { key: 'amount', header: 'Amount', type: 'money' },
    { key: 'status', header: 'Status' },
    { key: 'bill', header: 'Bill' },
  ];

  const hasFilters = Boolean(from || to || project || status || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : null,
    status === 'received' ? 'Status: Received' : status === 'pending' ? 'Status: Pending' : null,
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ') || 'All purchase orders';

  return (
    <InventoryReportShell
      title="Purchase Order Receive Details"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setStatus(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('POR')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No purchase orders in this period."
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
          <FilterField label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="received">Received</option>
              <option value="pending">Pending</option>
            </select>
          </FilterField>
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="PO, item, supplier…" />
          </FilterField>
        </>
      )}
    />
  );
}
