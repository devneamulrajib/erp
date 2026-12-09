import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { getProjectProgressReport } from '../api/reports';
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

export default function ProjectProgressReport() {
  const [rows, setRows] = useState([]);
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
        getProjectProgressReport(params),
        api.get('/projects'),
      ]);
      setRows(listOf(report));
      setProjects(listOf(pRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the project progress report.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (!q) return true;
      return [r.project, r.code, r.location, r.status].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search]);

  const ledger = filtered.map((r) => ({
    ...r,
    __id: r.id,
    name: r.project,
    workPct: num(r.workingProgress),
    finPct: num(r.financialProgress),
  }));

  const sections = [{
    title: ledger.length ? 'Project progress' : '',
    rows: ledger,
    subtotal: null,
  }];

  const grandTotal = {
    label: 'Total',
    budget: ledger.reduce((s, r) => s + num(r.budget), 0),
    cost: ledger.reduce((s, r) => s + num(r.cost), 0),
    variance: ledger.reduce((s, r) => s + num(r.variance), 0),
    revenue: ledger.reduce((s, r) => s + num(r.revenue), 0),
    profit: ledger.reduce((s, r) => s + num(r.profit), 0),
  };

  const summary = [
    { label: 'Projects', value: String(ledger.length) },
    { label: 'Budget', value: formatBdt(grandTotal.budget) },
    { label: 'Actual cost', value: formatBdt(grandTotal.cost) },
    { label: 'Variance', value: formatBdt(grandTotal.variance) },
  ];

  const charts = [
    {
      title: 'Budget vs actual cost',
      money: true,
      items: ledger.flatMap((r) => [
        { name: `${r.name} budget`, value: num(r.budget) },
        { name: `${r.name} cost`, value: num(r.cost) },
      ]),
    },
    {
      title: 'Financial progress %',
      money: false,
      items: ledger.map((r) => ({ name: r.name, value: num(r.finPct) })),
    },
  ];

  const columns = [
    { key: 'name', header: 'Project', xlsxWidth: 22 },
    { key: 'totalTask', header: 'Tasks', type: 'qty' },
    { key: 'completeTask', header: 'Done', type: 'qty' },
    { key: 'workPct', header: 'Work %', type: 'qty' },
    { key: 'budget', header: 'Budget', type: 'money' },
    { key: 'cost', header: 'Actual cost', type: 'money' },
    { key: 'variance', header: 'Variance', type: 'money' },
    { key: 'finPct', header: 'Cost / budget %', type: 'qty' },
    { key: 'profit', header: 'Net profit / (loss)', type: 'money' },
  ];

  const hasFilters = Boolean(from || to || project || search.trim());
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = [
    projectName ? `Project: ${projectName}` : 'All projects',
    search.trim() ? `Search: ${search.trim()}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <InventoryReportShell
      title="Project Progress Report"
      description="How far each project has moved, next to its budget and what has actually been spent."
      tabs={PROJECT_REPORT_TABS}
      moduleLabel="Project report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); setSearch(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('PP')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No projects to report in this period."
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
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Project name…" />
          </FilterField>
        </>
      )}
    />
  );
}
