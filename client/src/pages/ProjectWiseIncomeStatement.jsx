import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { getProjectWiseIncomeStatement } from '../api/reports';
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
import { pnlSection } from '../components/inventory/projectReportModel';

export default function ProjectWiseIncomeStatement() {
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [project, setProject] = useState('');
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
        getProjectWiseIncomeStatement(params),
        api.get('/projects'),
      ]);
      setRows(listOf(report));
      setProjects(listOf(pRes.data));
      setGeneratedAt(formatDhaka());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the project income statement.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [from, to, project]);

  useEffect(() => { load(); }, [load]);

  const sections = useMemo(
    () => rows.map((r) => pnlSection(r, [r.project, r.code].filter(Boolean).join('  ·  '))),
    [rows],
  );

  const grandTotal = {
    label: 'All projects — net profit / (loss)',
    amount: rows.reduce((s, r) => s + num(r.netProfit ?? r.profit), 0),
  };

  const totRev = rows.reduce((s, r) => s + num(r.totalIncome ?? r.revenue?.total), 0);
  const totCost = rows.reduce((s, r) => s + num(r.totalExpense ?? r.cost?.total), 0);
  const totNet = grandTotal.amount;
  const summary = [
    { label: 'Revenue', value: formatBdt(totRev) },
    { label: 'Total invested', value: formatBdt(totCost) },
    { label: 'Gross profit / (loss)', value: formatBdt(rows.reduce((s, r) => s + num(r.grossProfit), 0)) },
    { label: 'Net profit / (loss)', value: formatBdt(totNet) },
  ];

  const charts = [
    {
      title: 'Revenue vs cost',
      money: true,
      items: [
        { name: 'Revenue', value: totRev },
        { name: 'Total invested', value: totCost },
      ],
    },
    {
      title: 'Net profit / (loss) by project',
      money: true,
      items: rows.map((r) => ({ name: r.project, value: num(r.netProfit ?? r.profit) })),
    },
  ];

  const columns = [
    { key: 'label', header: 'Particulars', xlsxWidth: 42 },
    { key: 'amount', header: 'Amount', type: 'money', xlsxWidth: 18 },
  ];

  const hasFilters = Boolean(from || to || project);
  const projectName = projects.find((p) => String(eid(p)) === String(project))?.name;
  const filterSummary = projectName ? `Project: ${projectName}` : 'All projects';

  return (
    <InventoryReportShell
      title="Project Wise Income Statement"
      description="Money earned and money spent for each project, and what is left as profit or loss. This is the same record as Project P&L, written as a statement."
      tabs={PROJECT_REPORT_TABS}
      moduleLabel="Project report"
      loading={loading}
      error={error}
      onRetry={load}
      hasFilters={hasFilters}
      onReset={() => { setFrom(''); setTo(''); setProject(''); }}
      period={periodLabel(from, to)}
      generatedAt={generatedAt}
      reportNo={reportNo('PI')}
      filterSummary={filterSummary}
      summary={summary}
      charts={charts}
      columns={columns}
      sections={sections}
      grandTotal={grandTotal}
      emptyText="No project income or cost in this period."
      notes={(
        <div>
          <p className="font-medium text-[#0d5965]">How to read this</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Revenue is money earned from flat and land sales, item sales, and client bills.</li>
            <li>Cost of construction is materials, contractor and labour bills, and cash sent to the site.</li>
            <li>Other expenses are payments recorded on the project that are not in those groups.</li>
            <li>Net profit is revenue minus every cost. A loss is shown in red.</li>
          </ul>
        </div>
      )}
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
        </>
      )}
    />
  );
}
