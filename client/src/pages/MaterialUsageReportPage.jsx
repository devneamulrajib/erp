import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import InventoryReportShell, { FilterField } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatBdt,
  formatDhaka,
  formatQty,
  listOf,
  num,
  periodLabel,
  relName,
  reportNo,
} from '../components/inventory/inventoryReportExport';
import { employeeLabel } from '../components/inventory/AdjustmentKit';

function usageLines(entries, employees) {
  const rows = [];
  entries.forEach((u) => {
    const items = listOf(u.items || u.MaterialUsageItems);
    const project = relName(u, 'project', 'Project') || 'Unassigned project';
      const staff = employeeLabel(employees, u.employee) || u.employee || '';
    const list = items.length ? items : [{ itemName: '—', unit: '', useQty: 0, rate: 0, amount: num(u.grandTotal) }];
    list.forEach((it, i) => {
      rows.push({
        __id: `${eid(u)}-${i}`,
        date: u.date,
        code: u.code,
        project,
            staff,
        titleOfWork: u.titleOfWork || '',
        item: it.itemName || '—',
        unit: it.unit || '',
        qty: num(it.useQty),
        rate: num(it.rate),
        amount: num(it.amount ?? num(it.rate) * num(it.useQty)),
        projectId: u.projectId ?? u.project?.id ?? u.Project?.id,
          });
    });
  });
  return rows;
}

export default function MaterialUsageReportPage() {
  const [entries, setEntries] = useState([]);
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [project, setProject] = useState('');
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
      const [uRes, pRes, eRes] = await Promise.all([
        api.get('/material-usage', { params }),
        api.get('/projects'),
        api.get('/employee').catch(() => ({ data: [] })),
      ]);
      setEntries(listOf(uRes.data));
      setProjects(listOf(pRes.data));
      setEmployees(listOf(eRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the material usage report.');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const lines = useMemo(() => usageLines(entries, employees), [entries, employees]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((r) => {
      if (!q) return true;
      return [r.code, r.project, r.staff, r.item, r.titleOfWork]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    }).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }, [lines, search]);

  const sections = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const key = r.project || 'No project';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, rows]) => {
        return {
          title: key,
          rows,
          subtotal: {
            qty: rows.reduce((s, r) => s + r.qty, 0),
            amount: rows.reduce((s, r) => s + r.amount, 0),
          },
        };
      });
  }, [filtered]);

  const grandTotal = {
    label: 'Grand Total',
    qty: filtered.reduce((s, r) => s + r.qty, 0),
    amount: filtered.reduce((s, r) => s + r.amount, 0),
  };

  const byProject = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const cur = map.get(r.project) || { name: r.project, amount: 0 };
      cur.amount += r.amount;
      map.set(r.project, cur);
    });
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [filtered]);

  const byItem = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const cur = map.get(r.item) || { name: r.item, value: 0 };
      cur.value += r.qty;
      map.set(r.item, cur);
    });
    return [...map.values()].sort((a, b) => b.value - a.value).slice(0, 6);
  }, [filtered]);

  const entryCount = new Set(filtered.map((r) => r.code)).size;
  const summary = [
    { label: 'Usage entries', value: String(entryCount) },
    { label: 'Line items', value: String(filtered.length) },
    { label: 'Quantity used', value: formatQty(grandTotal.qty) },
    { label: 'Value used', value: formatBdt(grandTotal.amount) },
  ];

  const charts = [
    { title: 'Usage by project', money: true, items: byProject.map((p) => ({ name: p.name, value: p.amount })) },
    { title: 'Most used items', money: false, items: byItem },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14 },
    { key: 'code', header: 'Voucher', xlsxWidth: 16 },
    { key: 'item', header: 'Item', xlsxWidth: 24 },
    { key: 'unit', header: 'Unit', xlsxWidth: 8 },
    { key: 'qty', header: 'Qty', type: 'qty' },
    { key: 'rate', header: 'Rate', type: 'money' },
    { key: 'amount', header: 'Amount', type: 'money' },
    { key: 'staff', header: 'Issued by', xlsxWidth: 18 },
  ];

  const hasFilters = Boolean(from || to || project || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : null,
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ') || 'All projects';

  return (
    <InventoryReportShell
      title="Material Usage Report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('MU')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No material usage has been recorded in this period. When materials are issued to a project, each line will appear here by project, item and date."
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
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Item, project, voucher…" />
          </FilterField>
        </>
      )}
    />
  );
}
