// New / edit project. One page, numbered sections. Land and building ask
// only what we need to track the money.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Building2, ChevronDown, Landmark } from 'lucide-react';
import api from '../api/axios';
import {
  planBuildingUnits,
  previewBuildingNote,
  previewLandNote,
  residentialFloorCount,
} from '../utils/flatInventory';
import {
  ErrorBanner,
  PageHeader,
  PageShell,
  btnOutline,
  btnPrimary,
  cardClass,
  inputClass,
} from '../components/inventory/AdjustmentKit';

const money = (v) => `\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

const EMPTY = {
  name: '',
  code: '',
  category: '',
  location: '',
  status: 'Active',
  areaValue: '',
  areaUnit: 'katha',
  sellerName: '',
  sellerId: '',
  purchasePrice: '',
  openingPaid: '',
  deedStatus: '',
  deedDate: '',
  dealNote: '',
  landSource: 'own_land',
  linkedLandId: '',
  landownerName: '',
  landownerId: '',
  floors: '',
  parkingNote: 'Ground floor',
  parkingSpaces: '',
  unitsPerFloor: '1',
  blocks: 'A',
  totalUnits: '',
  defaultFlatSize: '',
  defaultRate: '',
  defaultParkingCharge: '',
  defaultUtilityCharge: '',
  landownerShareUnits: '',
  sector: 'Block A',
  roads: '1',
  totalPlots: '',
  plotsPerRoad: '',
  defaultPlotSize: '',
  plotSizeUnit: 'Katha',
  budget: '',
  startDate: '',
  endDate: '',
};

function Section({ n, title, text, children }) {
  return (
    <section className={`${cardClass} p-5`}>
      <div className="mb-4 flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-semibold text-white">{n}</span>
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {text && <p className="mt-0.5 text-xs text-slate-500">{text}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export default function ProjectDealForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [installments, setInstallments] = useState([]);
  const [options, setOptions] = useState(null);
  const [more, setMore] = useState(false);
  const [recordOpening, setRecordOpening] = useState(false);
  const [debitAccountId, setDebitAccountId] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [deedFile, setDeedFile] = useState(null);
  const [existingDeed, setExistingDeed] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        if (isEdit) {
          const res = await api.get(`/projects/${id}/deal`);
          if (cancelled) return;
          const p = res.data.project || {};
          setForm({
            ...EMPTY,
            ...p,
            category: p.category === 'Land' ? 'Land' : 'Building',
            areaValue: p.areaValue ?? '',
            purchasePrice: p.purchasePrice ?? '',
            openingPaid: p.openingPaid || '',
            sellerId: p.sellerId || '',
            landownerId: p.landownerId || '',
            linkedLandId: p.linkedLandId || '',
            floors: p.floors ?? '',
            parkingNote: /basement/i.test(p.parkingNote || '') ? 'Basement' : (/none/i.test(p.parkingNote || '') || !p.parkingNote ? (p.parkingNote ? 'None' : 'Ground floor') : (/ground/i.test(p.parkingNote || '') ? 'Ground floor' : (p.parkingNote || 'Ground floor'))),
            parkingSpaces: p.parkingSpaces ?? '',
            unitsPerFloor: p.unitsPerFloor ?? '1',
            blocks: p.blocks || (p.category === 'Land' ? 'Block A' : 'A'),
            totalUnits: p.totalUnits ?? '',
            defaultFlatSize: p.defaultSize ?? '',
            defaultRate: p.defaultRate ?? '',
            defaultParkingCharge: p.defaultParkingCharge ?? '',
            defaultUtilityCharge: p.defaultUtilityCharge ?? '',
            landownerShareUnits: p.landownerShareUnits ?? '',
            sector: p.blocks || 'Block A',
            roads: p.roads ?? '1',
            totalPlots: p.totalPlots ?? '',
            defaultPlotSize: p.defaultSize ?? '',
            plotSizeUnit: p.plotSizeUnit || 'Katha',
            budget: p.budget ?? '',
            landSource: p.landSource === 'customer_land' ? 'customer_land' : 'own_land',
            areaUnit: p.areaUnit || 'katha',
          });
          setInstallments((res.data.installments || []).map((r) => ({
            id: r.id,
            dueDate: String(r.dueDate || '').slice(0, 10),
            amount: r.amount,
            remindDays: r.remindDays ?? 1,
            note: r.note || '',
            status: r.status,
            paidAmount: r.paidAmount,
          })));
          setOptions(res.data.options || null);
          setExistingDeed(p.deedFile || '');
          if (p.deedStatus || p.dealNote || p.deedFile) setMore(true);
          const sug = res.data.options?.suggested || {};
          setDebitAccountId(sug.landDebitId || '');
          setCreditAccountId(sug.cashId || '');
        } else {
          const res = await api.get('/projects/deal-options');
          if (cancelled) return;
          setOptions(res.data);
          setDebitAccountId(res.data.suggested?.landDebitId || '');
          setCreditAccountId(res.data.suggested?.cashId || '');
        }
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.message || 'Could not open this project.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [id, isEdit]);

  useEffect(() => {
    if (isEdit || !form.category) return;
    api.get('/projects/next-code', { params: { category: form.category } })
      .then((res) => setForm((f) => ({ ...f, code: f.code || res.data.code })))
      .catch(() => {});
  }, [form.category, isEdit]);

  const pending = useMemo(() => {
    const price = Number(form.purchasePrice) || 0;
    const paid = Number(form.openingPaid) || 0;
    return Math.max(0, price - paid);
  }, [form.purchasePrice, form.openingPaid]);

  const buildingPlan = useMemo(() => planBuildingUnits({
    floors: form.floors,
    parking: form.parkingNote,
    unitsPerFloor: form.unitsPerFloor || 1,
    blocks: form.blocks || 'A',
  }), [form.floors, form.parkingNote, form.unitsPerFloor, form.blocks]);

  useEffect(() => {
    if (form.category !== 'Building') return;
    const next = buildingPlan.length ? String(buildingPlan.length) : '';
    setForm((f) => (String(f.totalUnits || '') === next ? f : { ...f, totalUnits: next }));
  }, [form.category, buildingPlan.length]);

  const scheduled = installments.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const scheduleGap = Math.round((pending - scheduled) * 100) / 100;

  function addDate() {
    setInstallments((rows) => [...rows, { dueDate: '', amount: scheduleGap > 0 ? scheduleGap : '', remindDays: 1, note: '' }]);
  }

  async function payRow(row) {
    setError('');
    setSaving(true);
    try {
      await api.post(`/projects/${id}/installments/${row.id}/pay`, {
        debitAccountId: debitAccountId || null,
        creditAccountId: creditAccountId || null,
      });
      const res = await api.get(`/projects/${id}/deal`);
      setInstallments((res.data.installments || []).map((r) => ({
        id: r.id,
        dueDate: String(r.dueDate || '').slice(0, 10),
        amount: r.amount,
        remindDays: r.remindDays ?? 1,
        note: r.note || '',
        status: r.status,
        paidAmount: r.paidAmount,
      })));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record that payment.');
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Add a name.');
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      dealForm: true,
      name: form.name.trim(),
      location: form.location.trim(),
      budget: form.budget === '' ? null : Number(form.budget),
      installments: form.category === 'Land' ? installments : undefined,
      recordOpening: form.category === 'Land' && recordOpening,
      debitAccountId: debitAccountId || null,
      creditAccountId: creditAccountId || null,
      sellerId: form.sellerId || null,
      landownerId: form.landownerId || null,
      linkedLandId: form.linkedLandId || null,
      unitsPerFloor: form.unitsPerFloor || 1,
      blocks: form.category === 'Land' ? (form.sector || form.blocks || 'Block A') : (form.blocks || 'A'),
      defaultSize: form.category === 'Land' ? form.defaultPlotSize : form.defaultFlatSize,
      defaultFlatSize: form.defaultFlatSize,
      defaultPlotSize: form.defaultPlotSize,
      defaultRate: form.defaultRate,
      defaultParkingCharge: form.defaultParkingCharge,
      defaultUtilityCharge: form.defaultUtilityCharge,
      totalPlots: form.totalPlots || (Number(form.plotsPerRoad) > 0 ? Number(form.plotsPerRoad) * Number(form.roads || 1) : ''),
      roads: form.roads || 1,
      plotSizeUnit: form.plotSizeUnit,
    };
    try {
      let projectId = id;
      let accountingError = null;
      if (isEdit) {
        const res = await api.put(`/projects/${id}/deal`, payload);
        accountingError = res.data.accountingError;
      } else {
        const res = await api.post('/projects', payload);
        projectId = res.data.id;
        accountingError = res.data.accountingError;
      }
      if (deedFile && projectId) {
        const data = new FormData();
        data.append('file', deedFile);
        await api.post(`/projects/${projectId}/deed`, data);
      }
      if (accountingError) {
        setError(`Saved. The payment was not posted to Accounting: ${accountingError}`);
        if (!isEdit && projectId) navigate(`/project-module/projects/${projectId}/edit`, { replace: true });
        return;
      }
      navigate(`/project-module/projects/${projectId}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  const books = options?.books || [];
  const remind = options?.remindChoices || [];

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Project', to: '/project-module/projects' }, { label: 'Projects', to: '/project-module/projects' }, { label: isEdit ? 'Edit' : 'New' }]}
        title={isEdit ? 'Edit project' : 'New project'}
        subtitle="Land we buy, or a building on that land or on a customer’s land."
      />

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <div className={`${cardClass} p-6 text-sm text-slate-500`}>Loading…</div>
      ) : !form.category ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button type="button" onClick={() => set('category', 'Land')} className={`${cardClass} p-6 text-left hover:shadow-md`}>
            <Landmark className="size-6 text-amber-700" />
            <p className="mt-3 text-base font-semibold text-slate-900">Land</p>
            <p className="mt-1 text-sm text-slate-500">We buy land, pay the seller over one or more dates, and may sell it.</p>
          </button>
          <button type="button" onClick={() => set('category', 'Building')} className={`${cardClass} p-6 text-left hover:shadow-md`}>
            <Building2 className="size-6 text-petrol-700" />
            <p className="mt-3 text-base font-semibold text-slate-900">Building</p>
            <p className="mt-1 text-sm text-slate-500">We build on land we already bought, or on land the customer already owns.</p>
          </button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${form.category === 'Land' ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-petrol-50 text-petrol-700 ring-1 ring-petrol-100'}`}>
              {form.category}
            </span>
            {!isEdit && (
              <button type="button" className="text-xs font-medium text-petrol-700 hover:underline" onClick={() => set('category', '')}>
                Change
              </button>
            )}
            <span className="text-xs text-slate-400">{form.code}</span>
          </div>

          {form.category === 'Land' ? (
            <>
              <Section n="1" title="The land" text="Name, where it is, and how big it is.">
                <Field label="Name">
                  <input className={inputClass} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Bashundhara plot 12" required />
                </Field>
                <Field label="Location">
                  <input className={inputClass} value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="Bashundhara R/A" />
                </Field>
                <Field label="Area">
                  <input className={inputClass} inputMode="decimal" value={form.areaValue} onChange={(e) => set('areaValue', e.target.value)} placeholder="3" />
                </Field>
                <Field label="Unit">
                  <select className={inputClass} value={form.areaUnit} onChange={(e) => set('areaUnit', e.target.value)}>
                    {(options?.units || [{ value: 'katha', label: 'Katha' }, { value: 'decimal', label: 'Decimal' }, { value: 'acre', label: 'Acre' }, { value: 'sqft', label: 'Sq ft' }]).map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </Field>
              </Section>

              <Section n="2" title="The price" text="What we agreed to pay, and what we have already given the seller.">
                <Field label="Agreed price">
                  <input className={inputClass} inputMode="decimal" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} placeholder="5000000" />
                </Field>
                <Field label="Already paid" hint="Money given before these future dates.">
                  <input className={inputClass} inputMode="decimal" value={form.openingPaid} onChange={(e) => set('openingPaid', e.target.value)} placeholder="0" />
                </Field>
                <Field label="Seller’s name">
                  <input className={inputClass} value={form.sellerName} onChange={(e) => set('sellerName', e.target.value)} placeholder="Abdul Karim" />
                </Field>
                <Field label="Link a supplier" hint="Optional. Accounting → Contact, if they are already there.">
                  <select className={inputClass} value={form.sellerId} onChange={(e) => {
                    const sellerId = e.target.value;
                    const hit = (options?.sellers || []).find((s) => String(s.id) === sellerId);
                    setForm((f) => ({ ...f, sellerId, sellerName: hit?.name || f.sellerName }));
                  }}>
                    <option value="">Not linked</option>
                    {(options?.sellers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
                <div className="sm:col-span-2 rounded-xl bg-stone-50 px-4 py-3 text-sm text-slate-700">
                  Still to pay <strong className="tabular-nums">{money(pending)}</strong>
                  <span className="text-slate-500"> · agreed price minus already paid. This is not added to Total invested until it is paid.</span>
                </div>
                {Number(form.openingPaid) > 0 && (
                  <div className="sm:col-span-2 space-y-3 rounded-xl border border-stone-200 p-4">
                    <label className="flex items-start gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1" checked={recordOpening} onChange={(e) => setRecordOpening(e.target.checked)} />
                      <span>Record the {money(form.openingPaid)} already paid in Accounting now. Charge land, pay from cash or bank.</span>
                    </label>
                    {recordOpening && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="What we bought">
                          <select className={inputClass} value={debitAccountId} onChange={(e) => setDebitAccountId(e.target.value)}>
                            <option value="">Choose account</option>
                            {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        </Field>
                        <Field label="Paid from">
                          <select className={inputClass} value={creditAccountId} onChange={(e) => setCreditAccountId(e.target.value)}>
                            <option value="">Choose account</option>
                            {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        </Field>
                      </div>
                    )}
                  </div>
                )}
              </Section>

              <Section n="3" title="Plot structure" text="Optional. If you enter a plot count, Available plots are created on save and show under Flats & plots.">
                <Field label="Sector / Block">
                  <input className={inputClass} value={form.sector} onChange={(e) => set('sector', e.target.value)} placeholder="Block A" />
                </Field>
                <Field label="Roads / Rows">
                  <input className={inputClass} inputMode="numeric" value={form.roads} onChange={(e) => set('roads', e.target.value)} placeholder="1" />
                </Field>
                <Field label="Total plots">
                  <input className={inputClass} inputMode="numeric" value={form.totalPlots} onChange={(e) => set('totalPlots', e.target.value)} placeholder="10" />
                </Field>
                <Field label="Plots per road" hint="Used when Total plots is empty.">
                  <input className={inputClass} inputMode="numeric" value={form.plotsPerRoad} onChange={(e) => set('plotsPerRoad', e.target.value)} />
                </Field>
                <Field label="Default plot size">
                  <input className={inputClass} inputMode="decimal" value={form.defaultPlotSize} onChange={(e) => set('defaultPlotSize', e.target.value)} />
                </Field>
                <Field label="Size unit">
                  <select className={inputClass} value={form.plotSizeUnit} onChange={(e) => set('plotSizeUnit', e.target.value)}>
                    <option value="Katha">Katha</option>
                    <option value="Decimal">Decimal</option>
                    <option value="Sqft">Sqft</option>
                  </select>
                </Field>
                <Field label="Default rate">
                  <input className={inputClass} inputMode="decimal" value={form.defaultRate} onChange={(e) => set('defaultRate', e.target.value)} />
                </Field>
                {previewLandNote({
                  totalPlots: form.totalPlots || (Number(form.plotsPerRoad) > 0 ? Number(form.plotsPerRoad) * Number(form.roads || 1) : 0),
                  plotsPerRoad: form.plotsPerRoad,
                  roads: form.roads || 1,
                }) ? (
                  <p className="sm:col-span-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    {previewLandNote({
                      totalPlots: form.totalPlots || (Number(form.plotsPerRoad) > 0 ? Number(form.plotsPerRoad) * Number(form.roads || 1) : 0),
                      plotsPerRoad: form.plotsPerRoad,
                      roads: form.roads || 1,
                    })}
                    {isEdit ? ' Saving this edit does not recreate plots that already exist.' : ''}
                  </p>
                ) : null}
              </Section>

              <Section n="4" title="Dates we will pay the rest" text="Add one row per date. We remind you before the date and on the day. Marking a date paid posts it to Accounting.">
                <div className="sm:col-span-2 space-y-3">
                  {installments.map((row, index) => (
                    <div key={row.id || index} className="grid grid-cols-1 gap-2 rounded-xl border border-stone-200 p-3 sm:grid-cols-12">
                      <input className={`${inputClass} sm:col-span-3`} type="date" value={row.dueDate} disabled={row.status === 'paid'} onChange={(e) => setInstallments((list) => list.map((r, i) => i === index ? { ...r, dueDate: e.target.value } : r))} />
                      <input className={`${inputClass} sm:col-span-3`} inputMode="decimal" placeholder="Amount" value={row.amount} disabled={row.status === 'paid'} onChange={(e) => setInstallments((list) => list.map((r, i) => i === index ? { ...r, amount: e.target.value } : r))} />
                      <select className={`${inputClass} sm:col-span-4`} value={row.remindDays} disabled={row.status === 'paid'} onChange={(e) => setInstallments((list) => list.map((r, i) => i === index ? { ...r, remindDays: Number(e.target.value) } : r))}>
                        {(remind.length ? remind : [{ value: 1, label: '1 day before, and on the day' }]).map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2 sm:col-span-2">
                        {row.id && row.status !== 'paid' && (
                          <button type="button" className="text-xs font-semibold text-petrol-700" disabled={saving} onClick={() => payRow(row)}>
                            Mark paid
                          </button>
                        )}
                        <button type="button" className="text-xs font-medium text-rose-600" disabled={row.status === 'paid'} onClick={() => setInstallments((list) => list.filter((_, i) => i !== index))}>
                          {row.status === 'paid' ? `Paid ${money(row.paidAmount)}` : 'Remove'}
                        </button>
                      </div>
                    </div>
                  ))}
                  {installments.some((r) => r.id && r.status !== 'paid') && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="When you mark a date paid — charge to">
                        <select className={inputClass} value={debitAccountId} onChange={(e) => setDebitAccountId(e.target.value)}>
                          <option value="">Choose account</option>
                          {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </Field>
                      <Field label="Paid from">
                        <select className={inputClass} value={creditAccountId} onChange={(e) => setCreditAccountId(e.target.value)}>
                          <option value="">Choose account</option>
                          {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </Field>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" className={btnOutline} onClick={addDate}>Add a payment date</button>
                    <p className="text-xs text-slate-500">
                      Dates add up to {money(scheduled)}.
                      {scheduleGap > 0.5 ? ` ${money(scheduleGap)} is not on a date yet.` : ''}
                      {scheduleGap < -0.5 ? ' That is more than what is still to pay.' : ''}
                    </p>
                  </div>
                </div>
              </Section>
            </>
          ) : (
            <>
              <Section n="1" title="The building" text="A short name is enough to start.">
                <Field label="Name">
                  <input className={inputClass} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="M block" required />
                </Field>
                <Field label="Location">
                  <input className={inputClass} value={form.location} onChange={(e) => set('location', e.target.value)} />
                </Field>
                <Field label="Start date">
                  <input className={inputClass} type="date" value={String(form.startDate || '').slice(0, 10)} onChange={(e) => set('startDate', e.target.value)} />
                </Field>
                <Field label="Expected finish">
                  <input className={inputClass} type="date" value={String(form.endDate || '').slice(0, 10)} onChange={(e) => set('endDate', e.target.value)} />
                </Field>
              </Section>

              <Section n="2" title="Whose land" text="A building sits on land we bought, or on land the customer already owns.">
                <div className="sm:col-span-2 flex flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={() => set('landSource', 'own_land')} className={`flex-1 rounded-xl border px-4 py-3 text-left text-sm ${form.landSource === 'own_land' ? 'border-forest bg-petrol-50' : 'border-stone-200'}`}>
                    <span className="font-medium text-slate-900">Our land</span>
                    <span className="mt-0.5 block text-xs text-slate-500">Link a land project. Its cost shows on this building and is not counted twice.</span>
                  </button>
                  <button type="button" onClick={() => set('landSource', 'customer_land')} className={`flex-1 rounded-xl border px-4 py-3 text-left text-sm ${form.landSource === 'customer_land' ? 'border-forest bg-petrol-50' : 'border-stone-200'}`}>
                    <span className="font-medium text-slate-900">Customer’s land</span>
                    <span className="mt-0.5 block text-xs text-slate-500">We do not buy the land. There is no land purchase to record.</span>
                  </button>
                </div>
                {form.landSource === 'own_land' ? (
                  <Field label="Land project" className="sm:col-span-2">
                    <select className={inputClass} value={form.linkedLandId} onChange={(e) => set('linkedLandId', e.target.value)}>
                      <option value="">Choose land</option>
                      {(options?.lands || []).map((l) => (
                        <option key={l.id} value={l.id} disabled={Boolean(l.takenBy) && String(l.id) !== String(form.linkedLandId)}>
                          {l.code} · {l.name}{l.areaLabel ? ` · ${l.areaLabel}` : ''}{l.takenBy ? ` · used by ${l.takenBy}` : ''}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : (
                  <>
                    <Field label="Landowner’s name">
                      <input className={inputClass} value={form.landownerName} onChange={(e) => set('landownerName', e.target.value)} />
                    </Field>
                    <Field label="Link a contact" hint="Optional.">
                      <select className={inputClass} value={form.landownerId} onChange={(e) => {
                        const landownerId = e.target.value;
                        const hit = (options?.landowners || []).find((s) => String(s.id) === landownerId);
                        setForm((f) => ({ ...f, landownerId, landownerName: hit?.name || f.landownerName }));
                      }}>
                        <option value="">Not linked</option>
                        {(options?.landowners || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </Field>
                  </>
                )}
              </Section>

              <Section n="3" title="What we will build" text="Floors include parking. Ground-floor parking leaves the storeys above for flats, which are created as Available on save.">
                <Field label="Floors">
                  <input className={inputClass} inputMode="numeric" value={form.floors} onChange={(e) => set('floors', e.target.value)} placeholder="6" />
                </Field>
                <Field label="Parking">
                  <select className={inputClass} value={form.parkingNote || 'None'} onChange={(e) => set('parkingNote', e.target.value)}>
                    <option value="Ground floor">Ground floor</option>
                    <option value="Basement">Basement</option>
                    <option value="None">None</option>
                  </select>
                </Field>
                <Field label="Units per floor">
                  <input className={inputClass} inputMode="numeric" value={form.unitsPerFloor} onChange={(e) => set('unitsPerFloor', e.target.value)} placeholder="1" />
                </Field>
                <Field label="Blocks" hint="Comma-separated, for example A or A, B.">
                  <input className={inputClass} value={form.blocks} onChange={(e) => set('blocks', e.target.value)} placeholder="A" />
                </Field>
                <Field label="Parking spaces">
                  <input className={inputClass} inputMode="numeric" value={form.parkingSpaces} onChange={(e) => set('parkingSpaces', e.target.value)} />
                </Field>
                <Field label="Flats in total" hint={`${residentialFloorCount(form.floors, form.parkingNote) || 0} residential floor(s) × ${form.unitsPerFloor || 1} unit(s) × ${String(form.blocks || 'A').split(',').filter((s) => s.trim()).length || 1} block(s).`}>
                  <input className={inputClass} inputMode="numeric" value={form.totalUnits} readOnly />
                </Field>
                <Field label="Default flat size (sqft)">
                  <input className={inputClass} inputMode="decimal" value={form.defaultFlatSize} onChange={(e) => set('defaultFlatSize', e.target.value)} />
                </Field>
                <Field label="Default rate">
                  <input className={inputClass} inputMode="decimal" value={form.defaultRate} onChange={(e) => set('defaultRate', e.target.value)} />
                </Field>
                <Field label="Default parking charge">
                  <input className={inputClass} inputMode="decimal" value={form.defaultParkingCharge} onChange={(e) => set('defaultParkingCharge', e.target.value)} />
                </Field>
                <Field label="Default utility charge">
                  <input className={inputClass} inputMode="decimal" value={form.defaultUtilityCharge} onChange={(e) => set('defaultUtilityCharge', e.target.value)} />
                </Field>
                <Field label="Estimated budget" hint="Construction spending still comes from bills and payments tagged to this building.">
                  <input className={inputClass} inputMode="decimal" value={form.budget} onChange={(e) => set('budget', e.target.value)} />
                </Field>
                {previewBuildingNote({
                  floors: form.floors,
                  parking: form.parkingNote,
                  unitsPerFloor: form.unitsPerFloor || 1,
                  blocks: form.blocks || 'A',
                }) ? (
                  <p className="sm:col-span-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    {previewBuildingNote({
                      floors: form.floors,
                      parking: form.parkingNote,
                      unitsPerFloor: form.unitsPerFloor || 1,
                      blocks: form.blocks || 'A',
                    })}
                    {isEdit ? ' Saving this edit does not recreate flats that already exist.' : ''}
                  </p>
                ) : null}
              </Section>
            </>
          )}

          <section className={cardClass}>
            <button type="button" className="flex w-full items-center justify-between px-5 py-4 text-left" onClick={() => setMore((v) => !v)}>
              <span>
                <span className="text-sm font-semibold text-slate-900">{form.category === 'Land' ? '5. Deed and notes' : '4. More'}</span>
                <span className="mt-0.5 block text-xs text-slate-500">Optional. Leave this closed if you don’t need it.</span>
              </span>
              <ChevronDown className={`size-4 text-slate-400 transition ${more ? 'rotate-180' : ''}`} />
            </button>
            {more && (
              <div className="grid grid-cols-1 gap-4 border-t border-stone-100 px-5 py-4 sm:grid-cols-2">
                {form.category === 'Land' && (
                  <>
                    <Field label="Deed status">
                      <select className={inputClass} value={form.deedStatus || ''} onChange={(e) => set('deedStatus', e.target.value)}>
                        <option value="">Not set</option>
                        {(options?.deedStatuses || []).map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                    </Field>
                    <Field label="Deed date">
                      <input className={inputClass} type="date" value={String(form.deedDate || '').slice(0, 10)} onChange={(e) => set('deedDate', e.target.value)} />
                    </Field>
                    <Field label="Deed file" hint={existingDeed ? 'A file is already saved. Choose another to replace it.' : 'Optional.'} className="sm:col-span-2">
                      <input type="file" className="text-sm" onChange={(e) => setDeedFile(e.target.files?.[0] || null)} />
                    </Field>
                  </>
                )}
                {form.category === 'Building' && form.landSource === 'customer_land' && (
                  <Field label="Landowner’s flats" hint="How many flats they keep in a joint venture. Optional.">
                    <input className={inputClass} inputMode="numeric" value={form.landownerShareUnits} onChange={(e) => set('landownerShareUnits', e.target.value)} />
                  </Field>
                )}
                <Field label="Notes" className="sm:col-span-2">
                  <textarea className={`${inputClass} h-24 py-2`} value={form.dealNote || ''} onChange={(e) => set('dealNote', e.target.value)} />
                </Field>
              </div>
            )}
          </section>

          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className={btnOutline} onClick={() => navigate('/project-module/projects')}>Cancel</button>
          </div>
          <p className="text-xs text-slate-500">
            {form.category === 'Land'
              ? 'Each payment you mark as paid becomes a payment voucher (charge the land account, pay from cash or bank) and shows in Project P&L and in Accounting.'
              : 'Bills, purchases and payments tagged to this building are its total invested. Flat sales are its sales received. Linked land cost is shown with the building and counted once.'}
          </p>
        </form>
      )}
    </PageShell>
  );
}
