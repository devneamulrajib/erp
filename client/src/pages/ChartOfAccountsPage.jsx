import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import Modal from '../components/Modal';
import SelectColumnsDropdown from '../components/SelectColumnsDropdown';
import { getChartOfGroupOptions, getChartOfGroups } from '../api/chartOfGroup';
import { getBudgetCategories } from '../api/budgetCategory';
import {
  getChartOfAccounts, createChartOfAccount, updateChartOfAccount, deleteChartOfAccount,
} from '../api/chartOfAccounts';
import { Pencil, Trash2, Search, LayoutGrid, Plus } from 'lucide-react';
import {
  findNamedRow,
  resolveLedgerType,
  resolveGroupType,
  TYPE_BADGE,
  TYPE_LABEL,
  TYPE_OPTIONS,
  sectionForType,
} from '../utils/accountNames';

const COLUMNS = [
  { key: 'id', label: 'ID' },
  { key: 'code', label: 'Code' },
  { key: 'name', label: 'Name' },
  { key: 'openingBalance', label: 'Opening Balance' },
  { key: 'under', label: 'Department' },
  { key: 'type', label: 'Type' },
  { key: 'action', label: 'Action' },
];

const ALL_VISIBLE = {
  id: true, code: true, name: true, openingBalance: true, under: true, type: true, action: true,
};
const CONTACT_TYPES = ['Others', 'Customer', 'Supplier'];
const EMPTY_FORM = {
  chartOfGroup: '', code: '', name: '', isDefault: false, contactType: 'Others', type: 'expense',
};
const TYPE_FILTERS = ['all', 'asset', 'liability', 'equity', 'income', 'expense'];

function TypeBadge({ type, inherited }) {
  if (!type) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${TYPE_BADGE[type] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
      {TYPE_LABEL[type] || type}
      {inherited ? <span className="font-normal opacity-70">inherited</span> : null}
    </span>
  );
}

export default function ChartOfAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [officeNames, setOfficeNames] = useState([]);
  const [groupOptions, setGroupOptions] = useState([]);
  const clashTimer = useRef(null);
  const [groupFilter, setGroupFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [visibleColumns, setVisibleColumns] = useState(ALL_VISIBLE);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getChartOfAccounts(groupFilter ? { chartOfGroup: groupFilter } : {});
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load chart of accounts', err);
    } finally {
      setLoading(false);
    }
  }, [groupFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    getChartOfGroupOptions().then((data) => setGroupOptions(Array.isArray(data) ? data : [])).catch(console.error);
    getChartOfGroups().then((data) => setGroups(Array.isArray(data) ? data : [])).catch(() => setGroups([]));
    getBudgetCategories().then((data) => {
      setOfficeNames((Array.isArray(data) ? data : []).flatMap((row) => [row.name, row.defaultDrAccount].filter(Boolean)));
    }).catch(() => setOfficeNames([]));
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, pageSize, groupFilter, typeFilter]);

  const typeCounts = useMemo(() => {
    const counts = { all: accounts.length, asset: 0, liability: 0, equity: 0, income: 0, expense: 0 };
    accounts.forEach((account) => {
      const type = resolveLedgerType(account, groups, accounts, officeNames).type || account.effectiveType;
      if (counts[type] != null) counts[type] += 1;
    });
    return counts;
  }, [accounts, groups, officeNames]);

  function openAddModal() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError('');
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(account) {
    setEditingId(account.id);
    setForm({
      chartOfGroup: account.chartOfGroup?.id || account.chartOfGroupId || '',
      code: account.code || '',
      name: account.name || '',
      isDefault: !!account.isDefault,
      contactType: account.contactType || 'Others',
      type: resolveLedgerType(account, groups, accounts, officeNames).type || account.effectiveType || 'expense',
    });
    setError('');
    setFormError('');
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.chartOfGroup || !form.code || !form.name || !form.type) return;
    const clash = findNamedRow(accounts, form.name, editingId);
    if (clash) {
      setFormError(`An account named ${clash.name} already exists`);
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = { ...form, accountType: sectionForType(form.type), type: form.type };
      if (editingId) {
        await updateChartOfAccount(editingId, payload);
      } else {
        await createChartOfAccount(payload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save chart of account');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(account) {
    if (!window.confirm(`Delete chart of account "${account.name}"?`)) return;
    try {
      await deleteChartOfAccount(account.id);
      await load();
    } catch (err) {
      window.alert(err.response?.data?.message || 'Failed to delete');
    }
  }

  function toggleColumn(key, checked) {
    setVisibleColumns((prev) => ({ ...prev, [key]: checked }));
  }

  const filteredRows = useMemo(() => {
    const q = search.toLowerCase();
    return accounts.filter((account) => {
      const type = resolveLedgerType(account, groups, accounts, officeNames).type || account.effectiveType;
      if (typeFilter !== 'all' && type !== typeFilter) return false;
      return (
        account.name?.toLowerCase().includes(q)
        || account.code?.toLowerCase().includes(q)
        || String(account.chartOfGroup?.name || '').toLowerCase().includes(q)
      );
    });
  }, [accounts, search, typeFilter, groups, officeNames]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize],
  );

  return (
    <div className="min-h-screen w-full bg-slate-50 text-left">
      <Topbar />

      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <Breadcrumb
              items={[
                { label: 'Home', to: '/dashboard' },
                { label: 'Accounts Module', to: '/accounts-module/chart-accounts' },
                { label: 'Chart of Accounts' },
              ]}
            />
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Chart of Accounts</h1>
            <p className="mt-0.5 text-sm text-slate-500">Ledger accounts grouped by department, with type and parent shown on every row.</p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-forest-900"
          >
            <Plus size={16} strokeWidth={2.5} />
            Add New Chart of Account
          </button>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {TYPE_FILTERS.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTypeFilter(type)}
              className={`cursor-pointer rounded-xl border px-3 py-3 text-left transition ${
                typeFilter === type
                  ? 'border-forest bg-forest-50'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {type === 'all' ? 'All' : TYPE_LABEL[type]}
              </div>
              <div className="mt-1 text-xl font-semibold text-slate-900">{typeCounts[type] || 0}</div>
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <span>Show</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/30"
                >
                  {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <span>entries</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <span>Department</span>
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="max-w-[180px] cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/30"
                >
                  <option value="">All departments</option>
                  {groupOptions.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <SelectColumnsDropdown
                columns={COLUMNS}
                visible={visibleColumns}
                onToggle={toggleColumn}
                onClearAll={() => setVisibleColumns({
                  id: false, code: false, name: false, openingBalance: false, under: false, type: false, action: false,
                })}
                onSelectAll={() => setVisibleColumns(ALL_VISIBLE)}
              />
              <div className="relative min-w-[200px] flex-1 sm:flex-none">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search accounts..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm transition focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 sm:w-64"
                />
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 md:hidden">
            {loading ? (
              <p className="py-12 text-center text-sm text-slate-400">Loading...</p>
            ) : pagedRows.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-slate-400">No chart of accounts found.</p>
            ) : (
              pagedRows.map((account) => {
                const resolved = resolveLedgerType(account, groups, accounts, officeNames);
                const type = resolved.type || account.effectiveType;
                return (
                  <div key={account.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openEditModal(account)} className="cursor-pointer text-left">
                        <p className="font-medium text-slate-900">{account.name}</p>
                        <p className="font-mono text-xs text-slate-400">{account.code}</p>
                      </button>
                      <TypeBadge type={type} inherited={resolved.inherited || account.typeInherited} />
                    </div>
                    <p className="text-xs text-slate-500">{account.chartOfGroup?.name || 'No department'} · Opening {account.openingBalance ?? 0}</p>
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => openEditModal(account)} className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-forest-50 hover:text-forest" title="Edit">
                        <Pencil size={14} />
                      </button>
                      <button type="button" onClick={() => handleDelete(account)} className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-600" title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="whitespace-nowrap bg-slate-50 text-slate-500">
                  {visibleColumns.id && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">ID</th>}
                  {visibleColumns.code && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Code</th>}
                  {visibleColumns.name && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Name</th>}
                  {visibleColumns.openingBalance && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Opening Balance</th>}
                  {visibleColumns.under && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Department</th>}
                  {visibleColumns.type && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Type</th>}
                  {visibleColumns.action && <th className="px-5 py-3 text-right text-xs font-medium uppercase tracking-wide">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center text-sm text-slate-400">Loading...</td>
                  </tr>
                ) : pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-2 text-slate-400">
                        <LayoutGrid size={28} strokeWidth={1.5} />
                        <p className="text-sm">No chart of accounts found. Try adjusting your search, or add one.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((account) => {
                    const resolved = resolveLedgerType(account, groups, accounts, officeNames);
                    const type = resolved.type || account.effectiveType;
                    return (
                      <tr key={account.id} className="whitespace-nowrap transition-colors hover:bg-slate-50/70">
                        {visibleColumns.id && <td className="px-5 py-3.5 font-mono text-xs text-slate-400">#{account.id}</td>}
                        {visibleColumns.code && (
                          <td className="px-5 py-3.5">
                            <span className="inline-flex items-center rounded-full bg-forest-50 px-2.5 py-1 font-mono text-xs font-medium text-forest ring-1 ring-inset ring-forest/10">
                              {account.code}
                            </span>
                          </td>
                        )}
                        {visibleColumns.name && (
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(account)}
                              className="cursor-pointer font-medium text-forest hover:underline"
                            >
                              {account.name}
                            </button>
                          </td>
                        )}
                        {visibleColumns.openingBalance && (
                          <td className="px-5 py-3.5 text-slate-700">{account.openingBalance ?? 0}</td>
                        )}
                        {visibleColumns.under && (
                          <td className="px-5 py-3.5 text-slate-700">{account.chartOfGroup?.name || '—'}</td>
                        )}
                        {visibleColumns.type && (
                          <td className="px-5 py-3.5"><TypeBadge type={type} inherited={resolved.inherited || account.typeInherited} /></td>
                        )}
                        {visibleColumns.action && (
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(account)}
                                className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 transition-colors hover:bg-forest-50 hover:text-forest"
                                title="Edit"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(account)}
                                className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-600"
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <span className="text-sm text-slate-500">
              Showing <span className="font-medium text-slate-700">{filteredRows.length === 0 ? 0 : (page - 1) * pageSize + 1}</span> to{' '}
              <span className="font-medium text-slate-700">{Math.min(page * pageSize, filteredRows.length)}</span> of{' '}
              <span className="font-medium text-slate-700">{filteredRows.length}</span> entries
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).slice(Math.max(0, page - 3), page + 2).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  className={`size-9 cursor-pointer rounded-lg text-sm font-medium transition-colors ${
                    n === page ? 'bg-forest text-white' : 'border border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      <Modal open={modalOpen} title={editingId ? 'Edit Chart of Account' : 'Chart Of Account Add'} onClose={closeModal}>
        <form onSubmit={handleSubmit}>
          {formError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {formError}
            </div>
          )}
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Department</label>
              <select
                required
                value={form.chartOfGroup}
                onChange={(e) => {
                  const chartOfGroup = e.target.value;
                  const group = groups.find((g) => String(g.id) === String(chartOfGroup))
                    || groupOptions.find((g) => String(g.id) === String(chartOfGroup));
                  const inherited = group ? resolveGroupType(group, groups, accounts, officeNames).type : '';
                  setForm((f) => ({ ...f, chartOfGroup, type: inherited || f.type || 'expense' }));
                }}
                className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
              >
                <option value="">Select value</option>
                {groupOptions.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Chart of Accounts Code</label>
              <input
                required
                placeholder="Chart of Accounts Code"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
              />
            </div>
          </div>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Chart of Accounts Name</label>
              <input
                required
                placeholder="Enter Chart of Accounts Name"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((f) => ({ ...f, name }));
                  window.clearTimeout(clashTimer.current);
                  clashTimer.current = window.setTimeout(() => {
                    const clash = findNamedRow(accounts, name, editingId);
                    setFormError(clash ? `An account named ${clash.name} already exists` : '');
                  }, 250);
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Set Default Account</label>
              <select
                value={form.isDefault ? 'yes' : 'no'}
                onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.value === 'yes' }))}
                className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </div>
          </div>
          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-500">Type</label>
            <select
              required
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
            >
              {TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div className="mb-5">
            <label className="mb-1.5 block text-xs font-medium text-slate-500">
              Contact Type <span className="font-normal text-slate-400">Select the Contact Type to view</span>
            </label>
            <select
              value={form.contactType}
              onChange={(e) => setForm((f) => ({ ...f, contactType: e.target.value }))}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
            >
              {CONTACT_TYPES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={closeModal}
              className="cursor-pointer rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !!formError}
              className="cursor-pointer rounded-lg bg-forest px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-forest-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
