import { Link } from 'react-router-dom';
import { Phone, Trophy, UserPlus, Users } from 'lucide-react';
import {
  CountBars, DashFrame, DataTable, ErrorState, Kpi, KpiRow, KpiSkeleton, MixPie, Panel,
  RefreshButton, TextLink, formatCount, useBoard,
} from '../components/dashboard/ModuleShell';
import { StatusPill, primaryButton } from '../components/workspace/workspaceKit';

export default function CrmDashboard() {
  const { data, error, loading, refreshing, reload } = useBoard('/leads/board');

  return (
    <DashFrame
      title="CRM"
      description="Open leads, follow-ups that are due, and how many new leads arrived each month."
      actions={(
        <>
          <Link to="/crm" className={primaryButton}>
            <UserPlus className="size-4" /> Clients
          </Link>
          <Link to="/crm-module/lead" className={primaryButton}>
            <UserPlus className="size-4" /> Leads
          </Link>
          <RefreshButton refreshing={refreshing} onClick={reload} />
        </>
      )}
    >
      {loading && !data ? <KpiSkeleton count={4} /> : error && !data ? (
        <Panel><ErrorState message={error} onRetry={reload} /></Panel>
      ) : data && (
        <>
          <KpiRow cols={4}>
            <Kpi label="Open leads" value={formatCount(data.open)} hint={`${formatCount(data.total)} in total`} icon={Users} tone="blue" to="/crm-module/lead" />
            <Kpi label="New this month" value={formatCount(data.newThisMonth)} hint="Asia/Dhaka" icon={UserPlus} tone="green" to="/crm-module/lead" />
            <Kpi label="Won" value={formatCount(data.won)} hint={`${formatCount(data.junk)} marked junk`} icon={Trophy} tone="amber" to="/crm-module/lead" />
            <Kpi label="Follow-ups due" value={formatCount(data.followUpsDue)} hint="Due today or earlier" icon={Phone} tone="red" to="/crm-module/call-center/follow-up" />
          </KpiRow>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
            <Panel title="New leads" subtitle={data.trendNote} className="xl:col-span-3">
              <CountBars data={data.trend} dataKey="leads" name="Leads" />
            </Panel>
            <Panel title="By stage" className="xl:col-span-2">
              <MixPie data={data.stages} format={formatCount} />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel title="Follow-ups due" subtitle="Oldest first" right={<TextLink to="/crm-module/call-center/follow-up">Follow-up list</TextLink>} bodyClassName="">
              {data.followUps?.length ? (
                <DataTable
                  columns={[
                    { key: 'name', label: 'Lead', render: (r) => (
                      <span>
                        <span className="block font-semibold text-slate-900">{r.name}</span>
                        <span className="block text-xs text-slate-400">{[r.code, r.mobile].filter(Boolean).join(' · ')}</span>
                      </span>
                    ) },
                    { key: 'date', label: 'Due', render: (r) => r.date || '—' },
                    { key: 'status', label: 'Status', render: (r) => <StatusPill tone="amber">{r.status}</StatusPill> },
                  ]}
                  rows={data.followUps}
                />
              ) : <p className="px-5 pb-5 text-sm text-slate-500">No follow-ups are due.</p>}
            </Panel>

            <Panel title="Recent leads" right={<TextLink to="/crm-module/lead">All leads</TextLink>} bodyClassName="">
              {data.recent?.length ? (
                <DataTable
                  columns={[
                    { key: 'name', label: 'Lead', render: (r) => (
                      <Link to="/crm-module/lead" className="font-semibold text-slate-900 hover:text-forest">{r.name}</Link>
                    ) },
                    { key: 'stage', label: 'Stage', render: (r) => <StatusPill tone={r.junk ? 'slate' : r.won ? 'green' : 'blue'}>{r.junk ? 'Junk' : r.stage}</StatusPill> },
                    { key: 'owner', label: 'Owner', render: (r) => r.owner || '—' },
                  ]}
                  rows={data.recent}
                />
              ) : <p className="px-5 pb-5 text-sm text-slate-500">No leads yet.</p>}
            </Panel>
          </div>
        </>
      )}
    </DashFrame>
  );
}
