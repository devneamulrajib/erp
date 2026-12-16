import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FolderKanban, Scale, TrendingUp, Wallet } from 'lucide-react';
import ProjectSubNav from '../components/ProjectSubNav';
import {
  CountBars, DashFrame, DataTable, ErrorState, Kpi, KpiRow, KpiSkeleton, MixPie, MoneyBars, Panel,
  RangeTabs, RefreshButton, TextLink, formatCount, formatTaka, useBoard,
} from '../components/dashboard/ModuleShell';
import { StatusPill } from '../components/workspace/workspaceKit';

const HEALTH = {
  onTrack: ['green', 'On track'],
  atRisk: ['amber', 'At risk'],
  inTrouble: ['red', 'Needs attention'],
  closed: ['slate', 'Closed'],
};

export default function ProjectDashboard() {
  const [range, setRange] = useState('all');
  const { data, error, loading, refreshing, reload } = useBoard('/dashboard/project-board', range);
  const period = data?.label || 'All time';

  return (
    <DashFrame
      nav={<ProjectSubNav />}
      title="Project"
      description={`Revenue and cost for ${period.toLowerCase()}. Profit counts only what is already sold.`}
      actions={(
        <>
          <RangeTabs value={range} onChange={setRange} />
          <Link to="/project-module/project-financials" className="inline-flex h-10 items-center rounded-full border border-stone-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-stone-50">
            Project P&L
          </Link>
          <RefreshButton refreshing={refreshing} onClick={reload} />
        </>
      )}
    >
      {loading && !data ? <KpiSkeleton /> : error && !data ? (
        <Panel><ErrorState message={error} onRetry={reload} /></Panel>
      ) : data && (
        <>
          <KpiRow>
            <Kpi label="Running" value={formatCount(data.running)} hint={`${formatCount(data.total)} projects`} icon={FolderKanban} tone="blue" to="/project-module/projects" />
            <Kpi label="Revenue" value={formatTaka(data.revenue)} hint={period} icon={TrendingUp} tone="green" to="/project-module/project-financials" />
            <Kpi label="Total invested" value={formatTaka(data.cost)} hint={period} icon={Wallet} tone="amber" to="/project-module/project-financials" />
            <Kpi label="Profit / loss" value={formatTaka(data.profit)} hint="Only on deals already sold" icon={Scale} tone={data.profit < 0 ? 'red' : 'green'} to="/project-module/projects?result=profit" />
            <Kpi label="Needs attention" value={formatCount(data.attention)} hint="Over budget, on hold, or past the end date" icon={AlertTriangle} tone="red" />
          </KpiRow>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Panel title="Revenue and cost" subtitle={period} className="xl:col-span-2">
              <MoneyBars
                data={data.bars}
                bars={[
                  { key: 'revenue', name: 'Revenue', color: '#0d5965' },
                  { key: 'cost', name: 'Total invested', color: '#f29a0f' },
                ]}
              />
            </Panel>
            <Panel title="Project health" subtitle="All projects in this list">
              <MixPie
                format={formatCount}
                data={[
                  { name: 'On track', value: data.status?.onTrack || 0 },
                  { name: 'At risk', value: data.status?.atRisk || 0 },
                  { name: 'Needs attention', value: data.status?.inTrouble || 0 },
                  { name: 'Closed', value: data.status?.closed || 0 },
                ].filter((d) => d.value > 0)}
              />
            </Panel>
          </div>

          <Panel
            title="Projects"
            subtitle="Open a row for its P&L"
            right={<TextLink to="/project-module/projects">All projects</TextLink>}
            bodyClassName=""
          >
            {data.projects?.length ? (
              <DataTable
                columns={[
                  {
                    key: 'name',
                    label: 'Project',
                    render: (p) => (
                      <Link to={`/project-module/project-financials?project=${p.id}`} className="font-semibold text-slate-900 hover:text-forest">
                        <span className="block">{p.name}</span>
                        <span className="block text-xs font-normal text-slate-400">{[p.code, p.location].filter(Boolean).join(' · ') || '—'}</span>
                      </Link>
                    ),
                  },
                  {
                    key: 'health',
                    label: 'Health',
                    render: (p) => {
                      const [tone, label] = HEALTH[p.health] || HEALTH.onTrack;
                      return <StatusPill tone={tone}>{label}</StatusPill>;
                    },
                  },
                  { key: 'revenue', label: 'Revenue', align: 'right', render: (p) => formatTaka(p.revenue) },
                  { key: 'cost', label: 'Cost', align: 'right', render: (p) => formatTaka(p.cost) },
                  { key: 'profit', label: 'Profit / loss', align: 'right', render: (p) => (p.profit == null ? 'Not sold' : formatTaka(p.profit)) },
                  {
                    key: 'tasks',
                    label: 'Tasks',
                    align: 'right',
                    render: (p) => (p.taskPercent == null ? '—' : `${p.taskPercent}%`),
                  },
                ]}
                rows={data.projects}
              />
            ) : (
              <EmptyBlock />
            )}
          </Panel>
          {data.projects?.some((p) => p.taskPercent != null) && (
            <Panel title="Task progress" subtitle="Average task progress, where tasks exist">
              <CountBars
                data={data.projects.filter((p) => p.taskPercent != null).slice(0, 8).map((p) => ({ label: p.name, progress: p.taskPercent }))}
                dataKey="progress"
                name="Progress %"
              />
            </Panel>
          )}
        </>
      )}
    </DashFrame>
  );
}

function EmptyBlock() {
  return (
    <div className="px-5 pb-5">
      <p className="text-sm text-slate-500">No projects yet.</p>
    </div>
  );
}
