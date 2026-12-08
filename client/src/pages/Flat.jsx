import { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, RotateCcw, Search, Home, LandPlot, Wallet, CircleCheck, Package } from 'lucide-react';
import { getFlats, getNextFlatCode, createFlat, updateFlat, deleteFlat } from '../api/flat';
import { getFlatSales } from '../api/flatSale';
import { getProjects } from '../api/project';
import {
  ConfirmDialog, EmptyState, ErrorBanner, Field, KpiCard, PageHeader, PageShell,
  Pagination, RowActions, StickyFormBar, StepCard, TableSkeleton, Toast, ViewDrawer,
  btnOutline, btnPrimary, cardClass, inputClass, listOf, scrollToField, useToast,
} from '../components/inventory/AdjustmentKit';
import {
  Chip, FlatLandTabs, ProgressBar, StatusBadge, STATUS_TILE,
  customerName, eid, formatBdt, num, parseFloor, projectName, saleOf, unitNo, unitType,
} from '../components/inventory/FlatLandKit';

const STATUS_OPTIONS = ['Available', 'Booked', 'Sold'];
const TYPE_OPTIONS = ['Flat', 'Land'];

const EMPTY_FORM = {
  project: '', unit: 'Flat', flatLandNo: '', size: '', price: '',
  bedroom: '', bathroom: '', drawing: '', dining: '',
  kitchen: '', balcony: '', parking: '', parkingCost: '',
  utilityCharge: '', basement: '', facing: '', amenities: '',
  status: 'Available', customer: '',
};

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

export default function Flat() {
  const [flats, setFlats] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();

  const [filterProject, setFilterProject] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('grid');
  const [pageSize, setPageSize] = useState(24);
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [triedSave, setTriedSave] = useState(false);

  const [viewFlat, setViewFlat] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fData, pData, sData] = await Promise.all([
        getFlats(),
        getProjects(),
        getFlatSales().catch(() => []),
      ]);
      setFlats(asList(fData));
      setProjects(asList(pData));
      setSales(asList(sData));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not load units.');
      setFlats([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [filterProject, filterStatus, filterType, search, pageSize, view]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flats.filter((f) => {
      if (filterProject && String(f.projectId || eid(f.project)) !== String(filterProject)) return false;
      if (filterStatus && f.status !== filterStatus) return false;
      if (filterType && unitType(f) !== filterType) return false;
      if (!q) return true;
      return [f.flatLandNo, f.code, f.unit, f.customer, projectName(f, projects), f.facing, f.amenities]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [flats, filterProject, filterStatus, filterType, search, projects]);

  const kpis = useMemo(() => {
    const all = filtered;
    const avail = all.filter((f) => f.status === 'Available');
    const booked = all.filter((f) => f.status === 'Booked');
    const sold = all.filter((f) => f.status === 'Sold');
    const totalValue = all.reduce((s, f) => s + num(f.grandTotal), 0);
    const soldValue = [...booked, ...sold].reduce((s, f) => s + num(f.grandTotal), 0);
    return {
      total: all.length, available: avail.length, booked: booked.length, sold: sold.length, totalValue, soldValue,
    };
  }, [filtered]);

  const grouped = useMemo(() => {
    const map = new Map();
    filtered.forEach((f) => {
      const proj = projectName(f, projects) || 'No project';
      const floor = parseFloor(f);
      const key = floor ? `${proj}|||${floor}` : proj;
      if (!map.has(key)) map.set(key, { project: proj, floor, rows: [] });
      map.get(key).rows.push(f);
    });
    return [...map.values()].sort((a, b) => a.project.localeCompare(b.project) || String(a.floor || '').localeCompare(String(b.floor || '')));
  }, [filtered, projects]);

  const pagedGroups = useMemo(() => {
    const start = (page - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize);
    const ids = new Set(slice.map((f) => eid(f)));
    return grouped.map((g) => ({ ...g, rows: g.rows.filter((r) => ids.has(eid(r))) })).filter((g) => g.rows.length);
  }, [grouped, filtered, page, pageSize]);

  const hasFilters = Boolean(filterProject || filterStatus || filterType || search.trim());
  const subtotal = num(form.price) * num(form.size);
  const grandTotal = subtotal + num(form.parkingCost) + num(form.utilityCharge);

  function updateField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function saleFor(flat) {
    const id = eid(flat);
    return sales.find((s) => String(eid(s.Flat || s.flat) || s.flatId) === String(id)) || null;
  }

  async function openAdd() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError('');
    setTriedSave(false);
    setCode('');
    setFormOpen(true);
    try {
      const res = await getNextFlatCode();
      setCode(res?.code || res || '');
    } catch { /* optional */ }
  }

  function openEdit(flat) {
    const type = TYPE_OPTIONS.includes(unitType(flat)) ? unitType(flat) : (flat.unit || 'Flat');
    setEditingId(eid(flat));
    setForm({
      project: String(flat.projectId || eid(flat.project) || ''),
      unit: type,
      flatLandNo: flat.flatLandNo || '',
      size: flat.size ?? '',
      price: flat.price ?? '',
      bedroom: flat.bedroom ?? '',
      bathroom: flat.bathroom ?? '',
      drawing: flat.drawing || '',
      dining: flat.dining || '',
      kitchen: flat.kitchen || '',
      balcony: flat.balcony || '',
      parking: flat.parking || '',
      parkingCost: flat.parkingCost ?? '',
      utilityCharge: flat.utilityCharge ?? '',
      basement: flat.basement || '',
      facing: flat.facing || '',
      amenities: flat.amenities || '',
      status: flat.status || 'Available',
      customer: flat.customer || '',
    });
    setCode(flat.code || '');
    setFieldErrors({});
    setFormError('');
    setTriedSave(false);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError('');
    setTriedSave(false);
  }

  function validate() {
    const errs = {};
    if (!form.project) errs.project = 'Choose a project.';
    if (!form.status) errs.status = 'Choose a status.';
    if (!form.flatLandNo.trim()) errs.flatLandNo = 'Give this unit a number or plot name.';
    return errs;
  }

  async function handleSubmit(e) {
    e?.preventDefault();
    setTriedSave(true);
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      scrollToField(Object.keys(errs)[0]);
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        size: num(form.size),
        price: num(form.price),
        bedroom: num(form.bedroom),
        bathroom: num(form.bathroom),
        parkingCost: num(form.parkingCost),
        utilityCharge: num(form.utilityCharge),
        subtotal,
        grandTotal,
      };
      if (code) payload.code = code;
      if (editingId) await updateFlat(editingId, payload);
      else await createFlat(payload);
      setToast({ type: 'ok', message: editingId ? 'Unit updated.' : 'Unit added to the inventory.' });
      closeForm();
      load();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Could not save this unit.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteFlat(eid(pendingDelete));
      setToast({ type: 'ok', message: 'Unit removed.' });
      setPendingDelete(null);
      if (viewFlat && eid(viewFlat) === eid(pendingDelete)) setViewFlat(null);
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || err.message || 'Could not delete.' });
    } finally {
      setDeleting(false);
    }
  }

  const viewingSale = viewFlat ? saleFor(viewFlat) : null;
  const viewingSaleInfo = viewingSale ? saleOf(viewingSale) : null;

  if (formOpen) {
    return (
      <PageShell>
        <PageHeader
          crumbs={[
            { label: 'Home', to: '/dashboard' },
            { label: 'Flat/Land', to: '/inventory-module/flat' },
            { label: editingId ? 'Edit unit' : 'Add unit' },
          ]}
          title={editingId ? 'Edit unit' : 'Add a flat or land'}
          subtitle="Start with the project, then the unit details, then the price. The total updates as you type."
        >
          <FlatLandTabs />
        </PageHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {formError ? <ErrorBanner message={formError} /> : null}

          <StepCard step={1} title="Project and type" hint="What kind of unit is this, and which project does it belong to?" error={triedSave ? fieldErrors.project : undefined} name="project">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Project" required error={triedSave ? fieldErrors.project : undefined} name="project">
                <select value={form.project} onChange={(e) => updateField('project', e.target.value)} className={inputClass}>
                  <option value="">Select a project</option>
                  {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="Type">
                <select value={form.unit} onChange={(e) => updateField('unit', e.target.value)} className={inputClass}>
                  {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Status" required error={triedSave ? fieldErrors.status : undefined} name="status">
                <select value={form.status} onChange={(e) => updateField('status', e.target.value)} className={inputClass}>
                  {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            </div>
          </StepCard>

          <StepCard step={2} title="Unit details" hint="A clear number helps everyone find this unit later." error={triedSave ? fieldErrors.flatLandNo : undefined} name="flatLandNo">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={form.unit === 'Land' ? 'Plot / land no.' : 'Flat / unit no.'} required error={triedSave ? fieldErrors.flatLandNo : undefined} name="flatLandNo">
                <input value={form.flatLandNo} onChange={(e) => updateField('flatLandNo', e.target.value)} className={inputClass} placeholder={form.unit === 'Land' ? 'e.g. Plot 12' : 'e.g. A-4'} />
              </Field>
              <Field label={form.unit === 'Land' ? 'Size (katha or sqft)' : 'Size (sqft)'} hint="Used with the rate to work out the price.">
                <input type="number" min="0" step="any" value={form.size} onChange={(e) => updateField('size', e.target.value)} className={inputClass} />
              </Field>
              {form.unit !== 'Land' ? (
                <>
                  <Field label="Bedrooms">
                    <input type="number" min="0" value={form.bedroom} onChange={(e) => updateField('bedroom', e.target.value)} className={inputClass} />
                  </Field>
                  <Field label="Bathrooms">
                    <input type="number" min="0" value={form.bathroom} onChange={(e) => updateField('bathroom', e.target.value)} className={inputClass} />
                  </Field>
                </>
              ) : null}
              <Field label="Facing">
                <input value={form.facing} onChange={(e) => updateField('facing', e.target.value)} className={inputClass} placeholder="e.g. South" />
              </Field>
              <Field label="Kitchen">
                <input value={form.kitchen} onChange={(e) => updateField('kitchen', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Drawing">
                <input value={form.drawing} onChange={(e) => updateField('drawing', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Dining">
                <input value={form.dining} onChange={(e) => updateField('dining', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Balcony">
                <input value={form.balcony} onChange={(e) => updateField('balcony', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Parking space">
                <input value={form.parking} onChange={(e) => updateField('parking', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Basement / floor note">
                <input value={form.basement} onChange={(e) => updateField('basement', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Reserved for" hint="Optional name, if this unit is already spoken for.">
                <input value={form.customer} onChange={(e) => updateField('customer', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Amenities" className="sm:col-span-2">
                <input value={form.amenities} onChange={(e) => updateField('amenities', e.target.value)} className={inputClass} placeholder="e.g. Generator, community hall" />
              </Field>
            </div>
          </StepCard>

          <StepCard step={3} title="Pricing" hint="Rate × size, plus parking and utility, gives the grand total.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={form.unit === 'Land' ? 'Rate (per unit of size)' : 'Rate (per sqft)'}>
                <input type="number" min="0" step="any" value={form.price} onChange={(e) => updateField('price', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Parking cost">
                <input type="number" min="0" step="any" value={form.parkingCost} onChange={(e) => updateField('parkingCost', e.target.value)} className={inputClass} />
              </Field>
              <Field label="Utility charge">
                <input type="number" min="0" step="any" value={form.utilityCharge} onChange={(e) => updateField('utilityCharge', e.target.value)} className={inputClass} />
              </Field>
              <div className={`${cardClass} bg-[#f6f7f9] p-4`}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Subtotal</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-slate-800">{formatBdt(subtotal)}</p>
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Grand total</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#0d5965]">{formatBdt(grandTotal)}</p>
              </div>
            </div>
            {code ? <p className="mt-3 text-xs text-slate-400">Unit code {code}</p> : null}
          </StepCard>

          <StickyFormBar
            summary={<>Grand total <span className="font-semibold text-[#0d5965]">{formatBdt(grandTotal)}</span></>}
          >
            <button type="button" onClick={closeForm} className={btnOutline}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Saving…' : (editingId ? 'Save changes' : 'Save unit')}</button>
          </StickyFormBar>
        </form>
        <Toast toast={toast} onClose={() => setToast(null)} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Home', to: '/dashboard' },
          { label: 'Project', to: '/project-module/projects' },
          { label: 'Flat/Land' },
        ]}
        title="Flat and land inventory"
        subtitle="See every unit at a glance, filter by project or status, and add a new one when you are ready."
      >
        <FlatLandTabs />
        <button type="button" onClick={openAdd} className={btnPrimary}>
          <Plus className="size-4" /> Add a unit
        </button>
      </PageHeader>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard label="Total units" value={kpis.total} icon={Package} loading={loading} />
        <KpiCard label="Available" value={kpis.available} icon={CircleCheck} tone="lime" loading={loading} />
        <KpiCard label="Booked / sold" value={kpis.booked + kpis.sold} hint={`${kpis.booked} booked · ${kpis.sold} sold`} icon={Home} tone="amber" loading={loading} />
        <KpiCard label="Total value" value={formatBdt(kpis.totalValue)} icon={Wallet} loading={loading} />
        <KpiCard label="Sold value" value={formatBdt(kpis.soldValue)} hint="Booked and sold units" icon={LandPlot} tone="slate" loading={loading} />
      </div>

      <div className={`${cardClass} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={!filterType} onClick={() => setFilterType('')}>All types</Chip>
          {TYPE_OPTIONS.map((t) => (
            <Chip key={t} active={filterType === t} onClick={() => setFilterType(t)}>{t}</Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-stone-200" />
          <Chip active={!filterStatus} onClick={() => setFilterStatus('')}>All statuses</Chip>
          {STATUS_OPTIONS.map((s) => (
            <Chip key={s} active={filterStatus === s} onClick={() => setFilterStatus(s)}>{s}</Chip>
          ))}
          {projects.length > 0 && (
            <>
              <span className="mx-1 h-4 w-px bg-stone-200" />
              <Chip active={!filterProject} onClick={() => setFilterProject('')}>All projects</Chip>
              {projects.map((p) => (
                <Chip key={eid(p)} active={String(filterProject) === String(eid(p))} onClick={() => setFilterProject(eid(p))}>
                  {p.name}
                </Chip>
              ))}
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by number, project or customer…" className={`${inputClass} pl-9`} />
          </div>
          {hasFilters && (
            <button type="button" onClick={() => { setFilterProject(''); setFilterStatus(''); setFilterType(''); setSearch(''); }} className={btnOutline}>
              <RotateCcw className="size-4" /> Reset
            </button>
          )}
          <div className="ml-auto inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
            <button type="button" onClick={() => setView('grid')} className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${view === 'grid' ? 'bg-[#0d5965] text-[#fddb91]' : 'text-slate-600'}`}>
              <LayoutGrid className="size-3.5" /> Cards
            </button>
            <button type="button" onClick={() => setView('table')} className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${view === 'table' ? 'bg-[#0d5965] text-[#fddb91]' : 'text-slate-600'}`}>
              <List className="size-3.5" /> Table
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={cardClass}><TableSkeleton rows={6} /></div>
      ) : filtered.length === 0 ? (
        <div className={cardClass}>
          <EmptyState
            icon={Home}
            title={hasFilters ? 'No units match these filters' : 'No flats or land yet'}
            text={hasFilters ? 'Try a different project or status, or clear the filters.' : 'Add the first unit to start tracking availability, prices and sales.'}
            actionLabel={hasFilters ? undefined : 'Add a unit'}
            onAction={hasFilters ? undefined : openAdd}
            resetLabel="Clear filters"
            onReset={hasFilters ? () => { setFilterProject(''); setFilterStatus(''); setFilterType(''); setSearch(''); } : undefined}
          />
        </div>
      ) : view === 'grid' ? (
        <div className="space-y-6">
          {pagedGroups.map((g) => (
            <section key={`${g.project}-${g.floor || ''}`}>
              <h2 className="mb-3 text-sm font-semibold text-[#0d5965]">
                {g.project}{g.floor ? <span className="font-normal text-slate-500"> · {g.floor}</span> : null}
                <span className="ml-2 text-xs font-normal text-slate-400">{g.rows.length}</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {g.rows.map((f) => (
                  <button
                    key={eid(f)}
                    type="button"
                    onClick={() => setViewFlat(f)}
                    className={`${STATUS_TILE[f.status] || STATUS_TILE.Available} rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-semibold text-slate-900">{unitNo(f)}</p>
                        <p className="text-xs text-slate-500">{unitType(f)} · {projectName(f, projects)}</p>
                      </div>
                      <StatusBadge status={f.status} />
                    </div>
                    <p className="mt-3 text-lg font-bold tabular-nums text-[#0d5965]">{formatBdt(f.grandTotal)}</p>
                    <p className="text-xs text-slate-500">
                      {f.size ? `${f.size} ${unitType(f) === 'Land' ? 'units' : 'sqft'}` : 'No size'}
                      {f.bedroom ? ` · ${f.bedroom} bed` : ''}
                    </p>
                    <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <RowActions onView={() => setViewFlat(f)} onEdit={() => openEdit(f)} onDelete={() => setPendingDelete(f)} />
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={`${cardClass} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-[#0d5965] text-[#fddb91]">
                <tr>
                  {['No.', 'Project', 'Type', 'Size', 'Price', 'Grand total', 'Customer', 'Status', ''].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice((page - 1) * pageSize, page * pageSize).map((f) => (
                  <tr key={eid(f)} className="border-t border-stone-100 hover:bg-[#f6f7f9]">
                    <td className="px-4 py-3 font-medium text-slate-900">{unitNo(f)}</td>
                    <td className="px-4 py-3 text-slate-600">{projectName(f, projects)}</td>
                    <td className="px-4 py-3 text-slate-600">{unitType(f)}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{f.size || '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{formatBdt(f.price)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{formatBdt(f.grandTotal)}</td>
                    <td className="px-4 py-3 text-slate-600">{f.customer || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={f.status} /></td>
                    <td className="px-4 py-3"><RowActions onView={() => setViewFlat(f)} onEdit={() => openEdit(f)} onDelete={() => setPendingDelete(f)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={setPageSize} />
      )}

      <ViewDrawer
        open={!!viewFlat}
        title={viewFlat ? `${unitNo(viewFlat)} · ${unitType(viewFlat)}` : 'Unit'}
        onClose={() => setViewFlat(null)}
        footer={viewFlat ? (
          <div className="flex gap-2">
            <button type="button" className={btnOutline} onClick={() => { const f = viewFlat; setViewFlat(null); openEdit(f); }}>Edit unit</button>
            <button type="button" className={btnOutline} onClick={() => setPendingDelete(viewFlat)}>Delete</button>
          </div>
        ) : null}
      >
        {viewFlat && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <StatusBadge status={viewFlat.status} />
              <span className="text-xs text-slate-400">{viewFlat.code}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Project</dt><dd className="font-medium">{projectName(viewFlat, projects)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Number</dt><dd className="font-medium">{unitNo(viewFlat)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Size</dt><dd>{viewFlat.size || '—'}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Rate</dt><dd>{formatBdt(viewFlat.price)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Parking / utility</dt><dd>{formatBdt(viewFlat.parkingCost)} / {formatBdt(viewFlat.utilityCharge)}</dd></div>
              <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Grand total</dt><dd className="font-semibold text-[#0d5965]">{formatBdt(viewFlat.grandTotal)}</dd></div>
              {viewFlat.bedroom ? <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Beds / baths</dt><dd>{viewFlat.bedroom} / {viewFlat.bathroom || 0}</dd></div> : null}
              {viewFlat.facing ? <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Facing</dt><dd>{viewFlat.facing}</dd></div> : null}
              {viewFlat.customer ? <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-slate-400">Reserved for</dt><dd>{viewFlat.customer}</dd></div> : null}
              {viewFlat.amenities ? <div className="col-span-2"><dt className="text-[11px] uppercase tracking-wide text-slate-400">Amenities</dt><dd>{viewFlat.amenities}</dd></div> : null}
            </dl>
            <div className="border-t border-stone-100 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">Sale and installments</h3>
              {viewingSale ? (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-slate-600">
                    Sale {viewingSale.code || '—'} · {customerName(viewingSale)} · {viewingSale.status || 'Booked'}
                  </p>
                  <ProgressBar paid={viewingSale.paid} due={viewingSale.due} total={viewingSale.grandTotal} />
                  {viewingSaleInfo.installments.length > 0 ? (
                    <ul className="space-y-1 text-sm">
                      {viewingSaleInfo.installments.map((inst) => (
                        <li key={eid(inst) || inst.date} className="flex justify-between text-slate-600">
                          <span>{inst.date || '—'} · {inst.type || 'Installment'}</span>
                          <span className="tabular-nums">{formatBdt(inst.recovered || 0)} / {formatBdt(inst.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-xs text-slate-400">No installment schedule on this sale.</p>}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">This unit has no sale yet. You can book it from the Sales tab.</p>
              )}
            </div>
          </div>
        )}
      </ViewDrawer>

      <ConfirmDialog
        open={!!pendingDelete}
        title="Remove this unit?"
        text={pendingDelete ? `${unitNo(pendingDelete)} will be removed from the inventory.` : ''}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
