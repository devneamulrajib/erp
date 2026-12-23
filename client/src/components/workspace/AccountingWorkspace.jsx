// client/src/components/workspace/AccountingWorkspace.jsx
// Accounting workspace, laid out like the Trikon "Deposit & Withdrawal" demo.
// All numbers are live: cash/bank book (period deposits, withdrawals and
// closing balances) and the latest receipt/payment vouchers.
// The "New Deposit / Withdrawal" card is the shared DepositWithdrawalForm: it
// posts a Receipt / Payment voucher straight to the ledger, with the Office
// Budget categories (and "Receive Cash") as transaction types. Other voucher
// types are still one click away under "New Transaction".
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Banknote,
  CalendarDays,
  FileBarChart2,
  Landmark,
  Lightbulb,
  Plus,
  Receipt,
  Scale,
  Wallet,
} from 'lucide-react';
import api from '../../api/axios';
import DepositWithdrawalForm from '../DepositWithdrawalForm';
import { formatTaka } from '../dashboard/dashboardUtils';
import { EmptyState, ErrorState } from '../dashboard/DashboardKit';
import {
  card,
  eyebrowClass,
  SummaryCard,
  WCard,
  StatusPill,
  ViewAll,
  TableSkeleton,
  primaryButton,
  selectClass,
  listOf,
  shortDate,
  pctChange,
  rangeFor,
  RANGE_OPTIONS,
} from './workspaceKit';

const isCashAccount = (book) => {
  if (book && typeof book === 'object') {
    if (String(book.accountType || '').toLowerCase() === 'cash') return true;
    if (String(book.accountType || '').toLowerCase() === 'bank' || String(book.accountType || '').toLowerCase() === 'mfs') return false;
    return /cash/i.test(String(book.bankName || book.name || ''));
  }
  return /cash/i.test(String(book || ''));
};

const STATUS_TONE = { approved: ['green', 'Posted'], pending: ['amber', 'Pending'], rejected: ['red', 'Rejected'] };

// actionsEl: header slot from WorkspaceDashboard; the filters and "New
// transaction" render there (portal), or above the cards when it is absent.
export default function AccountingWorkspace({ actionsEl = null }) {
  const navigate = useNavigate();
  const [rangeKey, setRangeKey] = useState('month');
  const [accountType, setAccountType] = useState('all');
  const [newOpen, setNewOpen] = useState(false);
  // Bumped by "New Transaction" -> clears the entry form and scrolls to it.
  const [newSignal, setNewSignal] = useState(0);

  const [books, setBooks] = useState({ loading: true, error: null, now: [], prev: [] });
  const [recent, setRecent] = useState({ loading: true, error: null, rows: [] });

  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);

  const loadBooks = useCallback(() => {
    setBooks((b) => ({ ...b, loading: true, error: null }));
    Promise.all([
      api.get('/accounting-reports/cash-bank-books', { params: { from: range.from, to: range.to } }),
      api.get('/accounting-reports/cash-bank-books', { params: { from: range.prevFrom, to: range.prevTo } }),
    ])
      .then(([a, b]) => setBooks({ loading: false, error: null, now: a.data?.books || [], prev: b.data?.books || [] }))
      .catch((e) => setBooks({ loading: false, error: e.response?.data?.message || e.message, now: [], prev: [] }));
  }, [range]);

  const loadRecent = useCallback(() => {
    setRecent((r) => ({ ...r, loading: true, error: null }));
    Promise.all([
      api.get('/vouchers', { params: { type: 'Receipt', page: 1, limit: 6, from: range.from, to: range.to } }),
      api.get('/vouchers', { params: { type: 'Payment', page: 1, limit: 6, from: range.from, to: range.to } }),
    ])
      .then(([r, p]) => {
        const rows = [...listOf(r.data), ...listOf(p.data)]
          .sort((x, y) => new Date(y.date || y.createdAt) - new Date(x.date || x.createdAt))
          .slice(0, 7);
        setRecent({ loading: false, error: null, rows });
      })
      .catch((e) => setRecent({ loading: false, error: e.response?.data?.message || e.message, rows: [] }));
  }, [range.from, range.to]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);
  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  const keep = useCallback(
    (b) => accountType === 'all' || (accountType === 'cash' ? isCashAccount(b) : !isCashAccount(b)),
    [accountType],
  );

  const totals = useMemo(() => {
    const sum = (list, f) => list.filter(keep).reduce((s, b) => s + (Number(b[f]) || 0), 0);
    const cash = books.now.filter((b) => isCashAccount(b)).reduce((s, b) => s + (Number(b.closing) || 0), 0);
    const bank = books.now.filter((b) => !isCashAccount(b)).reduce((s, b) => s + (Number(b.closing) || 0), 0);
    const cashPrev = books.prev.filter((b) => isCashAccount(b)).reduce((s, b) => s + (Number(b.closing) || 0), 0);
    const bankPrev = books.prev.filter((b) => !isCashAccount(b)).reduce((s, b) => s + (Number(b.closing) || 0), 0);
    return {
      deposit: sum(books.now, 'periodDebit'),
      depositPrev: sum(books.prev, 'periodDebit'),
      withdrawal: sum(books.now, 'periodCredit'),
      withdrawalPrev: sum(books.prev, 'periodCredit'),
      cash,
      bank,
      cashPrev,
      bankPrev,
    };
  }, [books, keep]);

  const bankNames = useMemo(() => {
    const m = {};
    books.now.forEach((b) => {
      m[String(b.bankId)] = b.bankName;
    });
    return m;
  }, [books.now]);

  const balances = useMemo(
    () =>
      books.now.filter(keep).map((b) => ({
        id: b.bankId,
        name: b.bankName,
        type: isCashAccount(b) ? 'Cash' : 'Bank',
        balance: Number(b.closing) || 0,
        last: b.rows?.length ? b.rows[b.rows.length - 1].date : null,
      })),
    [books.now, keep],
  );
  const balanceTotal = balances.reduce((s, b) => s + b.balance, 0);

  const toolbar = (
    <>
      <label className="relative w-full sm:w-auto">
        <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <select value={rangeKey} onChange={(e) => setRangeKey(e.target.value)} className={`${selectClass} w-full pl-9 sm:w-auto`} aria-label="Date range">
          {RANGE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className={`${selectClass} w-full sm:w-auto`} aria-label="Account type">
        <option value="all">All accounts</option>
        <option value="cash">Cash accounts</option>
        <option value="bank">Bank accounts</option>
      </select>
      <div className="relative w-full sm:w-auto">
        <button type="button" className={`${primaryButton} w-full sm:w-auto`} onClick={() => setNewOpen((v) => !v)} aria-expanded={newOpen}>
          <Plus className="size-4" /> New transaction
        </button>
        {newOpen && (
          <button type="button" aria-label="Close" tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setNewOpen(false)} />
        )}
        {newOpen && (
          <div className="absolute right-0 z-30 mt-2 w-full rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg sm:w-64">
            <button
              type="button"
              onClick={() => {
                setNewOpen(false);
                setNewSignal((n) => n + 1);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-900 hover:bg-stone-50"
            >
              <span className="flex size-7 items-center justify-center rounded-md bg-lime-200 text-forest">
                <Wallet className="size-3.5" />
              </span>
              Deposit / Withdrawal
            </button>
            <div className="my-1 h-px bg-stone-100" />
            {[
              { label: 'Receipt Voucher (deposit)', to: '/accounts-module/receipt-list/add', icon: ArrowDownLeft },
              { label: 'Payment Voucher (withdrawal)', to: '/accounts-module/payment-list/add', icon: ArrowUpRight },
              { label: 'Contra Voucher', to: '/accounts-module/contra_list_add', icon: ArrowLeftRight },
              { label: 'Office Expense', to: '/accounts-module/office-expense', icon: Receipt },
            ].map((o) => (
              <button
                key={o.to}
                type="button"
                onClick={() => navigate(o.to)}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-stone-50"
              >
                <o.icon className="size-4 text-slate-400" /> {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );

  const thRow = 'border-y border-stone-100 bg-stone-50/70 text-left text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400';

  return (
    <div className="space-y-5">
      {/* Filters + New transaction: in the page header when it gives us a slot */}
      {actionsEl ? (
        createPortal(toolbar, actionsEl)
      ) : (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">{toolbar}</div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Total Deposit"
          value={formatTaka(totals.deposit)}
          icon={ArrowDownLeft}
          tone="green"
          change={books.loading ? undefined : pctChange(totals.deposit, totals.depositPrev)}
          hint="vs previous period"
          loading={books.loading}
          to="/accounts-module/receipt-list"
        />
        <SummaryCard
          label="Total Withdrawal"
          value={formatTaka(totals.withdrawal)}
          icon={ArrowUpRight}
          tone="orange"
          change={books.loading ? undefined : pctChange(totals.withdrawal, totals.withdrawalPrev)}
          hint="vs previous period"
          loading={books.loading}
          to="/accounts-module/payment-list"
        />
        <SummaryCard
          label="Cash Balance"
          value={formatTaka(totals.cash)}
          icon={Banknote}
          tone="blue"
          hint="In hand"
          loading={books.loading}
          to="/accounts-module/reports/cash-bank-books"
        />
        <SummaryCard
          label="Bank Balance"
          value={formatTaka(totals.bank)}
          icon={Landmark}
          tone="lime"
          hint="All banks"
          loading={books.loading}
          to="/accounts-module/bank-cash"
        />
      </div>
      {books.error && (
        <WCard>
          <ErrorState message={books.error} onRetry={loadBooks} />
        </WCard>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Create transaction (posts a receipt / payment voucher) */}
        <WCard eyebrow="Quick action" title="Create transaction" subtitle="Posts a receipt or payment voucher to the ledger" className="xl:col-span-7">
          <DepositWithdrawalForm
            newSignal={newSignal}
            onPosted={() => {
              loadBooks();
              loadRecent();
            }}
          />
        </WCard>

        {/* Recent transactions and tip */}
        <div className="space-y-5 xl:col-span-5">
          <WCard eyebrow="Activity" title="Recent transactions" right={<ViewAll to="/accounts-module/reports/day-book" />} bodyClassName="">
            {recent.loading ? (
              <TableSkeleton rows={5} />
            ) : recent.error ? (
              <ErrorState message={recent.error} onRetry={loadRecent} />
            ) : recent.rows.length === 0 ? (
              <EmptyState icon={Receipt} title="No receipts or payments yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className={thRow}>
                      <th className="px-5 py-2">Date</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Account</th>
                      <th className="px-5 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {recent.rows.map((v) => {
                      const deposit = v.type === 'Receipt';
                      const [tone, label] = STATUS_TONE[v.status] || ['slate', v.status || '-'];
                      return (
                        <tr
                          key={v.id}
                          onClick={() => navigate(deposit ? '/accounts-module/receipt-list' : '/accounts-module/payment-list')}
                          className="cursor-pointer transition hover:bg-stone-50/80"
                          title={`Open ${deposit ? 'receipt' : 'payment'} vouchers`}
                        >
                          <td className="whitespace-nowrap px-5 py-3 text-slate-500">{shortDate(v.date)}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span className={`inline-flex items-center gap-1 font-semibold ${deposit ? 'text-emerald-600' : 'text-orange-600'}`}>
                              {deposit ? <ArrowDownLeft className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
                              {deposit ? 'Deposit' : 'Withdrawal'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-slate-900">{formatTaka(v.amount)}</td>
                          <td className="max-w-[140px] truncate px-3 py-3 text-slate-500" title={v.narration || ''}>
                            {bankNames[String(v.bankId)] || v.paymentMethod || v.voucherNo}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right">
                            <StatusPill tone={tone}>{label}</StatusPill>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </WCard>

          <div className={`${card} flex items-start gap-3 p-4`}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-lime-200 text-forest">
              <Lightbulb className="size-4" />
            </span>
            <div className="text-[13px] leading-relaxed text-slate-600">
              <p className="font-bold text-slate-900">Tip</p>
              <p>
                Every receipt or payment posts to the ledger automatically. Reconcile cheques in{' '}
                <Link className="font-semibold text-forest underline underline-offset-2" to="/accounts-module/bank-reconciliation">Bank Reconciliation</Link> to keep bank
                balances exact.
              </p>
            </div>
          </div>

        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Account balances */}
        <WCard
          eyebrow="Accounts"
          title="Account Balances"
          subtitle={`Closing balance on ${shortDate(range.to)}`}
          right={<ViewAll to="/accounts-module/reports/cash-bank-books" />}
          className="xl:col-span-7"
          bodyClassName=""
        >
          {books.loading ? (
            <TableSkeleton rows={4} />
          ) : balances.length === 0 ? (
            <EmptyState icon={Landmark} title="No cash or bank accounts" description="Add them under Accounting → Bank & Cash Accounts." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className={thRow}>
                    <th className="px-5 py-2">Account Name</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                    <th className="px-5 py-2 text-right">Last Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {balances.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => navigate('/accounts-module/reports/cash-bank-books')}
                      className="cursor-pointer transition hover:bg-stone-50/80"
                      title="Open Cash/Bank Books"
                    >
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-2.5 font-medium text-slate-800">
                          <span className={`flex size-8 items-center justify-center rounded-lg ${b.type === 'Cash' ? 'bg-cobalt-100 text-cobalt' : 'bg-lime-200 text-forest'}`}>
                            {b.type === 'Cash' ? <Banknote className="size-4" /> : <Landmark className="size-4" />}
                          </span>
                          {b.name}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-500">{b.type}</td>
                      <td className={`px-3 py-3 text-right font-bold tabular-nums ${b.balance < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{formatTaka(b.balance)}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right text-slate-500">{shortDate(b.last)}</td>
                    </tr>
                  ))}
                  <tr className="bg-stone-50/70 font-bold">
                    <td className="px-5 py-3 text-slate-800" colSpan={2}>Total</td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-900">{formatTaka(balanceTotal)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </WCard>

        {/* Shortcuts to the main accounting pages */}
        <div className="xl:col-span-5">
          <p className={`mb-3 ${eyebrowClass}`}>Shortcuts</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { label: 'Bank & Cash Accounts', to: '/accounts-module/bank-cash', icon: Landmark },
              { label: 'Daily Expense Entry', to: '/accounts-module/office-expense-list', icon: Receipt },
              { label: 'General Ledger', to: '/accounts-module/reports/general-ledger', icon: FileBarChart2 },
              { label: 'Trial Balance', to: '/accounts-module/reports/trial-balance', icon: Scale },
              { label: 'Income Statement', to: '/accounts-module/reports/income-statement', icon: FileBarChart2 },
              { label: 'Balance Sheet', to: '/accounts-module/reports/balance-sheet', icon: Landmark },
            ].map((q) => (
              <Link
                key={q.to}
                to={q.to}
                className={`${card} group flex flex-col gap-3 p-4 transition hover:border-stone-300 hover:shadow-sm`}
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-stone-100 text-slate-600 transition group-hover:bg-lime-200 group-hover:text-forest">
                  <q.icon className="size-4" />
                </span>
                <span className="text-[13px] font-semibold leading-snug text-slate-800">{q.label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}