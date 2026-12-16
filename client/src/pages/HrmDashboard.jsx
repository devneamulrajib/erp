import { Link } from 'react-router-dom';
import { CalendarX, UserCheck, Users, Wallet } from 'lucide-react';
import {
  CountBars, DashFrame, DataTable, ErrorState, Kpi, KpiRow, KpiSkeleton, MixPie, Panel,
  RefreshButton, TextLink, formatCount, formatTaka, useBoard,
} from '../components/dashboard/ModuleShell';
import { StatusPill, primaryButton } from '../components/workspace/workspaceKit';

const LEAVE_TONE = { Pending: 'amber', Approved: 'green', Rejected: 'red' };

export default function HrmDashboard() {
  const { data, error, loading, refreshing, reload } = useBoard('/employee/board');

  return (
    <DashFrame
      title="HRM"
      description={data ? `Attendance for ${data.label}. Payroll is ${data.month}.` : 'Headcount, attendance, leave and payroll.'}
      actions={(
        <>
          <Link to="/hrm-module/employee?tab=attendance" className="inline-flex h-10 items-center rounded-full border border-stone-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-stone-50">
            Mark attendance
          </Link>
          <Link to="/hrm-module/pay-slip-process" className={primaryButton}>Process payroll</Link>
          <RefreshButton refreshing={refreshing} onClick={reload} />
        </>
      )}
    >
      {loading && !data ? <KpiSkeleton count={4} /> : error && !data ? (
        <Panel><ErrorState message={error} onRetry={reload} /></Panel>
      ) : data && (
        <>
          <KpiRow cols={4}>
            <Kpi label="Active employees" value={formatCount(data.active)} hint={`${formatCount(data.departments?.length)} departments shown`} icon={Users} tone="blue" to="/hrm-module/employee" />
            <Kpi label="Present today" value={formatCount(data.present)} hint={`${formatCount(data.unmarked)} not marked · ${formatCount(data.absent)} absent`} icon={UserCheck} tone="green" to="/hrm-module/employee?tab=attendance" />
            <Kpi label="Leave requests" value={formatCount(data.pendingLeave)} hint={`${formatCount(data.onLeave)} marked on leave today`} icon={CalendarX} tone="amber" to="/hrm-module/employee?tab=leave" />
            <Kpi label={`Payroll · ${data.month}`} value={formatTaka(data.payrollCount ? data.payrollNet : data.gross)} hint={data.payrollCount ? `${data.payrollPaid}/${data.payrollCount} slips paid` : 'Gross salary · slips not generated'} icon={Wallet} tone="purple" to="/hrm-module/pay-slip" />
          </KpiRow>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
            <Panel title="Present this week" subtitle="Asia/Dhaka, one mark per person" className="xl:col-span-3">
              <CountBars data={data.week} dataKey="present" name="Present" />
            </Panel>
            <Panel title="Departments" subtitle="Active employees" className="xl:col-span-2">
              <MixPie data={data.departments} format={formatCount} />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel title="Today" subtitle={data.label} right={<TextLink to="/hrm-module/attendance-log">Attendance log</TextLink>}>
              <ul className="space-y-3">
                {[
                  ['Present', data.present],
                  ['Absent', data.absent],
                  ['On leave', data.onLeave],
                  ['Holiday', data.holiday],
                  ['Not marked', data.unmarked],
                ].map(([label, value]) => (
                  <li key={label}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-slate-600">{label}</span>
                      <span className="font-semibold tabular-nums text-slate-900">{formatCount(value)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-stone-100">
                      <div className="h-full rounded-full bg-forest" style={{ width: `${data.active ? Math.min(100, (value / data.active) * 100) : 0}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              {data.corrections > 0 && (
                <Link to="/hrm-module/attendance-log" className="mt-4 flex rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  {data.corrections} attendance correction{data.corrections === 1 ? '' : 's'} waiting
                </Link>
              )}
            </Panel>

            <Panel title="Leave requests" subtitle={`${formatCount(data.pendingLeave)} pending`} right={<TextLink to="/hrm-module/employee?tab=leave">All leave</TextLink>} bodyClassName="">
              {data.leave?.length ? (
                <DataTable
                  columns={[
                    { key: 'name', label: 'Employee', render: (r) => (
                      <span>
                        <span className="block font-semibold text-slate-900">{r.name}</span>
                        <span className="block text-xs text-slate-400">{r.department || '—'}</span>
                      </span>
                    ) },
                    { key: 'days', label: 'Days', align: 'right', render: (r) => formatCount(r.days) },
                    { key: 'status', label: 'Status', render: (r) => <StatusPill tone={LEAVE_TONE[r.status] || 'slate'}>{r.status}</StatusPill> },
                  ]}
                  rows={data.leave}
                />
              ) : <p className="px-5 pb-5 text-sm text-slate-500">No leave requests.</p>}
            </Panel>
          </div>
        </>
      )}
    </DashFrame>
  );
}
