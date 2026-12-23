import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import {
  getFlats, getNextFlatCode, createFlat, updateFlat, deleteFlat,
  bulkGenerateFlats, cloneFlatToFloors,
} from '../api/flat';
import { getProjects } from '../api/project';
import {
  ConfirmDialog, EmptyState, ErrorBanner, Field, PageHeader, PageShell,
  StickyFormBar, Toast, btnOutline, btnPrimary, cardClass, inputClass, listOf, useToast,
} from '../components/inventory/AdjustmentKit';
import {
  FlatLandTabs, customerName, eid, formatBdt, num, projectName, unitNo, unitType,
} from '../components/inventory/FlatLandKit';
import {
  inferFlatStructure, parseBlocks, planBuildingUnits, planLandPlots,
  plotSizeLabel, statusStyle,
} from '../utils/flatInventory';

const STATUS_OPTIONS = ['Available', 'Booked', 'Sold', 'Hold'];
const TYPE_OPTIONS = ['Flat', 'Land'];

const EMPTY_FORM = {
  project: '', unit: 'Flat', flatLandNo: '', size: '', price: '',
  bedroom: '', bathroom: '', drawing: '', dining: '',
  kitchen: '', balcony: '', parking: '', parkingCost: '',
  utilityCharge: '', basement: '', facing: '', amenities: '',
  status: 'Available', customer: '',
  block: 'A', floorNumber: '', unitPosition: '', roadNo: '',
  plotSize: '', plotSizeUnit: 'Katha', isCorner: false,
};

function asList(data) {
  return Array.isArray(data) ? data : listOf(data?.data || data);
}

function withStructure(flat) {
  const inferred = inferFlatStructure(flat);
  return {
    ...flat,
    block: flat.block || inferred.block,
    floorNumber: flat.floorNumber || inferred.floorNumber,
    unitPosition: flat.unitPosition || inferred.unitPosition,
    roadNo: flat.roadNo || inferred.roadNo,
  };
}

function blockLabel(block, isLand) {
  const raw = String(block || (isLand ? 'Block A' : 'A'));
  if (isLand) return /^block\s+/i.test(raw) ? raw : `Block ${raw.replace(/^block\s+/i, '')}`;
  return /^block\s+/i.test(raw) ? raw : `Block ${raw}`;
}

export default function Flat() {
  const navigate = useNavigate();
  const [flats, setFlats] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useToast();

  const [projectId, setProjectId] = useState('');
  const [block, setBlock] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('board');
  const [selectedId, setSelectedId] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);

  const [setupForm, setSetupForm] = useState({
    flatLandNo: '', size: '', bedroom: '', bathroom: '', balcony: '',
    facing: '', price: '', parkingCost: '', utilityCharge: '',
    block: 'A', floorNumber: '1', unitPosition: '1',
  });
  const [bulk, setBulk] = useState({
    block: 'A', floorsFrom: '1', floorsTo: '5', flatsPerFloor: '1',
    numberingFormat: '{Block}-{Floor}0{Unit}', size: '', rate: '',
    road: '1', startNumber: '101', count: '10', plotSize: '', plotSizeUnit: 'Katha',
  });
  const [busyAction, setBusyAction] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fData, pData] = await Promise.all([getFlats(), getProjects()]);
      const nextFlats = asList(fData).map(withStructure);
      const nextProjects = asList(pData);
      setFlats(nextFlats);
      setProjects(nextProjects);
      setProjectId((current) => current || (nextProjects[0] ? String(eid(nextProjects[0])) : ''));
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not load units.');
      setFlats([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selectedProject = projects.find((p) => String(eid(p)) === String(projectId)) || null;
  const isLand = selectedProject?.category === 'Land'
    || flats.some((f) => String(f.projectId) === String(projectId) && unitType(f) === 'Land');

  const projectFlats = useMemo(
    () => flats.filter((f) => !projectId || String(f.projectId || eid(f.project)) === String(projectId)),
    [flats, projectId],
  );

  const blocks = useMemo(() => {
    const set = new Set(projectFlats.map((f) => f.block).filter(Boolean));
    if (!set.size) parseBlocks(selectedProject?.blocks, isLand ? 'Block A' : 'A').forEach((b) => set.add(b));
    return [...set].sort((a, b) => String(a).localeCompare(String(b)));
  }, [projectFlats, selectedProject, isLand]);

  useEffect(() => {
    if (!blocks.length) return;
    if (!block || !blocks.includes(block)) setBlock(blocks[0]);
  }, [blocks, block]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectFlats.filter((f) => {
      if (block && String(f.block) !== String(block)) return false;
      if (floorFilter) {
        const level = isLand ? f.roadNo : f.floorNumber;
        if (String(level) !== String(floorFilter)) return false;
      }
      if (statusFilter && f.status !== statusFilter) return false;
      if (!q) return true;
      return [f.flatLandNo, f.code, f.soldTo, f.facing].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    }).sort((a, b) => String(a.flatLandNo || '').localeCompare(String(b.flatLandNo || ''), undefined, { numeric: true }));
  }, [projectFlats, block, floorFilter, statusFilter, search, isLand]);

  const selected = visible.find((f) => String(eid(f)) === String(selectedId))
    || projectFlats.find((f) => String(eid(f)) === String(selectedId))
    || null;

  const counts = useMemo(() => {
    const rows = projectFlats.filter((f) => !block || String(f.block) === String(block));
    return {
      sold: rows.filter((f) => f.status === 'Sold').length,
      booked: rows.filter((f) => f.status === 'Booked').length,
      available: rows.filter((f) => f.status === 'Available').length,
      hold: rows.filter((f) => f.status === 'Hold').length,
      total: rows.length,
    };
  }, [projectFlats, block]);

  const projectCounts = useMemo(() => ({
    sold: projectFlats.filter((f) => f.status === 'Sold').length,
    booked: projectFlats.filter((f) => f.status === 'Booked').length,
    available: projectFlats.filter((f) => f.status === 'Available').length,
    total: projectFlats.length,
  }), [projectFlats]);

  const floors = useMemo(() => {
    const nums = [...new Set(projectFlats.filter((f) => !block || f.block === block).map((f) => (isLand ? f.roadNo : f.floorNumber)).filter(Boolean))];
    return nums.sort((a, b) => b - a);
  }, [projectFlats, block, isLand]);

  const unitCols = useMemo(() => {
    const nums = [...new Set(visible.map((f) => f.unitPosition).filter(Boolean))];
    return nums.sort((a, b) => a - b);
  }, [visible]);

  const grid = useMemo(() => {
    const map = new Map();
    visible.forEach((f) => {
      const row = isLand ? f.roadNo : f.floorNumber;
      map.set(`${row}:${f.unitPosition}`, f);
    });
    return map;
  }, [visible, isLand]);

  const bulkPreview = useMemo(() => {
    if (isLand) {
      return planLandPlots({
        totalPlots: bulk.count,
        startNumber: bulk.startNumber,
        roads: 1,
        road: bulk.road,
      });
    }
    return planBuildingUnits({
      floors: bulk.floorsTo,
      parking: 'None',
      unitsPerFloor: bulk.flatsPerFloor,
      blocks: bulk.block,
      numberingFormat: bulk.numberingFormat,
    }).filter((u) => u.floorNumber >= Number(bulk.floorsFrom || 1) && u.floorNumber <= Number(bulk.floorsTo || 1));
  }, [bulk, isLand]);

  function updateField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function openAdd() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      project: projectId || '',
      unit: isLand ? 'Land' : 'Flat',
      block: block || (isLand ? 'Block A' : 'A'),
    });
    setFormError('');
    setCode('');
    setFormOpen(true);
    try {
      const res = await getNextFlatCode();
      setCode(res?.code || res || '');
    } catch { /* optional */ }
  }

  function openEdit(flat) {
    setEditingId(eid(flat));
    setForm({
      ...EMPTY_FORM,
      project: String(flat.projectId || eid(flat.project) || ''),
      unit: TYPE_OPTIONS.includes(unitType(flat)) ? unitType(flat) : (flat.unit || 'Flat'),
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
      block: flat.block || '',
      floorNumber: flat.floorNumber ?? '',
      unitPosition: flat.unitPosition ?? '',
      roadNo: flat.roadNo ?? '',
      plotSize: flat.plotSize ?? '',
      plotSizeUnit: flat.plotSizeUnit || 'Katha',
      isCorner: Boolean(flat.isCorner),
    });
    setCode(flat.code || '');
    setFormError('');
    setFormOpen(true);
    setSetupForm({
      flatLandNo: flat.flatLandNo || '',
      size: flat.size ?? '',
      bedroom: flat.bedroom ?? '',
      bathroom: flat.bathroom ?? '',
      balcony: flat.balcony || '',
      facing: flat.facing || '',
      price: flat.price ?? '',
      parkingCost: flat.parkingCost ?? '',
      utilityCharge: flat.utilityCharge ?? '',
      block: flat.block || 'A',
      floorNumber: flat.floorNumber || '1',
      unitPosition: flat.unitPosition || '1',
    });
  }

  async function handleSubmit(e) {
    e?.preventDefault();
    if (!form.project || !form.flatLandNo.trim()) {
      setFormError('Project and unit number are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        size: num(form.size || form.plotSize),
        price: num(form.price),
        bedroom: num(form.bedroom),
        bathroom: num(form.bathroom),
        parkingCost: num(form.parkingCost),
        utilityCharge: num(form.utilityCharge),
        plotSize: form.plotSize === '' ? null : num(form.plotSize),
        isCorner: Boolean(form.isCorner),
      };
      if (code) payload.code = code;
      if (editingId) await updateFlat(editingId, payload);
      else await createFlat(payload);
      setToast({ type: 'ok', message: editingId ? 'Unit updated.' : 'Unit added.' });
      setFormOpen(false);
      load();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Could not save this unit.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleHold(flat) {
    const next = flat.status === 'Hold' ? 'Available' : 'Hold';
    try {
      await updateFlat(eid(flat), { status: next, project: flat.projectId });
      setToast({ type: 'ok', message: next === 'Hold' ? 'Unit placed on hold.' : 'Hold released.' });
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not update hold.' });
    }
  }

  async function saveSetup() {
    if (!selected) return;
    setBusyAction('save');
    try {
      await updateFlat(eid(selected), {
        project: selected.projectId,
        ...setupForm,
        size: num(setupForm.size),
        price: num(setupForm.price),
        bedroom: num(setupForm.bedroom),
        bathroom: num(setupForm.bathroom),
        parkingCost: num(setupForm.parkingCost),
        utilityCharge: num(setupForm.utilityCharge),
      });
      setToast({ type: 'ok', message: 'Flat saved.' });
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not save.' });
    } finally {
      setBusyAction('');
    }
  }

  async function cloneSelected() {
    if (!selected) return;
    setBusyAction('clone');
    try {
      const res = await cloneFlatToFloors(eid(selected));
      setToast({ type: 'ok', message: `Cloned specs to ${res.updated || 0} flats on this unit position.` });
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not clone.' });
    } finally {
      setBusyAction('');
    }
  }

  async function generateBulk() {
    if (!projectId) return;
    setBusyAction('bulk');
    try {
      const payload = isLand
        ? {
          projectId,
          kind: 'Land',
          block: bulk.block || block || 'Block A',
          road: bulk.road,
          startNumber: bulk.startNumber,
          count: bulk.count,
          plotSize: bulk.plotSize,
          plotSizeUnit: bulk.plotSizeUnit,
          rate: bulk.rate,
        }
        : {
          projectId,
          kind: 'Flat',
          block: bulk.block || block || 'A',
          floorsFrom: bulk.floorsFrom,
          floorsTo: bulk.floorsTo,
          flatsPerFloor: bulk.flatsPerFloor,
          numberingFormat: bulk.numberingFormat,
          size: bulk.size,
          rate: bulk.rate,
        };
      const res = await bulkGenerateFlats(payload);
      setToast({ type: 'ok', message: `Created ${res.created || 0}. Skipped ${res.skipped || 0} existing numbers.` });
      load();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not generate.' });
    } finally {
      setBusyAction('');
    }
  }

  function openEditKeepBoard(flat) {
    setSetupForm({
      flatLandNo: flat.flatLandNo || '',
      size: flat.size ?? '',
      bedroom: flat.bedroom ?? '',
      bathroom: flat.bathroom ?? '',
      balcony: flat.balcony || '',
      facing: flat.facing || '',
      price: flat.price ?? '',
      parkingCost: flat.parkingCost ?? '',
      utilityCharge: flat.utilityCharge ?? '',
      block: flat.block || 'A',
      floorNumber: flat.floorNumber || '1',
      unitPosition: flat.unitPosition || '1',
    });
  }

  const sellPath = selected
    ? `/inventory-module/flat-sale/add?projectId=${selected.projectId || projectId}&flatId=${eid(selected)}`
    : '/inventory-module/flat-sale/add';

  if (formOpen) {
    const subtotal = num(form.price) * num(form.size || form.plotSize);
    const grandTotal = subtotal + num(form.parkingCost) + num(form.utilityCharge);
    return (
      <PageShell>
        <PageHeader
          crumbs={[{ label: 'Sell', to: '/inventory-module/flat' }, { label: editingId ? 'Edit unit' : 'Add flats / plots' }]}
          title={editingId ? 'Edit unit' : 'Add flats / plots'}
        >
          <FlatLandTabs />
        </PageHeader>
        <form onSubmit={handleSubmit} className={`${cardClass} space-y-4 p-5`}>
          {formError ? <ErrorBanner message={formError} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Project" required>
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
            <Field label="Status">
              <select value={form.status} onChange={(e) => updateField('status', e.target.value)} className={inputClass}>
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label={form.unit === 'Land' ? 'Plot no.' : 'Flat no.'} required>
              <input value={form.flatLandNo} onChange={(e) => updateField('flatLandNo', e.target.value)} className={inputClass} />
            </Field>
            <Field label={form.unit === 'Land' ? 'Sector / Block' : 'Block'}>
              <input value={form.block} onChange={(e) => updateField('block', e.target.value)} className={inputClass} />
            </Field>
            {form.unit === 'Land' ? (
              <Field label="Road no.">
                <input value={form.roadNo} onChange={(e) => updateField('roadNo', e.target.value)} className={inputClass} />
              </Field>
            ) : (
              <Field label="Floor">
                <input value={form.floorNumber} onChange={(e) => updateField('floorNumber', e.target.value)} className={inputClass} />
              </Field>
            )}
            <Field label="Unit position">
              <input value={form.unitPosition} onChange={(e) => updateField('unitPosition', e.target.value)} className={inputClass} />
            </Field>
            <Field label="Size">
              <input type="number" value={form.size} onChange={(e) => updateField('size', e.target.value)} className={inputClass} />
            </Field>
            {form.unit === 'Land' ? (
              <>
                <Field label="Plot size unit">
                  <select value={form.plotSizeUnit} onChange={(e) => updateField('plotSizeUnit', e.target.value)} className={inputClass}>
                    <option>Katha</option><option>Decimal</option><option>Sqft</option>
                  </select>
                </Field>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={Boolean(form.isCorner)} onChange={(e) => updateField('isCorner', e.target.checked)} />
                  Corner plot
                </label>
              </>
            ) : (
              <>
                <Field label="Bedrooms"><input type="number" value={form.bedroom} onChange={(e) => updateField('bedroom', e.target.value)} className={inputClass} /></Field>
                <Field label="Bathrooms"><input type="number" value={form.bathroom} onChange={(e) => updateField('bathroom', e.target.value)} className={inputClass} /></Field>
                <Field label="Balcony"><input value={form.balcony} onChange={(e) => updateField('balcony', e.target.value)} className={inputClass} /></Field>
              </>
            )}
            <Field label="Facing"><input value={form.facing} onChange={(e) => updateField('facing', e.target.value)} className={inputClass} /></Field>
            <Field label="Rate"><input type="number" value={form.price} onChange={(e) => updateField('price', e.target.value)} className={inputClass} /></Field>
            <Field label="Parking charge"><input type="number" value={form.parkingCost} onChange={(e) => updateField('parkingCost', e.target.value)} className={inputClass} /></Field>
            <Field label="Utility charge"><input type="number" value={form.utilityCharge} onChange={(e) => updateField('utilityCharge', e.target.value)} className={inputClass} /></Field>
          </div>
          <p className="text-sm text-slate-600">Total {formatBdt(grandTotal)}</p>
          <StickyFormBar summary={<>Total <span className="font-semibold">{formatBdt(grandTotal)}</span></>}>
            <button type="button" className={btnOutline} onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </StickyFormBar>
        </form>
        <Toast toast={toast} onClose={() => setToast(null)} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Sell' }, { label: 'Flats & plots' }]}
        title="Flat & Land Structure & Availability Board"
        subtitle="Each project is shown as blocks and floors. Flats are created in bulk and shown in a colour-coded board."
      >
        <FlatLandTabs />
        <button type="button" onClick={openAdd} className={btnPrimary}>
          <Plus className="size-4" /> Add Flats / Plots
        </button>
      </PageHeader>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <div className={`${cardClass} p-4`}>
        <div className="grid gap-2 sm:grid-cols-4">
          {[
            { label: 'Project', value: selectedProject?.name || 'Choose a project' },
            { label: isLand ? 'Sector / Block' : 'Block', value: block ? blockLabel(block, isLand) : '—' },
            { label: isLand ? 'Road' : 'Floor', value: floorFilter ? (isLand ? `Road ${floorFilter}` : `Floor ${floorFilter}`) : (isLand ? 'All roads' : 'All floors') },
            { label: isLand ? 'Plot' : 'Flat', value: selected ? unitNo(selected) : 'Select a unit' },
          ].map((step, i, arr) => (
            <div key={step.label} className="relative">
              <div className={`rounded-xl px-4 py-3 text-white ${['bg-blue-600', 'bg-emerald-600', 'bg-orange-500', 'bg-teal-700'][i]}`}>
                <p className="text-[11px] uppercase tracking-wide opacity-80">{step.label}</p>
                <p className="truncate text-sm font-semibold">{step.value}</p>
              </div>
              {i < arr.length - 1 ? <span className="pointer-events-none absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 text-lg font-bold text-slate-700 sm:block">→</span> : null}
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select value={projectId} onChange={(e) => { setProjectId(e.target.value); setSelectedId(''); setFloorFilter(''); }} className={`${inputClass} max-w-xs`}>
            <option value="">All projects</option>
            {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
          </select>
          <div className="flex flex-wrap gap-1">
            {blocks.map((b) => (
              <button key={b} type="button" onClick={() => setBlock(b)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${block === b ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-slate-600'}`}>
                {blockLabel(b, isLand)}
              </button>
            ))}
          </div>
          <select value={floorFilter} onChange={(e) => setFloorFilter(e.target.value)} className={`${inputClass} max-w-[160px]`}>
            <option value="">{isLand ? 'All roads' : 'All floors'}</option>
            {floors.slice().reverse().map((n) => <option key={n} value={n}>{isLand ? `Road ${n}` : `Floor ${n}`}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputClass} max-w-[150px]`}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search unit…" className={`${inputClass} pl-9`} />
          </div>
          <div className="ml-auto inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
            {[
              ['board', 'Availability Board'],
              ['setup', 'Setup & Bulk Generate'],
              ['table', 'Table List'],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setView(id)} className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${view === id ? 'bg-[#0d5965] text-[#fddb91]' : 'text-slate-600'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className={`${cardClass} p-8 text-sm text-slate-500`}>Loading inventory…</div>
      ) : !projectFlats.length ? (
        <div className={cardClass}>
          <EmptyState title="No flats or plots yet" text="Create a project with floors or plots, or add units here." actionLabel="Add Flats / Plots" onAction={openAdd} />
        </div>
      ) : view === 'table' ? (
        <div className={`${cardClass} overflow-hidden`}>
          <table className="min-w-full text-sm">
            <thead className="bg-[#0d5965]">
              <tr>
                {['No.', 'Block', isLand ? 'Road' : 'Floor', 'Size', 'Total', 'Buyer', 'Status', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-[#fddb91]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => (
                <tr key={eid(f)} className="border-t border-stone-100 hover:bg-stone-50">
                  <td className="px-4 py-3 font-medium">{unitNo(f)}</td>
                  <td className="px-4 py-3">{blockLabel(f.block, isLand)}</td>
                  <td className="px-4 py-3">{isLand ? (f.roadNo || '—') : (f.floorNumber || '—')}</td>
                  <td className="px-4 py-3">{isLand ? plotSizeLabel(f) : (f.size ? `${f.size} sft` : '—')}</td>
                  <td className="px-4 py-3">{formatBdt(f.grandTotal)}</td>
                  <td className="px-4 py-3">{f.soldTo || f.sale?.customerName || '—'}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusStyle(f.status).pill}`}>{f.status}</span></td>
                  <td className="px-4 py-3">
                    <button type="button" className="text-xs font-semibold text-[#0d5965]" onClick={() => { setSelectedId(eid(f)); setView('board'); }}>Open</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === 'setup' ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <section className={`${cardClass} p-4`}>
            <h2 className="text-sm font-semibold text-slate-800">Project structure</h2>
            <p className="mt-1 text-xs text-slate-500">{selectedProject?.name}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {blocks.map((b) => (
                <li key={b}>
                  <p className="font-semibold text-slate-700">{blockLabel(b, isLand)}</p>
                  <ul className="ml-3 mt-1 space-y-1 text-slate-600">
                    {[...new Set(projectFlats.filter((f) => f.block === b).map((f) => (isLand ? f.roadNo : f.floorNumber)))].sort((a, c) => a - c).map((n) => (
                      <li key={n}>
                        {(() => {
                          const count = projectFlats.filter((f) => f.block === b && (isLand ? f.roadNo : f.floorNumber) === n).length;
                          const noun = isLand ? (count === 1 ? 'plot' : 'plots') : (count === 1 ? 'flat' : 'flats');
                          return `${isLand ? `Road ${n}` : `Floor ${n}`} — ${count} ${noun}`;
                        })()}
                      </li>
                    ))}
                    {!isLand ? <li className="text-slate-400">Common / Parking</li> : null}
                  </ul>
                </li>
              ))}
            </ul>
          </section>

          <section className={`${cardClass} p-4`}>
            <h2 className="text-sm font-semibold text-slate-800">{isLand ? 'Add / Edit plot' : 'Add / Edit flat'}</h2>
            {selected ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Number"><input className={inputClass} value={setupForm.flatLandNo} onChange={(e) => setSetupForm((s) => ({ ...s, flatLandNo: e.target.value }))} /></Field>
                <Field label="Size"><input className={inputClass} value={setupForm.size} onChange={(e) => setSetupForm((s) => ({ ...s, size: e.target.value }))} /></Field>
                {!isLand ? (
                  <>
                    <Field label="Bed"><input className={inputClass} value={setupForm.bedroom} onChange={(e) => setSetupForm((s) => ({ ...s, bedroom: e.target.value }))} /></Field>
                    <Field label="Bath"><input className={inputClass} value={setupForm.bathroom} onChange={(e) => setSetupForm((s) => ({ ...s, bathroom: e.target.value }))} /></Field>
                    <Field label="Balcony"><input className={inputClass} value={setupForm.balcony} onChange={(e) => setSetupForm((s) => ({ ...s, balcony: e.target.value }))} /></Field>
                  </>
                ) : null}
                <Field label="Facing"><input className={inputClass} value={setupForm.facing} onChange={(e) => setSetupForm((s) => ({ ...s, facing: e.target.value }))} /></Field>
                <Field label="Rate"><input className={inputClass} value={setupForm.price} onChange={(e) => setSetupForm((s) => ({ ...s, price: e.target.value }))} /></Field>
                <Field label="Parking"><input className={inputClass} value={setupForm.parkingCost} onChange={(e) => setSetupForm((s) => ({ ...s, parkingCost: e.target.value }))} /></Field>
                <Field label="Utility"><input className={inputClass} value={setupForm.utilityCharge} onChange={(e) => setSetupForm((s) => ({ ...s, utilityCharge: e.target.value }))} /></Field>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <button type="button" className={btnPrimary} disabled={busyAction === 'save'} onClick={saveSetup}>Save flat</button>
                  {!isLand ? <button type="button" className={btnOutline} disabled={busyAction === 'clone'} onClick={cloneSelected}>Clone to all floors</button> : null}
                </div>
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">Select a unit on the Availability Board first.</p>}
          </section>

          <section className={`${cardClass} p-4`}>
            <h2 className="text-sm font-semibold text-slate-800">{isLand ? 'Bulk generate plots' : 'Bulk generate flats'}</h2>
            <div className="mt-3 grid gap-3">
              <Field label={isLand ? 'Sector / Block' : 'Block'}><input className={inputClass} value={bulk.block} onChange={(e) => setBulk((s) => ({ ...s, block: e.target.value }))} /></Field>
              {isLand ? (
                <>
                  <Field label="Road"><input className={inputClass} value={bulk.road} onChange={(e) => setBulk((s) => ({ ...s, road: e.target.value }))} /></Field>
                  <Field label="Start number"><input className={inputClass} value={bulk.startNumber} onChange={(e) => setBulk((s) => ({ ...s, startNumber: e.target.value }))} /></Field>
                  <Field label="Number of plots"><input className={inputClass} value={bulk.count} onChange={(e) => setBulk((s) => ({ ...s, count: e.target.value }))} /></Field>
                  <Field label="Default size"><input className={inputClass} value={bulk.plotSize} onChange={(e) => setBulk((s) => ({ ...s, plotSize: e.target.value }))} /></Field>
                  <Field label="Size unit">
                    <select className={inputClass} value={bulk.plotSizeUnit} onChange={(e) => setBulk((s) => ({ ...s, plotSizeUnit: e.target.value }))}>
                      <option>Katha</option><option>Decimal</option><option>Sqft</option>
                    </select>
                  </Field>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Floors from"><input className={inputClass} value={bulk.floorsFrom} onChange={(e) => setBulk((s) => ({ ...s, floorsFrom: e.target.value }))} /></Field>
                    <Field label="Floors to"><input className={inputClass} value={bulk.floorsTo} onChange={(e) => setBulk((s) => ({ ...s, floorsTo: e.target.value }))} /></Field>
                  </div>
                  <Field label="Flats per floor"><input className={inputClass} value={bulk.flatsPerFloor} onChange={(e) => setBulk((s) => ({ ...s, flatsPerFloor: e.target.value }))} /></Field>
                  <Field label="Numbering format"><input className={inputClass} value={bulk.numberingFormat} onChange={(e) => setBulk((s) => ({ ...s, numberingFormat: e.target.value }))} /></Field>
                  <Field label="Default size"><input className={inputClass} value={bulk.size} onChange={(e) => setBulk((s) => ({ ...s, size: e.target.value }))} /></Field>
                </>
              )}
              <Field label="Default rate"><input className={inputClass} value={bulk.rate} onChange={(e) => setBulk((s) => ({ ...s, rate: e.target.value }))} /></Field>
              <p className="text-sm text-slate-600">{isLand ? 'Plots' : 'Flats'} to be created: <strong>{bulkPreview.length}</strong></p>
              <button type="button" className={btnPrimary} disabled={busyAction === 'bulk'} onClick={generateBulk}>
                {isLand ? 'Generate plots' : 'Generate flats'}
              </button>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className={`${cardClass} p-4`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">
                {blockLabel(block, isLand)} · {isLand ? 'Road × Plot' : 'Floor × Unit'}
              </h2>
              <p className="text-xs text-slate-500">
                Sold {counts.sold} · Booked {counts.booked} · Available {counts.available} · Hold {counts.hold}
              </p>
            </div>
            <div className="mb-3 flex flex-wrap gap-3 text-xs text-slate-600">
              {STATUS_OPTIONS.map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${statusStyle(s).dot}`} />{s}</span>
              ))}
            </div>
            {isLand ? (
              <div className="space-y-4">
                {(floorFilter ? floors.filter((n) => String(n) === String(floorFilter)) : floors).map((row) => (
                  <div key={row}>
                    <p className="mb-2 text-xs font-semibold text-slate-500">Road {row}</p>
                    <div className="flex flex-wrap gap-2">
                      {visible.filter((f) => String(f.roadNo) === String(row)).map((flat) => {
                        const style = statusStyle(flat.status);
                        const active = String(eid(flat)) === String(selectedId);
                        return (
                          <button
                            key={eid(flat)}
                            type="button"
                            onClick={() => { setSelectedId(eid(flat)); openEditKeepBoard(flat); }}
                            className={`flex h-16 min-w-[92px] flex-col items-center justify-center rounded-lg border px-3 text-xs font-semibold shadow-sm ${style.tile} ${active ? 'ring-2 ring-offset-2 ring-slate-800' : ''}`}
                          >
                            <span>{unitNo(flat)}</span>
                            <span className="text-[10px] font-medium opacity-90">{plotSizeLabel(flat)}</span>
                            {flat.isCorner ? <span className="text-[10px]">Corner</span> : null}
                            <span className="text-[10px] opacity-90">{formatBdt(flat.grandTotal)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-2">
                <thead>
                  <tr>
                    <th className="px-2 text-left text-[11px] uppercase text-slate-400">Floor</th>
                    {(unitCols.length ? unitCols : [1]).map((col) => (
                      <th key={col} className="px-2 text-center text-[11px] uppercase text-slate-400">Unit {col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(floorFilter ? floors.filter((n) => String(n) === String(floorFilter)) : floors).map((row) => (
                    <tr key={row}>
                      <td className="whitespace-nowrap px-2 text-xs font-semibold text-slate-500">F{row}</td>
                      {(unitCols.length ? unitCols : [1]).map((col) => {
                        const flat = grid.get(`${row}:${col}`);
                        if (!flat) return <td key={col} className="h-16 rounded-lg bg-stone-50" />;
                        const style = statusStyle(flat.status);
                        const active = String(eid(flat)) === String(selectedId);
                        return (
                          <td key={col}>
                            <button
                              type="button"
                              onClick={() => { setSelectedId(eid(flat)); openEditKeepBoard(flat); }}
                              className={`flex h-16 w-full min-w-[92px] flex-col items-center justify-center rounded-lg border text-xs font-semibold shadow-sm ${style.tile} ${active ? 'ring-2 ring-offset-2 ring-slate-800' : ''}`}
                            >
                              <span>{unitNo(flat)}</span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </section>

          <aside className="space-y-3">
            <section className={`${cardClass} p-4`}>
              {selected ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-lg font-semibold text-slate-900">{unitNo(selected)}</p>
                      <p className="text-xs text-slate-500">
                        {projectName(selected, projects)} · {blockLabel(selected.block, isLand)} · {isLand ? `Road ${selected.roadNo || '—'}` : `Floor ${selected.floorNumber || '—'}`} · Unit {selected.unitPosition || '—'}
                      </p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusStyle(selected.status).pill}`}>{selected.status}</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-[11px] uppercase text-slate-400">Size</dt><dd>{isLand ? plotSizeLabel(selected) : `${selected.size || '—'} sft`}</dd></div>
                    {!isLand ? <div><dt className="text-[11px] uppercase text-slate-400">Layout</dt><dd>{selected.bedroom || 0} Bed · {selected.bathroom || 0} Bath · {selected.balcony || 0} Balcony</dd></div> : null}
                    <div><dt className="text-[11px] uppercase text-slate-400">Facing</dt><dd>{selected.facing || '—'}{selected.isCorner ? ' · Corner' : ''}</dd></div>
                    <div><dt className="text-[11px] uppercase text-slate-400">Rate</dt><dd>{formatBdt(selected.price)}</dd></div>
                    <div><dt className="text-[11px] uppercase text-slate-400">{isLand ? 'Plot price' : 'Flat price'}</dt><dd>{formatBdt(num(selected.price) * num(selected.size))}</dd></div>
                    <div><dt className="text-[11px] uppercase text-slate-400">Car parking</dt><dd>{formatBdt(selected.parkingCost)}</dd></div>
                    <div><dt className="text-[11px] uppercase text-slate-400">Utility</dt><dd>{formatBdt(selected.utilityCharge)}</dd></div>
                    <div className="col-span-2"><dt className="text-[11px] uppercase text-slate-400">Total price</dt><dd className="text-base font-semibold text-[#0d5965]">{formatBdt(selected.grandTotal)}</dd></div>
                  </dl>
                  {(selected.status === 'Booked' || selected.status === 'Sold') ? (
                    <div className="rounded-xl bg-stone-50 p-3 text-sm">
                      <p><span className="text-slate-500">Sold to </span>{selected.soldTo || selected.sale?.customerName || customerName(selected.sale) || '—'}</p>
                      <p><span className="text-slate-500">Sale date </span>{selected.saleDate || selected.sale?.date || '—'}</p>
                      <p><span className="text-slate-500">Paid / Due </span>{formatBdt(selected.paid ?? selected.sale?.paid)} / {formatBdt(selected.due ?? selected.sale?.due)}</p>
                      {selected.sale?.id ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Link className="text-xs font-semibold text-[#0d5965]" to={`/inventory-module/flat-sale/add/${selected.sale.id}`}>View sale</Link>
                          <Link className="text-xs font-semibold text-[#0d5965]" to="/inventory-module/installment-report">Payment schedule</Link>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <button type="button" className={btnPrimary} onClick={() => navigate(sellPath)}>{isLand ? 'Sell this plot' : 'Sell this flat'}</button>
                      <button type="button" className={btnOutline} onClick={() => openEdit(selected)}>{isLand ? 'Edit plot' : 'Edit flat'}</button>
                      <button type="button" className={btnOutline} onClick={() => toggleHold(selected)}>{selected.status === 'Hold' ? 'Release' : 'Hold'}</button>
                    </div>
                  )}
                  <button type="button" className="text-xs text-rose-600" onClick={() => setPendingDelete(selected)}>Delete unit</button>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Click a {isLand ? 'plot' : 'flat'} to see size, price, buyer and sale actions.</p>
              )}
            </section>
            <section className={`${cardClass} p-4`}>
              <p className="text-[11px] uppercase tracking-wide text-slate-400">{blockLabel(block, isLand)} sold</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">{counts.sold} / {counts.total}</p>
              <p className="text-xs text-slate-500">{counts.booked} booked · {counts.available} available</p>
            </section>
            <section className={`${cardClass} p-4`}>
              <p className="text-[11px] uppercase tracking-wide text-slate-400">Project total sold</p>
              <p className="mt-1 text-2xl font-semibold text-blue-700">{projectCounts.sold} / {projectCounts.total}</p>
            </section>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        title="Remove this unit?"
        text={pendingDelete ? `${unitNo(pendingDelete)} will be removed from the inventory.` : ''}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          try {
            await deleteFlat(eid(pendingDelete));
            setPendingDelete(null);
            setSelectedId('');
            load();
          } catch (err) {
            setToast({ type: 'err', message: err.response?.data?.message || 'Could not delete.' });
          }
        }}
        onCancel={() => setPendingDelete(null)}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
