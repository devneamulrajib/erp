import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PackagePlus, StickyNote, Trash2 } from 'lucide-react';
import api from '../api/axios';
import { getCategories } from '../api/category';
import { getItems } from '../api/item';
import { getItemStockQty } from '../api/purchase';
import { getEmployees } from '../api/employee';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import { listTasks } from '../api/task';
import {
  getMaterialUsage, getNextMaterialUsageCode,
  createMaterialUsage, updateMaterialUsage,
} from '../api/materialUsage';
import {
  Accordion,
  ErrorBanner,
  Field,
  PageHeader,
  PageShell,
  ProductPicker,
  QtyStepper,
  StepCard,
  StickyFormBar,
  TableSkeleton,
  TaskInput,
  Toast,
  btnOutline,
  btnPrimary,
  eid,
  employeeLabel,
  inputClass,
  listOf,
  money,
  num,
  qtyFmt,
  scrollToField,
  todayISO,
  usageItems,
  useToast,
} from '../components/inventory/AdjustmentKit';

const LIST_PATH = '/inventory-module/material_usage';

function applyUsage(u, setters, { keepCode }) {
  setters.setDate(u.date || todayISO());
  setters.setEmployee(u.employee || '');
  setters.setCreditLedger(u.creditLedger || 'Closing Stock');
  setters.setDebitLedger(u.debitLedger || 'Cost of Goods Sold (COGS)');
  if (keepCode) setters.setCode(u.code || '');
  setters.setProject(eid(u.project || u.Project) || String(u.projectId || ''));
  setters.setTitleOfWork(u.titleOfWork || '');
  setters.setTask(u.task || '');
  setters.setCategory(eid(u.category || u.Category) || String(u.categoryId || ''));
  setters.setPurchaseRef(u.purchaseRef || '');
  setters.setAttachmentName(u.attachment || '');
  setters.setRows(usageItems(u).map((r) => ({
    item: r.item ?? r.itemId,
    itemCode: r.itemCode,
    itemName: r.itemName,
    details: r.details || '',
    unit: r.unit,
    useQty: r.useQty ?? 0,
    budgetQty: r.budgetQty ?? 0,
    purchaseQty: r.purchaseQty ?? r.stockQty ?? 0,
    stockQty: r.stockQty ?? 0,
    rate: r.rate ?? 0,
    amount: r.amount ?? num(r.rate) * num(r.useQty),
    originalQty: num(r.useQty),
    noteOpen: Boolean(r.details),
  })));
}

export default function MaterialUsagePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEdit = !!id;

  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [stockById, setStockById] = useState({});

  const [date, setDate] = useState(todayISO());
  const [employee, setEmployee] = useState('');
  const [creditLedger, setCreditLedger] = useState('Closing Stock');
  const [debitLedger, setDebitLedger] = useState('Cost of Goods Sold (COGS)');
  const [code, setCode] = useState('');
  const [project, setProject] = useState(() => (id ? '' : (searchParams.get('project') || '')));
  const [titleOfWork, setTitleOfWork] = useState('');
  const [task, setTask] = useState('');
  const [category, setCategory] = useState('');
  const [purchaseRef, setPurchaseRef] = useState('');
  const [rows, setRows] = useState([]);
  const [attachmentName, setAttachmentName] = useState('');

  const [loading, setLoading] = useState(isEdit || !!location.state?.duplicate);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [toast, setToast] = useToast();

  const setters = {
    setDate, setEmployee, setCreditLedger, setDebitLedger, setCode,
    setProject, setTitleOfWork, setTask, setCategory,
    setPurchaseRef, setAttachmentName, setRows,
  };

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(listOf(res.data))).catch(() => setProjects([]));
    getCategories().then((res) => setCategories(listOf(res))).catch(() => setCategories([]));
    getEmployees().then((res) => setEmployees(listOf(res.data))).catch(() => setEmployees([]));
    getChartOfAccounts().then((res) => setAccounts(listOf(res.data ?? res))).catch(() => setAccounts([]));
    api.get('/purchase/stock-report/all')
      .then((res) => {
        const map = {};
        listOf(res.data).forEach((it) => { map[eid(it)] = num(it.stockQty); });
        setStockById(map);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    getItems(category ? { category } : {})
      .then((res) => setItems(listOf(res)))
      .catch(() => setItems([]));
  }, [category]);

  useEffect(() => {
    if (!project) { setTasks([]); return undefined; }
    let cancelled = false;
    listTasks({ projectId: project })
      .then((res) => { if (!cancelled) setTasks(listOf(res)); })
      .catch(() => { if (!cancelled) setTasks([]); });
    return () => { cancelled = true; };
  }, [project]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        if (isEdit) {
          const u = await getMaterialUsage(id);
          if (!cancelled) applyUsage(u, setters, { keepCode: true });
        } else if (location.state?.duplicate) {
          applyUsage(location.state.duplicate, setters, { keepCode: false });
          const next = await getNextMaterialUsageCode();
          if (!cancelled) setCode(next);
        } else {
          const next = await getNextMaterialUsageCode();
          if (!cancelled) setCode(next);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(isEdit ? 'Could not load this record.' : 'Could not create a new code.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    boot();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);


  const availableFor = (row) => {
    const idKey = eid(row.item);
    const live = stockById[idKey];
    const base = live == null ? num(row.stockQty) : live;
    return isEdit ? base + num(row.originalQty) : base;
  };

  const grandTotal = useMemo(
    () => rows.reduce((sum, r) => sum + num(r.rate) * num(r.useQty), 0),
    [rows],
  );
  const totalQty = useMemo(() => rows.reduce((s, r) => s + num(r.useQty), 0), [rows]);

  function clearError(key) {
    setFieldErrors((prev) => {
      if (!prev[key] && !prev.lines) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function addItem(it) {
    const itemId = eid(it);
    if (rows.some((r) => eid(r.item) === itemId)) {
      setToast({ type: 'err', message: `${it.name} is already on this list.` });
      return;
    }
    let stockQty = stockById[itemId];
    if (stockQty == null) {
      try { stockQty = await getItemStockQty(it.id ?? itemId); } catch { stockQty = 0; }
      setStockById((prev) => ({ ...prev, [itemId]: num(stockQty) }));
    }
    setRows((prev) => [...prev, {
      item: it.id ?? itemId,
      itemCode: it.code,
      itemName: it.name,
      details: '',
      unit: it.unit,
      useQty: 1,
      budgetQty: 0,
      purchaseQty: num(stockQty),
      stockQty: num(stockQty),
      rate: it.purchasePrice || 0,
      amount: 0,
      originalQty: 0,
      noteOpen: false,
    }]);
    clearError('items');
  }

  function updateRow(i, key, value) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));
    setFieldErrors((prev) => {
      if (!prev.lines?.[i]) return prev;
      const lines = { ...prev.lines };
      delete lines[i];
      const next = { ...prev, lines };
      if (!Object.keys(lines).length) delete next.lines;
      return next;
    });
  }
  function removeRow(i) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function validate() {
    const next = {};
    if (!employee) next.employee = 'Choose who is recording this usage.';
    if (!creditLedger) next.creditLedger = 'Choose a credit account.';
    if (!debitLedger) next.debitLedger = 'Choose a debit account.';
    if (!rows.length) next.items = 'Add at least one material.';
    const lineErrors = {};
    rows.forEach((r, i) => {
      const qty = num(r.useQty);
      if (qty <= 0) lineErrors[i] = 'Enter how much was used.';
      else {
        const avail = availableFor(r);
        if (avail != null && qty > avail + 1e-9) {
          lineErrors[i] = `Only ${qtyFmt(avail)} ${r.unit || ''} available.`.trim();
        }
      }
    });
    if (Object.keys(lineErrors).length) next.lines = lineErrors;
    setFieldErrors(next);
    return next;
  }

  function firstErrorField(errs) {
    if (errs.items) return 'items';
    if (errs.lines) return `line-${Object.keys(errs.lines)[0]}`;
    if (errs.employee) return 'employee';
    if (errs.creditLedger) return 'creditLedger';
    if (errs.debitLedger) return 'debitLedger';
    return null;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const errs = validate();
    if (Object.keys(errs).length) {
      setTimeout(() => scrollToField(firstErrorField(errs)), 50);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        code,
        date,
        employee,
        creditLedger,
        debitLedger,
        project,
        titleOfWork,
        task,
        category,
        purchaseRef,
        items: rows.map((r) => ({
          ...r,
          amount: num(r.rate) * num(r.useQty),
          useQty: num(r.useQty),
          rate: num(r.rate),
        })),
        attachment: attachmentName,
      };
      if (isEdit) await updateMaterialUsage(id, payload);
      else await createMaterialUsage(payload);
      navigate(LIST_PATH);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const addedIds = rows.map((r) => eid(r.item));
  const creditOptions = accounts.length ? accounts : creditLedger ? [{ id: 'cl', name: creditLedger }] : [];
  const debitOptions = accounts.length ? accounts : debitLedger ? [{ id: 'dl', name: debitLedger }] : [];
  const accountingOpen = Boolean(fieldErrors.creditLedger || fieldErrors.debitLedger);

  if (loading) {
    return (
      <PageShell>
        <PageHeader title={isEdit ? 'Edit material usage' : 'New material usage'} subtitle="Loading…" />
        <TableSkeleton rows={8} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Home', to: '/dashboard' },
          { label: 'Inventory', to: LIST_PATH },
          { label: 'Material Usage', to: LIST_PATH },
          { label: isEdit ? 'Edit' : 'New' },
        ]}
        title={isEdit ? `Edit ${code || 'material usage'}` : 'New material usage'}
        subtitle="Tell us where it was used, then add the materials."
      />

      <form onSubmit={handleSubmit} className="space-y-6 pb-4">
        {error && <ErrorBanner message={error} />}

        <StepCard
          step={1}
          title="Where was it used?"
          hint="Choose the project first. Title and task are optional."
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Project">
              <select
                value={project}
                onChange={(e) => { setProject(e.target.value); setTask(''); }}
                className={inputClass}
              >
                <option value="">Select project</option>
                {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Title of work">
              <input value={titleOfWork} onChange={(e) => setTitleOfWork(e.target.value)} className={inputClass} placeholder="e.g. Foundation, plastering" />
            </Field>
            <TaskInput label="Task" value={task} onChange={setTask} tasks={tasks} placeholder="Optional" />
          </div>
        </StepCard>

        <StepCard
          step={2}
          title="What materials were used?"
          hint="Search for a material to add it. You can then enter the quantity."
          error={fieldErrors.items}
          name="items"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {categories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${!category ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600 hover:bg-stone-200'}`}
                >
                  All
                </button>
                {categories.map((c) => (
                  <button
                    key={eid(c)}
                    type="button"
                    onClick={() => setCategory(eid(c) === category ? '' : eid(c))}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${eid(c) === category ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600 hover:bg-stone-200'}`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-3">
            <ProductPicker items={items} stockById={stockById} onAdd={addItem} addedIds={addedIds} />
          </div>

          {rows.length === 0 ? (
            <div className="mt-5 flex flex-col items-center rounded-2xl border border-dashed border-stone-200 bg-stone-50/60 px-4 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-forest-50 text-forest">
                <PackagePlus className="size-6" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">No materials added yet</p>
              <p className="mt-1 text-sm text-slate-500">Search above to add materials.</p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {rows.map((r, i) => {
                const avail = availableFor(r);
                const over = num(r.useQty) > avail + 1e-9;
                const lineError = fieldErrors.lines?.[i] || (over ? `Only ${qtyFmt(avail)} available` : undefined);
                return (
                  <article key={`${eid(r.item)}-${i}`} className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5" data-field={`line-${i}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{r.itemName}</p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {[r.itemCode, r.unit].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${num(avail) <= 0 ? 'bg-rose-50 text-rose-700' : 'bg-forest-50 text-forest'}`}>
                          {qtyFmt(avail)} in stock
                        </span>
                        <button type="button" onClick={() => removeRow(i)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${r.itemName}`}>
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <Field label="Quantity">
                        <QtyStepper value={r.useQty} onChange={(v) => updateRow(i, 'useQty', v)} error={lineError} />
                      </Field>
                      <Field label="Rate">
                        <input type="number" min="0" step="any" value={r.rate} onChange={(e) => updateRow(i, 'rate', e.target.value)} className={inputClass} />
                      </Field>
                      <Field label="Amount">
                        <p className="flex h-10 items-center text-base font-semibold tabular-nums text-slate-900">{money(num(r.rate) * num(r.useQty))}</p>
                      </Field>
                    </div>
                    {r.noteOpen || r.details ? (
                      <Field label="Note" className="mt-3">
                        <input value={r.details} onChange={(e) => updateRow(i, 'details', e.target.value)} className={inputClass} placeholder="Optional note" />
                      </Field>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateRow(i, 'noteOpen', true)}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline"
                      >
                        <StickyNote className="size-3.5" /> Add a note
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </StepCard>

        <StepCard step={3} title="Details" hint="Date and who is recording this.">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Date" required>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Employee" required error={fieldErrors.employee} name="employee">
              <select
                value={employee}
                onChange={(e) => { setEmployee(e.target.value); clearError('employee'); }}
                className={inputClass}
              >
                <option value="">Select employee</option>
                {employees.map((emp) => (
                  <option key={eid(emp)} value={eid(emp)}>{emp.name}</option>
                ))}
                {employee && !employees.some((emp) => eid(emp) === String(employee) || emp.name === employee) && (
                  <option value={employee}>{employeeLabel(employees, employee)}</option>
                )}
              </select>
            </Field>
          </div>
          {code && <p className="mt-4 text-xs text-slate-400">Reference code <span className="font-medium text-slate-600">{code}</span></p>}
        </StepCard>

        <Accordion
          title="Accounting"
          hint="Usually you can leave the default accounts. Open this only if you need to change them."
          forceOpen={accountingOpen}
          error={fieldErrors.creditLedger || fieldErrors.debitLedger}
          name={fieldErrors.creditLedger ? 'creditLedger' : fieldErrors.debitLedger ? 'debitLedger' : undefined}
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Credit account" required error={fieldErrors.creditLedger} name="creditLedger">
              <select value={creditLedger} onChange={(e) => { setCreditLedger(e.target.value); clearError('creditLedger'); }} className={inputClass}>
                <option value="">Select account</option>
                {creditLedger && !creditOptions.some((a) => a.name === creditLedger) && <option value={creditLedger}>{creditLedger}</option>}
                {creditOptions.map((a) => <option key={eid(a) || a.name} value={a.name}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Debit account" required error={fieldErrors.debitLedger} name="debitLedger">
              <select value={debitLedger} onChange={(e) => { setDebitLedger(e.target.value); clearError('debitLedger'); }} className={inputClass}>
                <option value="">Select account</option>
                {debitLedger && !debitOptions.some((a) => a.name === debitLedger) && <option value={debitLedger}>{debitLedger}</option>}
                {debitOptions.map((a) => <option key={eid(a) || a.name} value={a.name}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Purchase / GRN reference">
              <input value={purchaseRef} onChange={(e) => setPurchaseRef(e.target.value)} className={inputClass} placeholder="Optional" />
            </Field>
            <Field label="Attachment" hint="Only the file name is saved.">
              <input type="file" onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')} className={inputClass} />
              {attachmentName && <p className="mt-1 text-xs text-slate-500">{attachmentName}</p>}
            </Field>
          </div>
        </Accordion>

        <StickyFormBar
          summary={(
            <p>
              <span className="font-semibold text-slate-800">{rows.length} material{rows.length === 1 ? '' : 's'}</span>
              {rows.length > 0 && <span> · {qtyFmt(totalQty)} used · {money(grandTotal)}</span>}
            </p>
          )}
        >
          <button type="button" onClick={() => navigate(LIST_PATH)} className={btnOutline}>Cancel</button>
          <button type="submit" disabled={submitting} className={btnPrimary}>
            {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Save usage'}
          </button>
        </StickyFormBar>
      </form>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
