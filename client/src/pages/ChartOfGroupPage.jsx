import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import Modal from '../components/Modal';
import SelectColumnsDropdown from '../components/SelectColumnsDropdown';
import {
  getChartOfGroups, createChartOfGroup, updateChartOfGroup, deleteChartOfGroup,
} from '../api/chartOfGroup';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import { getBudgetCategories } from '../api/budgetCategory';
import { Pencil, Trash2, Search, LayoutGrid, Plus, Network } from 'lucide-react';
import {
  findNamedRow,
  departmentClashMessage,
  resolveGroupType,
  TYPE_BADGE,
  TYPE_LABEL,
  TYPE_OPTIONS,
  sectionForType,
} from '../utils/accountNames';

const COLUMNS = [
  { key: 'sl', label: 'SL' },
  { key: 'code', label: 'Code' },
  { key: 'name', label: 'Name' },
  { key: 'under', label: 'Parent' },
  { key: 'section', label: 'Type' },
  { key: 'action', label: 'Action' },
];

const ALL_VISIBLE = { sl: true, code: true, name: true, under: true, section: true, action: true };
const EMPTY_FORM = { code: '', name: '', under: '', type: 'expense' };
const TYPE_FILTERS = ['all', 'asset', 'liability', 'equity', 'income', 'expense'];

function generateNextCode(groups) {
  const numericCodes = groups
    .map((g) => parseInt(g.code, 10))
    .filter((n) => !Number.isNaN(n));
  const max = numericCodes.length ? Math.max(...numericCodes) : 0;
  return String(max + 1).padStart(4, '0');
}

function parentPath(group, byId) {
  const names = [];
  let current = group?.underId != null ? byId.get(Number(group.underId)) : null;
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.unshift(current.name);
    current = current.underId != null ? byId.get(Number(current.underId)) : null;
  }
  return names.join(' / ');
}

function TypeBadge({ type, inherited }) {
  if (!type) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${TYPE_BADGE[type] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
      {TYPE_LABEL[type] || type}
      {inherited ? <span className="font-normal opacity-70">inherited</span> : null}
    </span>
  );
}

export default function ChartOfGroupPage() {
  const [groups, setGroups] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [officeNames, setOfficeNames] = useState([]);
  const [loading, setLoading] = useState(true);
  const clashTimer = useRef(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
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
      const [data, chart, categories] = await Promise.all([
        getChartOfGroups(),
        getChartOfAccounts().catch(() => []),
        getBudgetCategories().catch(() => []),
      ]);
      setGroups(Array.isArray(data) ? data : []);
      setAccounts(Array.isArray(chart) ? chart : []);
      setOfficeNames((Array.isArray(categories) ? categories : []).flatMap((row) => [row.name, row.defaultDrAccount].filter(Boolean)));
    } catch (err) {
      console.error('Failed to load departments', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search, pageSize, typeFilter]);

  const byId = useMemo(() => {
    const map = new Map();
    groups.forEach((g) => map.set(Number(g.id), g));
    return map;
  }, [groups]);

  const parentIds = useMemo(() => new Set(
    groups.filter((g) => g.underId).map((g) => g.underId),
  ), [groups]);

  const typeCounts = useMemo(() => {
    const counts = { all: groups.length, asset: 0, liability: 0, equity: 0, income: 0, expense: 0 };
    groups.forEach((g) => {
      const type = resolveGroupType(g, groups, accounts, officeNames).type;
      if (counts[type] != null) counts[type] += 1;
    });
    return counts;
  }, [groups, accounts, officeNames]);

  function openAddModal() {
    setEditingId(null);
    setForm({ code: generateNextCode(groups), name: '', under: '', type: 'expense' });
    setError('');
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(group) {
    setEditingId(group.id);
    setForm({
      code: group.code || '',
      name: group.name || '',
      under: group.underId || '',
      type: resolveGroupType(group, groups, accounts, officeNames).type || 'expense',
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
    if (!form.code || !form.name || !form.type) return;
    const clash = findNamedRow(groups, form.name, editingId);
    if (clash) {
      setFormError(departmentClashMessage(clash.name));
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = { ...form, section: sectionForType(form.type), type: form.type };
      if (editingId) {
        await updateChartOfGroup(editingId, payload);
      } else {
        await createChartOfGroup(payload);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save department');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(group) {
    if (!window.confirm(`Delete department "${group.name}"?`)) return;
    try {
      await deleteChartOfGroup(group.id);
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
    return groups.filter((g) => {
      const type = resolveGroupType(g, groups, accounts, officeNames).type;
      if (typeFilter !== 'all' && type !== typeFilter) return false;
      const path = parentPath(g, byId).toLowerCase();
      return (
        g.name?.toLowerCase().includes(q)
        || g.code?.toLowerCase().includes(q)
        || path.includes(q)
        || String(g.section || '').toLowerCase().includes(q)
      );
    });
  }, [groups, search, typeFilter, byId, accounts, officeNames]);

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
                { label: 'Department' },
              ]}
            />
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Department</h1>
            <p className="mt-0.5 text-sm text-slate-500">Chart groups used as departments, including nested subgroups.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/accounts-module/chart-group-hierarchy"
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-900"
            >
              <Network size={16} strokeWidth={2.5} />
              Department Hierarchy
            </Link>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-forest-900"
            >
              <Plus size={16} strokeWidth={2.5} />
              Add Department
            </button>
          </div>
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
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/30"
              >
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <span>entries</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <SelectColumnsDropdown
                columns={COLUMNS}
                visible={visibleColumns}
                onToggle={toggleColumn}
                onClearAll={() => setVisibleColumns({ sl: false, code: false, name: false, under: false, section: false, action: false })}
                onSelectAll={() => setVisibleColumns(ALL_VISIBLE)}
              />
              <div className="relative min-w-[200px] flex-1 sm:flex-none">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search departments..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm transition focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 sm:w-64"
                />
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 md:hidden">
            {loading ? (
              <p className="py-12 text-center text-sm text-slate-400">Loading...</p>
            ) : pagedRows.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-slate-400">No departments found.</p>
            ) : (
              pagedRows.map((group) => {
                const resolved = resolveGroupType(group, groups, accounts, officeNames);
                return (
                  <div key={group.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openEditModal(group)} className="cursor-pointer text-left">
                        <p className="font-medium text-slate-900">{group.name}</p>
                        <p className="font-mono text-xs text-slate-400">{group.code}</p>
                      </button>
                      <TypeBadge type={resolved.type} inherited={resolved.inherited} />
                    </div>
                    <p className="text-xs text-slate-500">{parentPath(group, byId) || 'Top-level department'}</p>
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => openEditModal(group)} className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-forest-50 hover:text-forest" title="Edit">
                        <Pencil size={14} />
                      </button>
                      {!parentIds.has(group.id) && (
                        <button type="button" onClick={() => handleDelete(group)} className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-600" title="Delete">
                          <Trash2 size={14} />
                        </button>
                      )}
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
                  {visibleColumns.sl && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">SL</th>}
                  {visibleColumns.code && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Code</th>}
                  {visibleColumns.name && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Name</th>}
                  {visibleColumns.under && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Parent</th>}
                  {visibleColumns.section && <th className="px-5 py-3 text-left text-xs font-medium uppercase tracking-wide">Type</th>}
                  {visibleColumns.action && <th className="px-5 py-3 text-right text-xs font-medium uppercase tracking-wide">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center text-sm text-slate-400">Loading...</td>
                  </tr>
                ) : pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-2 text-slate-400">
                        <LayoutGrid size={28} strokeWidth={1.5} />
                        <p className="text-sm">No departments found. Try adjusting your search, or add one.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((group, i) => {
                    const resolved = resolveGroupType(group, groups, accounts, officeNames);
                    return (
                      <tr key={group.id} className="whitespace-nowrap transition-colors hover:bg-slate-50/70">
                        {visibleColumns.sl && <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{(page - 1) * pageSize + i + 1}</td>}
                        {visibleColumns.code && (
                          <td className="px-5 py-3.5">
                            <span className="inline-flex items-center rounded-full bg-forest-50 px-2.5 py-1 font-mono text-xs font-medium text-forest ring-1 ring-inset ring-forest/10">
                              {group.code}
                            </span>
                          </td>
                        )}
                        {visibleColumns.name && (
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(group)}
                              className="cursor-pointer font-medium text-forest hover:underline"
                            >
                              {group.name}
                            </button>
                          </td>
                        )}
                        {visibleColumns.under && (
                          <td className="px-5 py-3.5 text-slate-700">{parentPath(group, byId) || group.Under?.name || '—'}</td>
                        )}
                        {visibleColumns.section && (
                          <td className="px-5 py-3.5"><TypeBadge type={resolved.type} inherited={resolved.inherited} /></td>
                        )}
                        {visibleColumns.action && (
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(group)}
                                className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 transition-colors hover:bg-forest-50 hover:text-forest"
                                title="Edit"
                              >
                                <Pencil size={14} />
                              </button>
                              {!parentIds.has(group.id) && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(group)}
                                  className="flex size-8 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-600"
                                  title="Delete"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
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

      <Modal open={modalOpen} title={editingId ? 'Edit Department' : 'Department'} onClose={closeModal}>
        <form onSubmit={handleSubmit}>
          {formError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {formError}
            </div>
          )}
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Code</label>
              <input
                readOnly
                value={form.code}
                className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-500"
              />
              <p className="mt-1 text-xs text-slate-400">Auto-generated</p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-500">Department Name</label>
              <input
                required
                placeholder="Department Name"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((f) => ({ ...f, name }));
                  window.clearTimeout(clashTimer.current);
                  clashTimer.current = window.setTimeout(() => {
                    const clash = findNamedRow(groups, name, editingId);
                    setFormError(clash ? departmentClashMessage(clash.name) : '');
                  }, 250);
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm transition focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20"
              />
            </div>
          </div>
          <div className="mb-5">
            <label className="mb-1.5 block text-xs font-medium text-slate-500">Under</label>
            <select
              value={form.under}
              onChange={(e) => {
                const under = e.target.value;
                const parent = groups.find((g) => String(g.id) === String(under));
                const inherited = parent ? resolveGroupType(parent, groups, accounts, officeNames).type : '';
                setForm((f) => ({ ...f, under, type: inherited || f.type || 'expense' }));
              }}
              className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest/20"
            >
              <option value="">None (top-level department)</option>
              {groups.filter((g) => String(g.id) !== String(editingId || '')).map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-400">The type defaults from the parent department.</p>
          </div>
          <div className="mb-5">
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
