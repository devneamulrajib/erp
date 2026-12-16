import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Landmark, Scale, Wallet } from 'lucide-react';
import api from '../api/axios';
import AccountsSubNav from '../components/AccountsSubNav';
import PendingChequeTable from '../components/PendingChequeTable';
import {
  DashFrame, DataTable, ErrorState, Kpi, KpiRow, KpiSkeleton, MixPie, MoneyBars, Panel, RangeTabs,
  RefreshButton, TextLink, formatCount, formatTaka, useBoard,
} from '../components/dashboard/ModuleShell';
import { StatusPill } from '../components/workspace/workspaceKit';

export default function AccountsDashboard() {
  const [range, setRange] = useState('monthly');
  const board = useBoard('/dashboard/accounts-board', range);
  const [banks, setBanks] = useState({ accounts: [], total: 0, error: '' });
  const [cheques, setCheques] = useState([]);
  const data = board.data;
  const period = data?.label || 'This month';

  const loadSide = useCallback(() => {
    Promise.all([
      api.get('/dashboard/bank-balances'),
      api.get('/bank-accounts/summary').catch(() => ({ data: {} })),
    ]).then(([list, live]) => {
      const balances = live.data || {};
      const accounts = (Array.isArray(list.data?.accounts) ? list.data.accounts : []).map((a) => ({
        ...a,
        balance: balances[a.id]?.current ?? a.balance,
      }));
      setBanks({
        accounts,
        total: accounts.reduce((t, a) => t + (Number(a.balance) || 0), 0),
        error: '',
      });
    }).catch((e) => setBanks({ accounts: [], total: 0, error: e.response?.data?.message || 'Bank balances could not load.' }));

    api.get('/dashboard/pending-cheques')
      .then((r) => setCheques(Array.isArray(r.data) ? r.data : []))
      .catch(() => setCheques([]));
  }, []);

  useEffect(() => { loadSide(); }, [loadSide]);

  return (
    <DashFrame
      nav={<AccountsSubNav />}
      title="Accounts"
      description={`Receipts, payments and expenses for ${period.toLowerCase()}. Dates follow Asia/Dhaka. Bank balances are live.`}
      actions={(
        <>
          <RangeTabs value={range} onChange={setRange} />
          <Link to="/accounts-module/payment-list/add" className="inline-flex h-10 items-center rounded-full bg-forest px-4 text-sm font-semibold text-white hover:bg-forest-900">
            New payment
          </Link>
          <RefreshButton refreshing={board.refreshing} onClick={() => { board.reload(); loadSide(); }} />
        </>
      )}
    >
      {board.loading && !data ? <KpiSkeleton /> : board.error && !data ? (
        <Panel><ErrorState message={board.error} onRetry={board.reload} /></Panel>
      ) : data && (
        <>
          <KpiRow>
            <Kpi label="Receipts" value={formatTaka(data.receipts)} hint={`${period} · ledger and receipt vouchers`} icon={ArrowDownRight} tone="green" to="/accounts-module/receipt-list" />
            <Kpi label="Payments" value={formatTaka(data.payments)} hint={`${period} · ledger and payment vouchers`} icon={ArrowUpRight} tone="red" to="/accounts-module/payment-list" />
            <Kpi label="Expenses" value={formatTaka(data.expenses)} hint={`${period} · general and office`} icon={Wallet} tone="amber" to="/accounts-module/expense_list" />
            <Kpi label="Net" value={formatTaka(data.net)} hint="Receipts minus expenses" icon={Scale} tone={data.net < 0 ? 'red' : 'green'} to="/accounts-module/reports/income-statement" />
            <Kpi label="Cash and bank" value={formatTaka(banks.total)} hint={`${formatCount(banks.accounts.length)} accounts · live`} icon={Landmark} tone="blue" to="/accounts-module/bank-accounts" />
          </KpiRow>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
            <Panel title="Money in and out" subtitle={data.chartNote} className="xl:col-span-3">
              <MoneyBars
                data={data.cashflow}
                bars={[
                  { key: 'inflow', name: 'Receipts', color: '#0d5965' },
                  { key: 'outflow', name: 'Payments', color: '#f29a0f' },
                ]}
              />
            </Panel>
            <Panel title="Where expenses went" subtitle={period} className="xl:col-span-2">
              <MixPie data={data.expenseMix} />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <Panel title="Bank balances" subtitle="Opening balance plus receipts minus payments" right={<TextLink to="/accounts-module/reports/cash-bank-books">Cash book</TextLink>}>
              {banks.error ? <p className="text-sm text-rose-600">{banks.error}</p> : banks.accounts.length ? (
                <ul className="space-y-2">
                  {banks.accounts.slice(0, 6).map((a) => (
                    <li key={a.id || a._id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-medium text-slate-800">{a.name || a.bank || 'Account'}</span>
                      <span className="shrink-0 tabular-nums font-semibold text-slate-900">{formatTaka(a.balance)}</span>
                    </li>
                  ))}
                  <li className="flex items-center justify-between border-t border-stone-100 pt-2 text-sm font-bold text-slate-900">
                    <span>Total</span>
                    <span className="tabular-nums">{formatTaka(banks.total)}</span>
                  </li>
                </ul>
              ) : <p className="text-sm text-slate-500">No bank accounts yet.</p>}
            </Panel>

            <Panel title="Pending cheques" subtitle="Awaiting clearance" right={<span className="text-xs font-semibold text-slate-400">{formatCount(cheques.length)}</span>}>
              <PendingChequeTable cheques={cheques} onUpdated={loadSide} />
            </Panel>

            <Panel title="Pending vouchers" subtitle={`${formatCount(data.pendingVouchers)} in ${period.toLowerCase()} · ${formatCount(data.journals)} journals`} right={<TextLink to="/accounts-module/approval-center">Approvals</TextLink>} bodyClassName="">
              {data.vouchers?.length ? (
                <DataTable
                  columns={[
                    { key: 'reference', label: 'Voucher', render: (v) => (
                      <span>
                        <span className="block font-semibold text-slate-900">{v.reference || v.type}</span>
                        <span className="block text-xs text-slate-400">{v.date}</span>
                      </span>
                    ) },
                    { key: 'status', label: 'Status', render: () => <StatusPill tone="amber">Pending</StatusPill> },
                    { key: 'amount', label: 'Amount', align: 'right', render: (v) => formatTaka(v.amount) },
                  ]}
                  rows={data.vouchers}
                />
              ) : <p className="px-5 pb-5 text-sm text-slate-500">Nothing is waiting in this period.</p>}
            </Panel>
          </div>
        </>
      )}
    </DashFrame>
  );
}
