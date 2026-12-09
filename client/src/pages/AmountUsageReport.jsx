import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { getAmountUsageReport } from '../api/reports';
import InventoryReportShell, { FilterField, PROJECT_REPORT_TABS } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatBdt,
  formatDhaka,
  listOf,
  num,
  periodLabel,
  reportNo,
} from '../components/inventory/inventoryReportExport';

export default function AmountUsageReport() {
  const [data, setData] = useState({ lines: [], byCategory: [], total: 0 });
  const [projects, setProjects] = useState([]);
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
      const [report, pRes] = await Promise.all([
        getAmountUsageReport(params),
        api.get('/projects'),
      ]);
      const payload = report && !Array.isArray(report)
        ? report
        : { lines: listOf(report), byCategory: [], total: 0 };
      setData({
        lines: listOf(payload.lines),
        byCategory: listOf(payload.byCategory),
        total: num(payload.total),
      });
      setProjects(listOf(pRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the amount usage report.');
      setData({ lines: [], byCategory: [], total: 0 });
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.lines || []).filter((r) => {
      if (!q) return true;
      return [r.description, r.ref, r.project, r.source, r.categoryLabel, r.details]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [data.lines, search]);

  const sections = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => {
      const key = r.categoryLabel || r.category || 'Other';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ ...r, __id: r.id, qty: r.quantity });
    });
    return [...map.entries()].map(([title, rows]) => ({
      title,
      rows,
      subtotal: {
        qty: rows.reduce((s, r) => s + num(r.qty), 0),
        amount: rows.reduce((s, r) => s + num(r.amount), 0),
      },
    }));
  }, [filtered]);

  const grandTotal = {
    label: 'Grand Total',
    qty: filtered.reduce((s, r) => s + num(r.quantity), 0),
    amount: filtered.reduce((s, r) => s + num(r.amount), 0),
  };

  const summary = [
    { label: 'Line items', value: String(filtered.length) },
    { label: 'Categories', value: String(sections.length) },
    { label: 'Projects', value: String(new Set(filtered.map((r) => r.project).filter(Boolean)).size) },
    { label: 'Amount used', value: formatBdt(grandTotal.amount) },
  ];

  const charts = [
    {
      title: 'Usage by category',
      money: true,
      items: sections.map((s) => ({ name: s.title, value: s.subtotal.amount })),
    },
    {
      title: 'Usage by project',
      money: true,
      items: (() => {
        const map = new Map();
        filtered.forEach((r) => {
          const k = r.project || 'Unassigned';
          map.set(k, (map.get(k) || 0) + num(r.amount));
        });
        return [...map.entries()].map(([name, value]) => ({ name, value }));
      })(),
    },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14 },
    { key: 'project', header: 'Project', xlsxWidth: 18 },
    { key: 'ref', header: 'Ref.', xlsxWidth: 16 },
    { key: 'description', header: 'Description', xlsxWidth: 28 },
    { key: 'source', header: 'Source', xlsxWidth: 18 },
    { key: 'qty', header: 'Qty', type: 'qty' },
    { key: 'amount', header: 'Amount', type: 'money' },
  ];

  const hasFilters = Boolean(from || to || project || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : 'All projects',
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <InventoryReportShell
      title="Amount Usage Report"
      description="Where the project's money went. Lines are grouped so the largest spends are easy to see, and each line names the record it came from."
      tabs={PROJECT_REPORT_TABS}
      moduleLabel="Project report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('AU')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No project spending in this period."
      filters={(
        <>
          <FilterField label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></FilterField>
          <FilterField label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></FilterField>
          <FilterField label="Project">
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}{p.category ? ` · ${p.category === 'Land' ? 'Land' : 'Building'}` : ''}</option>)}
            </select>
          </FilterField>
          <FilterField label="Search">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Description, ref…" />
          </FilterField>
        </>
      )}
    />
  );
}
