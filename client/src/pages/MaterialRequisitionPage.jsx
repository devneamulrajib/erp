import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { resolveFileUrl } from '../api/axios';
import { getContacts } from '../api/contactAccounts';
import { getCategories } from '../api/category';
import { getItems } from '../api/item';
import {
  getMaterialRequisition, getNextRequisitionCode,
  createMaterialRequisition, updateMaterialRequisition,
} from '../api/materialRequisition';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import SearchableSelect from '../components/SearchableSelect';
import {
  Plus, Trash2, ArrowLeft, Paperclip, Search, Minus, Upload, X, Check,
  AlertCircle, Package, ClipboardList, FileText,
} from 'lucide-react';

const DEFAULT_COMPANY = 'Trikon Holdings';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPT_FILES = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.xlsx,.xls,.csv,.docx,.doc';

const inputCls =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-forest/40 focus:ring-4 focus:ring-forest/10';
const invalidCls = 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/15';
const labelCls = 'mb-1.5 block text-[13px] font-medium text-slate-700';
const cardCls = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]';
const btnOutline =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60';
const btnPrimary =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white transition hover:bg-forest-900 disabled:opacity-60';

function asList(res) {
  const body = res?.data ?? res;
  if (Array.isArray(body)) return body;
  return body?.rows || body?.data || [];
}

function todayStr() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function fileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function itemKey(row) {
  return String(row.item || row.itemId || '');
}

function attachmentLabel(path) {
  if (!path) return '';
  const clean = String(path).split('?')[0];
  const name = decodeURIComponent(clean.split('/').pop() || clean);
  return name.replace(/^\d+-\d+-/, '') || name;
}

export default function MaterialRequisitionPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEdit = !!id;
  const fileInputRef = useRef(null);
  const itemSearchRef = useRef(null);

  const [suppliers, setSuppliers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [lookupsLoading, setLookupsLoading] = useState(true);
  const [lookupError, setLookupError] = useState('');

  const [date, setDate] = useState(todayStr());
  const [demandDate, setDemandDate] = useState(todayStr());
  const [company, setCompany] = useState(DEFAULT_COMPANY);
  const [supplier, setSupplier] = useState('');
  const [code, setCode] = useState('');
  const [project, setProject] = useState(() => (id ? '' : (searchParams.get('project') || '')));
  const [titleOfWork, setTitleOfWork] = useState('');
  const [task, setTask] = useState('');
  const [category, setCategory] = useState('');
  const [reference, setReference] = useState('');

  const [itemQuery, setItemQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [addQty, setAddQty] = useState('1');
  const [itemHint, setItemHint] = useState('');

  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [existingAttachment, setExistingAttachment] = useState('');
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loadingRecord, setLoadingRecord] = useState(isEdit);

  useEffect(() => {
    let cancelled = false;
    setLookupsLoading(true);
    Promise.all([
      getContacts('Supplier').then(asList).catch(() => { throw new Error('Could not load suppliers.'); }),
      api.get('/projects').then(asList).catch(() => { throw new Error('Could not load projects.'); }),
      getCategories().then(asList).catch(() => { throw new Error('Could not load categories.'); }),
      getItems().then(asList).catch(() => { throw new Error('Could not load items.'); }),
    ])
      .then(([supplierRows, projectRows, categoryRows, itemRows]) => {
        if (cancelled) return;
        setSuppliers(supplierRows);
        setProjects(projectRows);
        setCategories(categoryRows);
        setItems(itemRows);
        setLookupError('');
      })
      .catch((err) => {
        if (!cancelled) setLookupError(err.message || 'Could not load form lists.');
      })
      .finally(() => {
        if (!cancelled) setLookupsLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (isEdit) return;
    getNextRequisitionCode()
      .then((res) => setCode(res.code || res || ''))
      .catch(() => setCode(''));
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;
    setLoadingRecord(true);
    getMaterialRequisition(id).then((r) => {
      setDate((r.date || todayStr()).slice(0, 10));
      setDemandDate((r.demandDate || r.date || todayStr()).slice(0, 10));
      setCompany(r.company || DEFAULT_COMPANY);
      setSupplier(String(r.supplier?.id || r.supplierId || r.supplier || ''));
      setCode(r.code || '');
      setProject(String(r.project?.id || r.projectId || r.project || ''));
      setTitleOfWork(r.titleOfWork || '');
      setTask(r.task || '');
      setCategory(String(r.category?.id || r.categoryId || r.category || ''));
      setReference(r.reference || '');
      setRows((r.items || []).map((it) => ({
        item: it.itemId || it.item,
        itemId: it.itemId || it.item,
        itemCode: it.itemCode,
        itemName: it.itemName,
        details: it.details || '',
        unit: it.unit,
        budgetQty: it.budgetQty || 0,
        demandQty: it.demandQty || 0,
        stockQty: it.stockQty || 0,
      })));
      setNote(r.note || '');
      setExistingAttachment(r.attachment || '');
      setRemoveExistingAttachment(false);
      setAttachmentFile(null);
    }).catch((err) => {
      console.error(err);
      setError('Failed to load material requisition.');
    }).finally(() => setLoadingRecord(false));
  }, [id, isEdit]);

  const supplierOptions = useMemo(
    () => suppliers.map((s) => ({ value: String(s.id), label: s.name || `Supplier #${s.id}` })),
    [suppliers],
  );
  const projectOptions = useMemo(
    () => projects.map((p) => ({ value: String(p.id), label: p.code ? `${p.name} (${p.code})` : (p.name || `Project #${p.id}`) })),
    [projects],
  );

  const filteredItems = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (category && String(it.categoryId || it.Category?.id || it.category?.id || '') !== String(category)) return false;
      if (!q) return true;
      const hay = `${it.name || ''} ${it.code || ''} ${it.Category?.name || it.category?.name || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, category, itemQuery]);

  const selectedItem = items.find((it) => String(it.id) === String(selectedItemId));
  const totalQty = rows.reduce((sum, r) => sum + num(r.demandQty), 0);
  const itemsReady = rows.length > 0 && rows.every((r) => num(r.demandQty) > 0);
  const selectedProject = projects.find((p) => String(p.id) === String(project));
  const selectedSupplier = suppliers.find((s) => String(s.id) === String(supplier));

  const checklist = [
    { ok: !!project, label: 'Project selected' },
    { ok: !!supplier, label: 'Supplier selected' },
    { ok: itemsReady, label: 'At least one item with quantity' },
  ];

  function clearFieldError(key) {
    setError('');
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function pickItem(it) {
    setSelectedItemId(String(it.id));
    setItemQuery(`${it.name}${it.code ? ` · ${it.code}` : ''}`);
    setPickerOpen(false);
    setItemHint('');
  }

  function addItemRow() {
    const it = items.find((x) => String(x.id) === String(selectedItemId));
    if (!it) {
      setItemHint(items.length ? 'Choose an item from the list first.' : 'No inventory items are available yet.');
      return;
    }
    const qty = Math.max(num(addQty), 0) || 1;
    const existingIndex = rows.findIndex((r) => itemKey(r) === String(it.id));
    if (existingIndex >= 0) {
      setRows((prev) => prev.map((r, idx) => (
        idx === existingIndex ? { ...r, demandQty: num(r.demandQty) + qty } : r
      )));
      setItemHint(`${it.name} is already on this requisition — quantity increased by ${qty}.`);
    } else {
      setRows((prev) => [...prev, {
        item: it.id,
        itemId: it.id,
        itemCode: it.code,
        itemName: it.name,
        details: '',
        unit: it.unit,
        budgetQty: 0,
        demandQty: qty,
        stockQty: 0,
      }]);
      setItemHint(`${it.name} added.`);
    }
    setSelectedItemId('');
    setItemQuery('');
    setAddQty('1');
    setPickerOpen(false);
    clearFieldError('items');
    itemSearchRef.current?.blur();
  }

  function updateQty(i, value) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, demandQty: value } : r)));
    clearFieldError('items');
  }

  function bumpQty(i, delta) {
    setRows((prev) => prev.map((r, idx) => {
      if (idx !== i) return r;
      const next = Math.max(0, num(r.demandQty) + delta);
      return { ...r, demandQty: next };
    }));
  }

  function removeRow(i) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function acceptFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError('Attachment must be 10 MB or smaller.');
      return;
    }
    setAttachmentFile(file);
    setRemoveExistingAttachment(false);
    setError('');
  }

  function resetForm() {
    if (!window.confirm('Clear this form and start over?')) return;
    setDate(todayStr());
    setDemandDate(todayStr());
    setCompany(DEFAULT_COMPANY);
    setSupplier('');
    setProject(searchParams.get('project') || '');
    setTitleOfWork('');
    setTask('');
    setCategory('');
    setReference('');
    setRows([]);
    setNote('');
    setAttachmentFile(null);
    setExistingAttachment('');
    setRemoveExistingAttachment(false);
    setItemQuery('');
    setSelectedItemId('');
    setAddQty('1');
    setItemHint('');
    setError('');
    setFieldErrors({});
    if (!isEdit) {
      getNextRequisitionCode().then((res) => setCode(res.code || res || '')).catch(() => {});
    }
  }

  function validate() {
    const next = {};
    if (!project) next.project = 'Select a project.';
    if (!supplier) next.supplier = 'Select a supplier.';
    if (!date) next.date = 'Set the requisition date.';
    if (!demandDate) next.demandDate = 'Set the required-by date.';
    if (date && demandDate && demandDate < date) next.demandDate = 'Required-by date cannot be before the requisition date.';
    if (!rows.length) next.items = 'Add at least one item.';
    else if (rows.some((r) => !(num(r.demandQty) > 0))) next.items = 'Every item needs a quantity greater than zero.';
    setFieldErrors(next);
    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const problems = validate();
    if (Object.keys(problems).length) {
      setError('Please complete the highlighted fields before submitting.');
      const first = problems.project ? 'project' : problems.supplier ? 'supplier' : problems.items ? 'items' : 'details';
      document.getElementById(`mr-${first}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        code,
        date,
        demandDate,
        company: company.trim() || DEFAULT_COMPANY,
        supplier,
        project,
        titleOfWork,
        task,
        category,
        reference,
        items: rows.map((r) => ({
          ...r,
          item: r.item || r.itemId,
          demandQty: num(r.demandQty),
        })),
        note,
        attachment: attachmentFile
          ? undefined
          : (removeExistingAttachment ? '' : existingAttachment),
        attachmentFile: attachmentFile || undefined,
      };
      const saved = isEdit
        ? await updateMaterialRequisition(id, payload)
        : await createMaterialRequisition(payload);
      navigate('/requisition-module/material-requisition-list', {
        state: {
          toast: isEdit
            ? `${saved?.code || code} updated.`
            : `${saved?.code || code} submitted. The supplier can now quote against it.`,
        },
      });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save material requisition');
    } finally {
      setSubmitting(false);
    }
  }

  const showExistingFile = existingAttachment && !attachmentFile && !removeExistingAttachment;

  return (
    <div className="min-h-screen w-full bg-slate-50 text-left text-slate-800">
      <Topbar />

      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="-mx-4 mb-4">
          <Breadcrumb
            items={[
              { label: 'Home', to: '/dashboard' },
              { label: 'Requisition', to: '/requisition-module/material-requisition-list' },
              { label: isEdit ? 'Edit Material Requisition' : 'New Material Requisition' },
            ]}
          />
        </div>

        <header className="mb-6 flex flex-col gap-4 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-tight text-slate-950">
                {isEdit ? 'Edit Material Requisition' : 'New Material Requisition'}
              </h1>
              {code && (
                <span className="inline-flex items-center rounded-full border border-forest/20 bg-forest-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-forest">
                  {code}
                </span>
              )}
            </div>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              {isEdit
                ? 'Update the request. Pricing still comes back from the supplier when they respond.'
                : 'Ask a supplier which of these items they can deliver — pricing comes back from them.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/requisition-module/material-requisition-list')}
            className={btnOutline}
          >
            <ArrowLeft size={15} /> Back to List
          </button>
        </header>

        {(error || lookupError) && (
          <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />
            <span>{error || lookupError}</span>
          </div>
        )}

        {loadingRecord ? (
          <div className={`${cardCls} px-5 py-16 text-center text-sm text-slate-400`}>Loading requisition…</div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-8">
                <section id="mr-details" className={`${cardCls} p-5 sm:p-6`}>
                  <div className="mb-5">
                    <h2 className="text-sm font-semibold text-slate-900">Requisition details</h2>
                    <p className="mt-0.5 text-xs text-slate-500">Who this request is for, and when the materials are needed.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field id="mr-project" label="Project" required error={fieldErrors.project}>
                      <SearchableSelect
                        value={project}
                        onChange={(v) => { setProject(String(v || '')); clearFieldError('project'); }}
                        options={projectOptions}
                        placeholder={lookupsLoading ? 'Loading projects…' : 'Select project'}
                        invalid={!!fieldErrors.project}
                        disabled={lookupsLoading}
                      />
                    </Field>
                    <Field id="mr-supplier" label="Supplier" required error={fieldErrors.supplier}>
                      <SearchableSelect
                        value={supplier}
                        onChange={(v) => { setSupplier(String(v || '')); clearFieldError('supplier'); }}
                        options={supplierOptions}
                        placeholder={lookupsLoading ? 'Loading suppliers…' : 'Select supplier'}
                        invalid={!!fieldErrors.supplier}
                        disabled={lookupsLoading}
                      />
                    </Field>
                    <Field label="Work title">
                      <input
                        value={titleOfWork}
                        onChange={(e) => setTitleOfWork(e.target.value)}
                        className={inputCls}
                        placeholder="e.g. Ground floor slab casting"
                      />
                    </Field>
                    <Field label="Task" hint="Optional">
                      <input
                        value={task}
                        onChange={(e) => setTask(e.target.value)}
                        className={inputCls}
                        placeholder="Task or activity, if any"
                      />
                    </Field>
                    <Field id="mr-date" label="Requisition date" required error={fieldErrors.date}>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => { setDate(e.target.value); clearFieldError('date'); }}
                        className={`${inputCls} ${fieldErrors.date ? invalidCls : ''}`}
                      />
                    </Field>
                    <Field id="mr-demandDate" label="Required by" required error={fieldErrors.demandDate}>
                      <input
                        type="date"
                        value={demandDate}
                        onChange={(e) => { setDemandDate(e.target.value); clearFieldError('demandDate'); }}
                        className={`${inputCls} ${fieldErrors.demandDate ? invalidCls : ''}`}
                      />
                    </Field>
                    <Field label="Reference">
                      <input
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        className={inputCls}
                        placeholder="PO, drawing, or site ref"
                      />
                    </Field>
                    <Field label="Company">
                      <input
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        className={inputCls}
                        placeholder={DEFAULT_COMPANY}
                      />
                    </Field>
                  </div>
                </section>

                <section id="mr-items" className={`${cardCls} overflow-hidden ${fieldErrors.items ? 'ring-2 ring-rose-200' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold text-slate-900">Requested items</h2>
                        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-forest-50 px-2 py-0.5 text-[11px] font-semibold text-forest">
                          {rows.length}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">Search by name or code. Filter by category, or leave it on All categories.</p>
                    </div>
                  </div>

                  <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                      <div className="lg:col-span-3">
                        <label className={labelCls}>Category</label>
                        <select
                          value={category}
                          onChange={(e) => {
                            setCategory(e.target.value);
                            setSelectedItemId('');
                            setItemQuery('');
                          }}
                          className={inputCls}
                        >
                          <option value="">All categories</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="relative lg:col-span-6">
                        <label className={labelCls}>Item</label>
                        <div className="relative">
                          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            ref={itemSearchRef}
                            value={itemQuery}
                            onChange={(e) => {
                              setItemQuery(e.target.value);
                              setSelectedItemId('');
                              setPickerOpen(true);
                            }}
                            onFocus={() => setPickerOpen(true)}
                            onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
                            className={`${inputCls} pl-9`}
                            placeholder={lookupsLoading ? 'Loading items…' : 'Search item name or code'}
                            autoComplete="off"
                          />
                        </div>
                        {pickerOpen && (
                          <div className="absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                            {filteredItems.length === 0 ? (
                              <div className="px-3 py-6 text-center text-sm text-slate-500">
                                {items.length === 0
                                  ? 'No inventory items found. Add items in Inventory first.'
                                  : category
                                    ? 'No items in this category match. Try All categories or another search.'
                                    : 'No items match that search.'}
                              </div>
                            ) : (
                              filteredItems.slice(0, 80).map((it) => (
                                <button
                                  key={it.id}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => pickItem(it)}
                                  className={`flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50 ${
                                    String(it.id) === String(selectedItemId) ? 'bg-forest-50' : ''
                                  }`}
                                >
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium text-slate-800">{it.name}</span>
                                    <span className="mt-0.5 block truncate text-xs text-slate-500">
                                      {[it.code, it.Category?.name || it.category?.name, it.unit].filter(Boolean).join(' · ')}
                                    </span>
                                  </span>
                                  {rows.some((r) => itemKey(r) === String(it.id)) && (
                                    <span className="shrink-0 text-[11px] font-medium text-forest">Added</span>
                                  )}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                      <div className="lg:col-span-3">
                        <label className={labelCls}>Quantity</label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={addQty}
                            onChange={(e) => setAddQty(e.target.value)}
                            className={`${inputCls} tabular-nums`}
                          />
                          <button
                            type="button"
                            onClick={addItemRow}
                            className={`${btnPrimary} shrink-0 px-3`}
                          >
                            <Plus size={16} /> Add Item
                          </button>
                        </div>
                      </div>
                    </div>
                    {selectedItem && (
                      <p className="mt-2 text-xs text-slate-500">
                        Selected {selectedItem.name} · {selectedItem.code || 'no code'} · {selectedItem.unit || 'unit'}
                      </p>
                    )}
                    {itemHint && <p className="mt-2 text-xs font-medium text-forest">{itemHint}</p>}
                    {fieldErrors.items && (
                      <p className="mt-2 flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertCircle size={12} /> {fieldErrors.items}
                      </p>
                    )}
                  </div>

                  {rows.length === 0 ? (
                    <div className="px-5 py-12 text-center sm:px-6">
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                        <Package size={20} />
                      </div>
                      <p className="text-sm font-medium text-slate-700">No items added yet</p>
                      <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                        Search for a material above and add it with a quantity. The supplier will quote rates when they respond.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="divide-y divide-slate-100 sm:hidden">
                        {rows.map((r, i) => (
                          <div key={`${itemKey(r)}-m-${i}`} className="px-5 py-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800">{r.itemName}</p>
                                <p className="font-mono text-xs text-slate-500">{r.itemCode || '—'} · {r.unit || 'unit'}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeRow(i)}
                                title="Remove item"
                                aria-label={`Remove ${r.itemName}`}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                            <div className="mt-3">
                              <QtyStepper
                                name={r.itemName}
                                value={r.demandQty}
                                onChange={(value) => updateQty(i, value)}
                                onBump={(delta) => bumpQty(i, delta)}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden overflow-x-auto sm:block">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              <th className="px-5 py-3 sm:px-6">Item</th>
                              <th className="px-3 py-3">Unit</th>
                              <th className="px-3 py-3">Quantity</th>
                              <th className="px-5 py-3 text-right sm:px-6">Remove</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rows.map((r, i) => (
                              <tr key={`${itemKey(r)}-${i}`} className="hover:bg-slate-50/70">
                                <td className="px-5 py-3 sm:px-6">
                                  <p className="font-medium text-slate-800">{r.itemName}</p>
                                  <p className="font-mono text-xs text-slate-500">{r.itemCode || '—'}</p>
                                </td>
                                <td className="px-3 py-3 text-slate-600">{r.unit || '—'}</td>
                                <td className="px-3 py-3">
                                  <QtyStepper
                                    name={r.itemName}
                                    value={r.demandQty}
                                    onChange={(value) => updateQty(i, value)}
                                    onBump={(delta) => bumpQty(i, delta)}
                                  />
                                </td>
                                <td className="px-5 py-3 text-right sm:px-6">
                                  <button
                                    type="button"
                                    onClick={() => removeRow(i)}
                                    title="Remove item"
                                    aria-label={`Remove ${r.itemName}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}

                  <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 sm:px-6">
                    Pricing comes back from the supplier when they respond to this requisition.
                  </p>
                </section>

                <section className={`${cardCls} p-5 sm:p-6`}>
                  <div className="mb-5">
                    <h2 className="text-sm font-semibold text-slate-900">Notes & attachment</h2>
                    <p className="mt-0.5 text-xs text-slate-500">Optional instructions or a drawing / BOQ file for the supplier.</p>
                  </div>
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <Field label="Notes / instructions">
                      <textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        rows={5}
                        className={`${inputCls} h-auto min-h-[8.5rem] resize-y py-3`}
                        placeholder="Delivery notes, specs, or anything the supplier should know"
                      />
                    </Field>
                    <div>
                      <p className={labelCls}>Attachment</p>
                      <div
                        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOver(false);
                          acceptFile(e.dataTransfer.files?.[0]);
                        }}
                        className={`flex min-h-[8.5rem] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition ${
                          dragOver ? 'border-forest bg-forest-50' : 'border-slate-300 bg-slate-50/70 hover:border-forest hover:bg-forest-50/40'
                        }`}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload size={18} className="mb-2 text-slate-400" />
                        <p className="text-sm font-medium text-slate-700">Drop a file here, or click to upload</p>
                        <p className="mt-1 text-xs text-slate-400">PDF, image, or Office file · up to 10 MB</p>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={ACCEPT_FILES}
                          className="hidden"
                          onChange={(e) => {
                            acceptFile(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </div>
                      {attachmentFile && (
                        <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                          <FileText size={14} className="shrink-0 text-forest" />
                          <span className="min-w-0 flex-1 truncate text-slate-700">{attachmentFile.name}</span>
                          <span className="shrink-0 text-xs text-slate-400">{fileSize(attachmentFile.size)}</span>
                          <button
                            type="button"
                            onClick={() => setAttachmentFile(null)}
                            className="text-slate-400 hover:text-rose-500"
                            aria-label="Remove selected file"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                      {showExistingFile && (
                        <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                          <Paperclip size={14} className="shrink-0 text-forest" />
                          <a
                            href={resolveFileUrl(existingAttachment) || existingAttachment}
                            target="_blank"
                            rel="noreferrer"
                            className="min-w-0 flex-1 truncate font-medium text-forest hover:underline"
                          >
                            {attachmentLabel(existingAttachment)}
                          </a>
                          <button
                            type="button"
                            onClick={() => setRemoveExistingAttachment(true)}
                            className="text-slate-400 hover:text-rose-500"
                            aria-label="Remove existing attachment"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              </div>

              <aside className="lg:sticky lg:top-28 lg:col-span-4 lg:self-start">
                <div className={`${cardCls} p-5`}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Requisition summary</p>
                    <ClipboardList size={16} className="text-slate-400" />
                  </div>
                  <p className="mt-3 font-mono text-lg font-semibold text-slate-950">{code || 'REQ-—'}</p>
                  <dl className="mt-5 space-y-3 text-sm">
                    <SummaryRow label="Project" value={selectedProject?.name || 'Not selected'} />
                    <SummaryRow label="Supplier" value={selectedSupplier?.name || 'Not selected'} />
                    <SummaryRow label="Required by" value={demandDate || '—'} />
                    <SummaryRow label="Items" value={String(rows.length)} />
                    <SummaryRow label="Total quantity" value={totalQty ? String(totalQty) : '0'} />
                  </dl>

                  <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                    {checklist.map((item) => (
                      <div key={item.label} className="flex items-center gap-2 text-sm">
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full ${item.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                          {item.ok ? <Check size={12} /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                        </span>
                        <span className={item.ok ? 'text-slate-700' : 'text-slate-500'}>{item.label}</span>
                      </div>
                    ))}
                  </div>

                  <button type="submit" disabled={submitting} className={`${btnPrimary} mt-5 w-full`}>
                    {submitting ? 'Saving…' : (isEdit ? 'Save changes' : 'Submit Requisition')}
                  </button>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/requisition-module/material-requisition-list')}
                      className={btnOutline}
                    >
                      Cancel
                    </button>
                    <button type="button" onClick={resetForm} className={btnOutline}>
                      Reset
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function QtyStepper({ name, value, onChange, onBump }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => onBump(-1)}
        className="flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-slate-50"
        aria-label={`Decrease quantity of ${name}`}
      >
        <Minus size={14} />
      </button>
      <input
        type="number"
        min="0"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-16 border-x border-slate-200 bg-transparent text-center text-sm tabular-nums outline-none"
      />
      <button
        type="button"
        onClick={() => onBump(1)}
        className="flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-slate-50"
        aria-label={`Increase quantity of ${name}`}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function Field({ id, label, required, hint, error, children }) {
  return (
    <div id={id}>
      <label className={labelCls}>
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
        {hint && <span className="ml-1.5 font-normal text-slate-400">{hint}</span>}
      </label>
      {children}
      {error && (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600">
          <AlertCircle size={12} /> {error}
        </p>
      )}
    </div>
  );
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="max-w-[60%] truncate text-right font-medium text-slate-800">{value}</dd>
    </div>
  );
}
