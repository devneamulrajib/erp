import { useEffect, useMemo, useState } from 'react';
import PortalLayout from '../components/PortalLayout';
import {
  getSiteWorkLookups,
  getEmployeeMaterialRequisitions,
  createEmployeeMaterialRequisition,
  getEmployeeServiceRequisitions,
  createEmployeeServiceRequisition,
  getEmployeeFundRequisitions,
  createEmployeeFundRequisition,
  getEmployeeSiteExpenses,
  createEmployeeSiteExpense,
} from '../api/portalEmployeeSiteWork';

const TABS = [
  { id: 'material', label: 'Material' },
  { id: 'service', label: 'Service' },
  { id: 'fund', label: 'Fund' },
  { id: 'expense', label: 'Site Expense' },
];

const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400';

function StatusBadge({ status }) {
  return (
    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
      {status || 'Pending'}
    </span>
  );
}

export default function PortalEmployeeSiteWorkPage() {
  const [tab, setTab] = useState('material');
  const [lookups, setLookups] = useState({ projects: [], sites: [] });
  const [lists, setLists] = useState({ material: [], service: [], fund: [], expense: [] });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    projectId: '',
    title: '',
    itemName: '',
    qty: '1',
    amount: '',
    purpose: '',
    category: 'Site Expense',
  });

  const sites = useMemo(
    () => (lookups.sites || []).filter((s) => !form.projectId || String(s.projectId) === String(form.projectId)),
    [lookups.sites, form.projectId],
  );

  async function load() {
    const [lu, material, service, fund, expense] = await Promise.all([
      getSiteWorkLookups(),
      getEmployeeMaterialRequisitions(),
      getEmployeeServiceRequisitions(),
      getEmployeeFundRequisitions(),
      getEmployeeSiteExpenses(),
    ]);
    setLookups(lu || { projects: [], sites: [] });
    setLists({ material: material || [], service: service || [], fund: fund || [], expense: expense || [] });
  }

  useEffect(() => {
    load().catch(() => setError('Could not load site work.'));
  }, []);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const projectId = Number(form.projectId);
      if (tab === 'material') {
        await createEmployeeMaterialRequisition({
          projectId,
          titleOfWork: form.title,
          items: [{ itemName: form.itemName, demandQty: Number(form.qty) || 0 }],
        });
      } else if (tab === 'service') {
        await createEmployeeServiceRequisition({
          projectId,
          titleOfWork: form.title,
          items: [{ name: form.itemName || form.title, qtyDays: Number(form.qty) || 1, rate: Number(form.amount) || 0 }],
        });
      } else if (tab === 'fund') {
        await createEmployeeFundRequisition({
          projectId,
          amount: Number(form.amount),
          purpose: form.purpose || form.title,
          category: form.category || 'Site Expense',
        });
      } else {
        await createEmployeeSiteExpense({
          projectId,
          amount: Number(form.amount),
          category: form.category || form.purpose || 'Site Expense',
        });
      }
      setForm((prev) => ({ ...prev, title: '', itemName: '', qty: '1', amount: '', purpose: '' }));
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not submit this request.');
    } finally {
      setSaving(false);
    }
  }

  const rows = lists[tab] || [];

  return (
    <PortalLayout>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Site Requisitions & Expenses</h1>
        <p className="text-sm text-slate-500 mt-0.5">Submit material, service, fund, or site expense requests for office approval</p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mb-6 rounded-2xl bg-white p-5 shadow-lg shadow-black/10">
        {error && <div className="mb-4 rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</div>}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-xs font-medium text-slate-500">
            Project
            <select required value={form.projectId} onChange={(e) => setField('projectId', e.target.value)} className={`${inputCls} mt-1`}>
              <option value="">Select project</option>
              {(lookups.projects || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {(tab === 'material' || tab === 'service') && (
            <label className="text-xs font-medium text-slate-500">
              Title of work
              <input value={form.title} onChange={(e) => setField('title', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
          )}
          {(tab === 'material' || tab === 'service') && (
            <label className="text-xs font-medium text-slate-500">
              Item / work
              <input required value={form.itemName} onChange={(e) => setField('itemName', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
          )}
          {(tab === 'material' || tab === 'service') && (
            <label className="text-xs font-medium text-slate-500">
              Quantity
              <input type="number" min="0.01" step="0.01" value={form.qty} onChange={(e) => setField('qty', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
          )}
          {(tab === 'fund' || tab === 'expense' || tab === 'service') && (
            <label className="text-xs font-medium text-slate-500">
              Amount
              <input required={tab !== 'service'} type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setField('amount', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
          )}
          {(tab === 'fund' || tab === 'expense') && (
            <label className="text-xs font-medium text-slate-500">
              Purpose / category
              <input required value={form.purpose} onChange={(e) => { setField('purpose', e.target.value); setField('category', e.target.value); }} className={`${inputCls} mt-1`} />
            </label>
          )}
        </div>
        {sites.length > 0 && <p className="mt-2 text-xs text-slate-400">{sites.length} site{sites.length === 1 ? '' : 's'} on this project</p>}
        <button type="submit" disabled={saving} className="mt-4 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? 'Submitting…' : 'Submit for approval'}
        </button>
      </form>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="rounded-2xl bg-white p-4 shadow-lg shadow-black/10">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">{row.titleOfWork || row.purpose || row.category || row.reference || row.code}</p>
                <p className="text-sm text-slate-500">{row.project?.name || row.project || ''} {row.code || row.reference || ''}</p>
              </div>
              <StatusBadge status={row.status || (row.approvedAmount > 0 ? 'Approved' : 'Pending')} />
            </div>
          </div>
        ))}
        {!rows.length && <p className="text-sm text-slate-500">No submissions in this category yet.</p>}
      </div>
    </PortalLayout>
  );
}
