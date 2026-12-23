import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Banknote, Landmark, Pencil, Plus, Search, Trash2, Wallet,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import Modal from '../components/Modal';
import {
  createBankAccount, deleteBankAccount, getCashFlow, updateBankAccount,
} from '../api/bankAccount';

const inputClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30';
const cardClass = 'rounded-2xl border border-slate-200 bg-white shadow-sm';

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const monthStartStr = () => `${todayStr().slice(0, 8)}01`;
const daysAgoStr = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const money = (n) => (Number(n) || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const emptyForm = (accountType) => ({
  accountType,
  name: '',
  bankName: '',
  accountHolder: '',
  accountNumber: '',
  branch: '',
  openingBalance: '',
  notes: '',
  status: 'active',
  custodian: '',
  location: '',
});

function KpiCard({ label, value, hint, tone = 'slate', icon: Icon }) {
  const tones = {
    slate: 'text-slate-900',
    green: 'text-emerald-700',
    red: 'text-rose-600',
    indigo: 'text-indigo-700',
  };
  return (
    <div className={`${cardClass} p-4`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
        {Icon && (
          <span className="flex size-8 items-center justify-center rounded-lg bg-slate-50 text-slate-500">
            <Icon size={16} />
          </span>
        )}
      </div>
      <p className={`font-mono text-xl font-semibold ${tones[tone] || tones.slate}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

export default function BankCashAccountsPage() {
  const [preset, setPreset] = useState('month');
  const [from, setFrom] = useState(monthStartStr);
  const [to, setTo] = useState(todayStr);
  const [accountTab, setAccountTab] = useState('all');
  const [accountId, setAccountId] = useState('');
  const [direction, setDirection] = useState('all');
  const [search, setSearch] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm('bank'));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const applyPreset = (key) => {
    setPreset(key);
    if (key === 'month') {
      setFrom(monthStartStr());
      setTo(todayStr());
    } else if (key === '30') {
      setFrom(daysAgoStr(30));
      setTo(todayStr());
    } else {
      setFrom('');
      setTo('');
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getCashFlow({
        from: from || undefined,
        to: to || undefined,
        accountType: accountTab,
        accountId: accountId || undefined,
        direction,
        search: search.trim() || undefined,
      });
      setData(result);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load cash flow');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [from, to, accountTab, accountId, direction, search]);

  useEffect(() => { load(); }, [load]);

  const accounts = useMemo(() => data?.accounts || [], [data]);
  const allAccounts = useMemo(() => data?.allAccounts || [], [data]);
  const kpis = data?.kpis || {};
  const transactions = data?.transactions || [];

  const accountOptions = useMemo(() => {
    const list = allAccounts.length ? allAccounts : accounts;
    if (accountTab === 'cash') return list.filter((a) => a.accountType === 'cash');
    if (accountTab === 'bank') return list.filter((a) => a.accountType !== 'cash');
    return list;
  }, [allAccounts, accounts, accountTab]);

  function openCreate(accountType) {
    setEditingId(null);
    setForm(emptyForm(accountType));
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(acc) {
    setEditingId(acc.id);
    setForm({
      accountType: acc.accountType === 'cash' ? 'cash' : 'bank',
      name: acc.name || '',
      bankName: acc.bankName || '',
      accountHolder: acc.accountHolder || '',
      accountNumber: acc.accountNumber || '',
      branch: acc.branch || '',
      openingBalance: acc.openingStored ?? '',
      notes: acc.notes || '',
      status: acc.status || 'active',
      custodian: acc.custodian || '',
      location: acc.location || '',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setFormError('');
    const isCash = form.accountType === 'cash';
    if (isCash && !form.name.trim()) {
      setFormError('Cash account name is required');
      return;
    }
    if (!isCash && !form.bankName.trim() && !form.name.trim() && !form.accountHolder.trim()) {
      setFormError('Bank name or account name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        accountType: form.accountType,
        name: isCash ? form.name.trim() : (form.name.trim() || form.accountHolder.trim() || `${form.bankName.trim()} - ${form.accountNumber.trim()}`.replace(/ - $/, '')),
        bankName: form.bankName.trim(),
        accountHolder: form.accountHolder.trim(),
        accountNumber: form.accountNumber.trim(),
        branch: form.branch.trim(),
        openingBalance: form.openingBalance === '' ? 0 : Number(form.openingBalance),
        notes: form.notes.trim(),
        status: form.status,
        custodian: form.custodian.trim(),
        location: form.location.trim(),
      };
      if (editingId) await updateBankAccount(editingId, payload);
      else await createBankAccount(payload);
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Failed to save account');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(acc) {
    const ok = window.confirm(
      acc.status === 'inactive'
        ? `Delete or keep ${acc.name} inactive? Accounts with transactions stay inactive.`
        : `Remove ${acc.name}? If it already has transactions it will be deactivated instead of deleted.`,
    );
    if (!ok) return;
    try {
      await deleteBankAccount(acc.id);
      if (String(accountId) === String(acc.id)) setAccountId('');
      await load();
    } catch (err) {
      window.alert(err.response?.data?.message || 'Failed to delete account');
    }
  }

  const netTone = (Number(kpis.netCashFlow) || 0) >= 0 ? 'green' : 'red';

  return (
    <div className="min-h-screen w-full bg-slate-50 text-left">
      <Topbar />
      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Breadcrumb
              items={[
                { label: 'Home', to: '/dashboard' },
                { label: 'Accounting', to: '/dashboard/accounts' },
                { label: 'Bank & Cash Accounts' },
              ]}
            />
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Bank & Cash Accounts</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Create bank and cash-in-hand accounts, then track every incoming and outgoing movement in one place.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openCreate('bank')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus size={16} /> Add Bank Account
            </button>
            <button
              type="button"
              onClick={() => openCreate('cash')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
            >
              <Plus size={16} /> Add Cash in Hand
            </button>
          </div>
        </div>

        <div className={`${cardClass} mb-6 px-5 py-4`}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Period</label>
              <div className="flex flex-wrap gap-1">
                {[
                  { key: 'month', label: 'This Month' },
                  { key: '30', label: 'Last 30 Days' },
                  { key: 'all', label: 'All Time' },
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPreset(p.key)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${preset === p.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">From</label>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} className={inputClass} />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">To</label>
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} className={inputClass} />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Account</label>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputClass}>
                <option value="">All Accounts</option>
                {accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Flow Direction</label>
              <select value={direction} onChange={(e) => setDirection(e.target.value)} className={inputClass}>
                <option value="all">All</option>
                <option value="incoming">Incoming</option>
                <option value="outgoing">Outgoing</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Search</label>
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Reference, category…"
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <KpiCard label="Total Bank Balance" value={money(kpis.totalBankBalance)} hint="Current balance across bank accounts" icon={Landmark} />
          <KpiCard label="Total Cash in Hand" value={money(kpis.totalCashBalance)} hint="Current balance across cash accounts" icon={Banknote} />
          <KpiCard label="Combined Available Balance" value={money(kpis.combinedBalance)} hint="Bank + Cash" icon={Wallet} tone="indigo" />
          <KpiCard label="Total Incoming (Cash In)" value={money(kpis.totalIncoming)} hint="Inflows in the selected period" icon={ArrowDownLeft} tone="green" />
          <KpiCard label="Total Outgoing (Cash Out)" value={money(kpis.totalOutgoing)} hint="Outflows in the selected period" icon={ArrowUpRight} tone="red" />
          <KpiCard label="Net Cash Flow" value={money(kpis.netCashFlow)} hint="Incoming − Outgoing" tone={netTone} />
        </div>

        <div className={`${cardClass} mb-6 overflow-hidden`}>
          <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Per-Account Cash Flow</h2>
              <p className="text-xs text-slate-400">Click an account to filter the ledger below</p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { key: 'all', label: 'All' },
                { key: 'bank', label: 'Bank Accounts' },
                { key: 'cash', label: 'Cash in Hand' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => { setAccountTab(t.key); setAccountId(''); }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${accountTab === t.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {t.label}
                </button>
              ))}
              {accountId && (
                <button
                  type="button"
                  onClick={() => setAccountId('')}
                  className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700"
                >
                  All Accounts
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3 text-left font-medium">Account Name</th>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-right font-medium">Opening Balance</th>
                  <th className="px-4 py-3 text-right font-medium">Total Incoming</th>
                  <th className="px-4 py-3 text-right font-medium">Total Outgoing</th>
                  <th className="px-4 py-3 text-right font-medium">Net Flow</th>
                  <th className="px-4 py-3 text-right font-medium">Current Balance</th>
                  <th className="px-5 py-3 text-left font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="py-12 text-center text-slate-400">Loading…</td></tr>
                ) : accounts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-14 text-center text-slate-400">
                      No accounts yet. Add a bank account or cash in hand to get started.
                    </td>
                  </tr>
                ) : accounts.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setAccountId(String(a.id))}
                    className={`cursor-pointer hover:bg-slate-50/80 ${String(accountId) === String(a.id) ? 'bg-indigo-50/70' : ''}`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-800">{a.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {a.accountType === 'cash'
                          ? [a.custodian, a.location].filter(Boolean).join(' · ') || 'Cash ledger'
                          : [a.bankName, a.accountNumber, a.branch].filter(Boolean).join(' · ')}
                        {a.status === 'inactive' && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">Inactive</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${a.accountType === 'cash' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
                        {a.typeLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-500">{money(a.openingBalance)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-emerald-700">{money(a.totalIncoming)}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-rose-600">{money(a.totalOutgoing)}</td>
                    <td className={`px-4 py-3.5 text-right font-mono font-medium ${a.netFlow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{money(a.netFlow)}</td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900">{money(a.currentBalance)}</td>
                    <td className="px-5 py-3.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => openEdit(a)} className="flex size-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-indigo-100 hover:text-indigo-600" title="Edit">
                          <Pencil size={14} />
                        </button>
                        <button type="button" onClick={() => handleDelete(a)} className="flex size-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-600" title="Delete or deactivate">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className={`${cardClass} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Incoming & Outgoing Cash Flow</h2>
              <p className="text-xs text-slate-400">
                {accountId ? 'Filtered to the selected account' : 'All bank and cash movements from the live ledger'}
              </p>
            </div>
            <div className="text-right text-xs text-slate-500">
              Opening {money(data?.opening)} · Closing {money(data?.closing)}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 text-left font-medium">Date</th>
                  <th className="px-4 py-3 text-left font-medium">Account</th>
                  <th className="px-4 py-3 text-left font-medium">Type / Category</th>
                  <th className="px-4 py-3 text-left font-medium">Reference / Description</th>
                  <th className="px-4 py-3 text-left font-medium">Direction</th>
                  <th className="px-4 py-3 text-right font-medium">Inflow</th>
                  <th className="px-4 py-3 text-right font-medium">Outflow</th>
                  <th className="px-4 py-3 text-right font-medium">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="py-12 text-center text-slate-400">Loading…</td></tr>
                ) : transactions.length === 0 ? (
                  <tr><td colSpan={8} className="py-14 text-center text-slate-400">No incoming or outgoing movements in this filter.</td></tr>
                ) : transactions.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(r.date)}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{r.accountName}</div>
                      <div className="text-[11px] text-slate-400">{r.typeLabel}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.category}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{r.reference || r.voucherNo || '—'}</div>
                      <div className="text-[11px] text-slate-400">{r.description}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${r.direction === 'in' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                        {r.direction === 'in' ? 'Incoming' : 'Outgoing'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">{r.inflow ? money(r.inflow) : ''}</td>
                    <td className="px-4 py-3 text-right font-mono text-rose-600">{r.outflow ? money(r.outflow) : ''}</td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">{money(r.runningBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editingId ? (form.accountType === 'cash' ? 'Edit Cash in Hand' : 'Edit Bank Account') : (form.accountType === 'cash' ? 'Add Cash in Hand' : 'Add Bank Account')}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setForm((f) => ({ ...emptyForm('bank'), openingBalance: f.openingBalance, notes: f.notes, status: f.status }))} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${form.accountType !== 'cash' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              Bank Account
            </button>
            <button type="button" onClick={() => setForm((f) => ({ ...emptyForm('cash'), openingBalance: f.openingBalance, notes: f.notes, status: f.status, name: f.accountType === 'cash' ? f.name : '' }))} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${form.accountType === 'cash' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              Cash in Hand
            </button>
          </div>

          {form.accountType === 'cash' ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-500">Cash account name</label>
                <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Main Cash / Petty Cash / Site Cash" />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Custodian</label>
                  <input className={inputClass} value={form.custodian} onChange={(e) => setForm({ ...form, custodian: e.target.value })} placeholder="Who holds this cash" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Location</label>
                  <input className={inputClass} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Office / Site" />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Bank name</label>
                  <input className={inputClass} value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="e.g. City Bank" />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Account name / holder</label>
                  <input
                    className={inputClass}
                    value={form.accountHolder}
                    onChange={(e) => {
                      const holder = e.target.value;
                      setForm((f) => ({
                        ...f,
                        accountHolder: holder,
                        name: !f.name || f.name === f.accountHolder ? holder : f.name,
                      }));
                    }}
                    placeholder="Account holder"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Account number</label>
                  <input className={inputClass} value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500">Branch</label>
                  <input className={inputClass} value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-500">Display name</label>
                <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Shown in vouchers and reports" />
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Opening balance</label>
              <input type="number" className={inputClass} value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} placeholder="0.00" />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Status</label>
              <select className={inputClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-500">Notes</label>
            <textarea className={inputClass} rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              {saving ? 'Saving…' : (editingId ? 'Update Account' : 'Create Account')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
