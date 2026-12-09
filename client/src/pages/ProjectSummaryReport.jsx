import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { getProjectSummaryReport } from '../api/reports';
import InventoryReportShell, { FilterField, PROJECT_REPORT_TABS } from '../components/inventory/InventoryReportShell';
import {
  eid,
  formatBdt,
  formatDhaka,
  listOf,
  periodLabel,
  reportNo,
} from '../components/inventory/inventoryReportExport';
import { PROJECT_GROUP } from '../components/inventory/projectReportModel';

export default function ProjectSummaryReport() {
  const [data, setData] = useState({ materials: [], services: [], expenses: [], totals: {} });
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
        getProjectSummaryReport(params),
        api.get('/projects'),
      ]);
      setData(report || { materials: [], services: [], expenses: [], totals: {} });
      setProjects(listOf(pRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the project summary report.');
      setData({ materials: [], services: [], expenses: [], totals: {} });
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const q = search.trim().toLowerCase();
  const filterRows = (rows) => (!q ? rows : rows.filter((r) => [r.description, r.ref, r.project, r.source, r.details].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))));

  const groups = useMemo(() => ({
    materials: filterRows(listOf(data.materials)),
    services: filterRows(listOf(data.services)),
    expenses: filterRows(listOf(data.expenses)),
  }), [data, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = ['materials', 'services', 'expenses'].map((key) => {
    const rows = (groups[key] || []).map((r) => ({
      ...r,
      __id: r.id,
      qty: r.quantity,
    }));
    return {
      title: PROJECT_GROUP[key],
      rows,
      subtotal: {
        qty: rows.reduce((s, r) => s + Number(r.qty || 0), 0),
        amount: rows.reduce((s, r) => s + Number(r.amount || 0), 0),
      },
    };
  });

  const allRows = sections.flatMap((s) => s.rows);
  const grandTotal = {
    label: 'Grand Total',
    qty: allRows.reduce((s, r) => s + Number(r.qty || 0), 0),
    amount: allRows.reduce((s, r) => s + Number(r.amount || 0), 0),
  };

  const summary = [
    { label: 'Materials', value: formatBdt(sections[0].subtotal.amount), hint: `${sections[0].rows.length} line${sections[0].rows.length === 1 ? '' : 's'}` },
    { label: 'Services', value: formatBdt(sections[1].subtotal.amount), hint: `${sections[1].rows.length} line${sections[1].rows.length === 1 ? '' : 's'}` },
    { label: 'Expenses', value: formatBdt(sections[2].subtotal.amount), hint: `${sections[2].rows.length} line${sections[2].rows.length === 1 ? '' : 's'}` },
    { label: 'Grand total', value: formatBdt(grandTotal.amount) },
  ];

  const charts = [
    {
      title: 'Spend by group',
      money: true,
      items: sections.map((s) => ({ name: s.title, value: s.subtotal.amount })).filter((x) => x.value),
    },
    {
      title: 'Largest lines',
      money: true,
      items: [...allRows].sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 6)
        .map((r) => ({ name: r.description, value: r.amount })),
    },
  ];

  const columns = [
    { key: 'date', header: 'Date', type: 'date', xlsxWidth: 14 },
    { key: 'ref', header: 'Ref.', xlsxWidth: 16 },
    { key: 'project', header: 'Project', xlsxWidth: 18 },
    { key: 'description', header: 'Description', xlsxWidth: 28 },
    { key: 'qty', header: 'Qty', type: 'qty' },
    { key: 'rate', header: 'Rate', type: 'money' },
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
      title="Project Summary Report"
      description="Everything spent on the project: materials, contractor and labour work, and other expenses. Each line is one saved record."
      tabs={PROJECT_REPORT_TABS}
      moduleLabel="Project report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('PS')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No materials, services or project expenses in this period."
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
