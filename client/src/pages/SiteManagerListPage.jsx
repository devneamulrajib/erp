import { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Ban, CheckCircle2, Search } from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import Modal from '../components/Modal';
import { resolveFileUrl } from '../api/axios';
import {
  getSiteManagers, getSiteManagerLookups, createSiteManager, updateSiteManager, setSiteManagerStatus,
} from '../api/siteManager';
import { passwordProblem } from '../utils/passwordPolicy';

const emptyForm = () => ({
  name: '',
  phone: '',
  email: '',
  nid: '',
  address: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  emergencyContactName: '',
  emergencyContactPhone: '',
  portalUsername: '',
  password: '',
  status: 'active',
  notes: '',
  assignments: [],
});

const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-petrol-500/20 focus:border-petrol-500';
const labelCls = 'block text-xs font-medium text-slate-500 mb-1.5';

export default function SiteManagerListPage() {
  const [rows, setRows] = useState([]);
  const [lookups, setLookups] = useState({ projects: [], sites: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [list, opts] = await Promise.all([getSiteManagers(), getSiteManagerLookups()]);
      setRows(Array.isArray(list) ? list : []);
      setLookups(opts || { projects: [], sites: [] });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.name, r.phone, r.email, r.code, r.portalUsername].some((v) => String(v || '').toLowerCase().includes(q)),
    );
  }, [rows, search]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setPhoto(null);
    setError('');
    setOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      name: row.name || '',
      phone: row.phone || '',
      email: row.email || '',
      nid: row.nid || '',
      address: row.address || '',
      joiningDate: row.joiningDate ? String(row.joiningDate).slice(0, 10) : '',
      emergencyContactName: row.emergencyContactName || '',
      emergencyContactPhone: row.emergencyContactPhone || '',
      portalUsername: row.portalUsername || '',
      password: '',
      status: row.status || 'active',
      notes: row.notes || '',
      assignments: (row.assignments || []).map((a) => ({
        projectId: a.projectId,
        siteId: a.siteId || '',
      })),
    });
    setPhoto(null);
    setError('');
    setOpen(true);
  };

  const toggleProject = (projectId) => {
    setForm((prev) => {
      const exists = prev.assignments.some((a) => Number(a.projectId) === Number(projectId) && !a.siteId);
      if (exists) {
        return { ...prev, assignments: prev.assignments.filter((a) => Number(a.projectId) !== Number(projectId)) };
      }
      return {
        ...prev,
        assignments: [
          ...prev.assignments.filter((a) => Number(a.projectId) !== Number(projectId)),
          { projectId, siteId: '' },
        ],
      };
    });
  };

  const setProjectSite = (projectId, siteId) => {
    setForm((prev) => ({
      ...prev,
      assignments: prev.assignments.map((a) => (
        Number(a.projectId) === Number(projectId) ? { ...a, siteId } : a
      )),
    }));
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) return setError('Name is required');
    if (!form.portalUsername.trim()) return setError('Login username is required');
    if (!editing || form.password) {
      const problem = passwordProblem(form.password);
      if (problem) return setError(problem);
    }
    if (!form.assignments.length) return setError('Assign at least one project or site');

    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (key === 'assignments') data.append('assignments', JSON.stringify(value));
      else if (value !== undefined && value !== null) data.append(key, value);
    });
    if (photo) data.append('photo', photo);

    setSaving(true);
    try {
      if (editing) await updateSiteManager(editing.id, data);
      else await createSiteManager(data);
      setOpen(false);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save site manager');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (row) => {
    const next = row.status === 'active' ? 'inactive' : 'active';
    await setSiteManagerStatus(row.id, next);
    await load();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Topbar />
      <div className="p-6 space-y-5">
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'HRM' }, { label: 'Site Managers' }]} />
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800">Site Managers</h1>
            <p className="text-sm text-slate-500 mt-1">Create portal accounts for people who receive goods on site.</p>
          </div>
          <button onClick={openCreate} className="inline-flex items-center gap-2 bg-petrol-600 hover:bg-petrol-700 text-white text-sm font-medium px-4 py-2.5 rounded-lg">
            <Plus size={16} /> Add site manager
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
          <Search size={16} className="text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, username..." className="flex-1 text-sm outline-none" />
          <span className="text-sm text-slate-500">{filtered.length} people</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Manager</th>
                <th className="text-left px-4 py-3">Contact</th>
                <th className="text-left px-4 py-3">Assigned sites</th>
                <th className="text-left px-4 py-3">Login</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No site managers yet.</td></tr>
              ) : filtered.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {row.photo ? (
                        <img src={resolveFileUrl(row.photo)} alt="" className="w-9 h-9 rounded-full object-cover border border-slate-200" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-petrol-50 text-petrol-700 flex items-center justify-center text-xs font-semibold">
                          {(row.name || '?').slice(0, 1)}
                        </div>
                      )}
                      <div>
                        <div className="font-medium text-slate-800">{row.name}</div>
                        <div className="text-xs text-slate-400">{row.code}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div>{row.phone || '—'}</div>
                    <div className="text-xs text-slate-400">{row.email || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {(row.assignments || []).map((a) => a.project?.name || `Project ${a.projectId}`).join(', ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{row.portalUsername || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${row.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {row.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openEdit(row)} className="inline-flex items-center gap-1 text-slate-600 hover:text-petrol-700 mr-3"><Pencil size={14} /> Edit</button>
                    <button onClick={() => toggleStatus(row)} className="inline-flex items-center gap-1 text-slate-600 hover:text-petrol-700">
                      {row.status === 'active' ? <><Ban size={14} /> Deactivate</> : <><CheckCircle2 size={14} /> Activate</>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} title={editing ? 'Edit site manager' : 'Add site manager'} onClose={() => setOpen(false)}>
        <form onSubmit={save} className="p-4 space-y-4 overflow-y-auto">
          {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelCls}>Name</label>
              <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>NID</label>
              <input className={inputCls} value={form.nid} onChange={(e) => setForm({ ...form, nid: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Joining date</label>
              <input type="date" className={inputCls} value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Address</label>
              <textarea className={inputCls} rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Emergency contact name</label>
              <input className={inputCls} value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Emergency contact phone</label>
              <input className={inputCls} value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Login username</label>
              <input className={inputCls} value={form.portalUsername} onChange={(e) => setForm({ ...form, portalUsername: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>{editing ? 'New password (optional)' : 'Password'}</label>
              <input type="password" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Photo</label>
              <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} className="text-sm" />
            </div>
          </div>

          <div>
            <div className={labelCls}>Assigned projects / sites</div>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
              {(lookups.projects || []).map((project) => {
                const assigned = form.assignments.find((a) => Number(a.projectId) === Number(project.id));
                const sites = (lookups.sites || []).filter((s) => Number(s.projectId) === Number(project.id));
                return (
                  <div key={project.id} className="px-3 py-2">
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={Boolean(assigned)} onChange={() => toggleProject(project.id)} />
                      {project.name}
                    </label>
                    {assigned && sites.length > 0 && (
                      <select className={`${inputCls} mt-2`} value={assigned.siteId || ''} onChange={(e) => setProjectSite(project.id, e.target.value)}>
                        <option value="">All sites on this project</option>
                        {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-petrol-600 text-white text-sm font-medium disabled:opacity-60">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
