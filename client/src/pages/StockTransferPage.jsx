import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, PackagePlus, StickyNote, Trash2 } from 'lucide-react';
import api from '../api/axios';
import { getCategories } from '../api/category';
import { getItems } from '../api/item';
import { getItemStockQty } from '../api/purchase';
import { getEmployees } from '../api/employee';
import { listTasks } from '../api/task';
import {
  getStockTransfer, getNextStockTransferCode,
  createStockTransfer, updateStockTransfer,
} from '../api/stockTransfer';
import {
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
  num,
  qtyFmt,
  scrollToField,
  todayISO,
  transferItems,
  useToast,
} from '../components/inventory/AdjustmentKit';

const LIST_PATH = '/inventory-module/stock_adjustment_list';

function applyTransfer(t, setters, { keepCode }) {
  setters.setDate(t.date || todayISO());
  setters.setEmployee(t.employee || '');
  if (keepCode) setters.setCode(t.code || '');
  setters.setFromProject(eid(t.fromProject) || String(t.fromProjectId || ''));
  setters.setFromTask(t.fromTask || '');
  setters.setCategory(eid(t.category || t.Category) || String(t.categoryId || ''));
  setters.setToProject(eid(t.toProject) || String(t.toProjectId || ''));
  setters.setToTask(t.toTask || '');
  setters.setToSubTask(t.toSubTask || '');
  setters.setContact(t.contact || '');
  setters.setRows(transferItems(t).map((r) => ({
    item: r.item ?? r.itemId,
    itemCode: r.itemCode,
    itemName: r.itemName,
    unit: r.unit,
    quantity: r.quantity ?? 0,
    availableQty: r.availableQty ?? 0,
    details: r.details || '',
    originalQty: num(r.quantity),
    noteOpen: Boolean(r.details),
  })));
}

export default function StockTransferPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const isEdit = !!id;

  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [fromTasks, setFromTasks] = useState([]);
  const [toTasks, setToTasks] = useState([]);
  const [stockById, setStockById] = useState({});

  const [date, setDate] = useState(todayISO());
  const [employee, setEmployee] = useState('');
  const [code, setCode] = useState('');
  const [fromProject, setFromProject] = useState('');
  const [fromTask, setFromTask] = useState('');
  const [category, setCategory] = useState('');
  const [rows, setRows] = useState([]);
  const [toProject, setToProject] = useState('');
  const [toTask, setToTask] = useState('');
  const [toSubTask, setToSubTask] = useState('');
  const [contact, setContact] = useState('');

  const [loading, setLoading] = useState(isEdit || !!location.state?.duplicate);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [toast, setToast] = useToast();

  const setters = {
    setDate, setEmployee, setCode, setFromProject, setFromTask,
    setCategory, setToProject, setToTask, setToSubTask, setContact, setRows,
  };

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(listOf(res.data))).catch(() => setProjects([]));
    getCategories().then((res) => setCategories(listOf(res))).catch(() => setCategories([]));
    getEmployees().then((res) => setEmployees(listOf(res.data))).catch(() => setEmployees([]));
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
    if (!fromProject) { setFromTasks([]); return undefined; }
    let cancelled = false;
    listTasks({ projectId: fromProject })
      .then((res) => { if (!cancelled) setFromTasks(listOf(res)); })
      .catch(() => { if (!cancelled) setFromTasks([]); });
    return () => { cancelled = true; };
  }, [fromProject]);

  useEffect(() => {
    if (!toProject) { setToTasks([]); return undefined; }
    let cancelled = false;
    listTasks({ projectId: toProject })
      .then((res) => { if (!cancelled) setToTasks(listOf(res)); })
      .catch(() => { if (!cancelled) setToTasks([]); });
    return () => { cancelled = true; };
  }, [toProject]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        if (isEdit) {
          const t = await getStockTransfer(id);
          if (!cancelled) applyTransfer(t, setters, { keepCode: true });
        } else if (location.state?.duplicate) {
          applyTransfer(location.state.duplicate, setters, { keepCode: false });
          const next = await getNextStockTransferCode();
          if (!cancelled) setCode(next);
        } else {
          const next = await getNextStockTransferCode();
          if (!cancelled) setCode(next);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) setError(isEdit ? 'Could not load this transfer.' : 'Could not create a new code.');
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
    const base = live == null ? num(row.availableQty) : live;
    return isEdit ? base + num(row.originalQty) : base;
  };

  const totalQty = useMemo(() => rows.reduce((s, r) => s + num(r.quantity), 0), [rows]);

  function clearError(key) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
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
    let availableQty = stockById[itemId];
    if (availableQty == null) {
      try { availableQty = await getItemStockQty(it.id ?? itemId); } catch { availableQty = 0; }
      setStockById((prev) => ({ ...prev, [itemId]: num(availableQty) }));
    }
    setRows((prev) => [...prev, {
      item: it.id ?? itemId,
      itemCode: it.code,
      itemName: it.name,
      unit: it.unit,
      quantity: 1,
      availableQty: num(availableQty),
      details: '',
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
    if (!fromProject) next.fromProject = 'Choose the project you are sending from.';
    if (!toProject) next.toProject = 'Choose the project you are sending to.';
    if (!rows.length) next.items = 'Add at least one material to transfer.';
    const lineErrors = {};
    rows.forEach((r, i) => {
      const qty = num(r.quantity);
      if (qty <= 0) lineErrors[i] = 'Enter how much to transfer.';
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
    if (errs.fromProject) return 'fromProject';
    if (errs.toProject) return 'toProject';
    if (errs.items) return 'items';
    if (errs.lines) return `line-${Object.keys(errs.lines)[0]}`;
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
        fromProject,
        fromTask,
        category,
        items: rows.map((r) => ({
          ...r,
          quantity: num(r.quantity),
          availableQty: availableFor(r),
        })),
        toProject,
        toTask,
        toSubTask,
        contact,
      };
      if (isEdit) await updateStockTransfer(id, payload);
      else await createStockTransfer(payload);
      navigate(LIST_PATH);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const addedIds = rows.map((r) => eid(r.item));
  const sameEndpoint = fromProject && toProject && fromProject === toProject && fromTask === toTask;

  if (loading) {
    return (
      <PageShell>
        <PageHeader title={isEdit ? 'Edit stock transfer' : 'New stock transfer'} subtitle="Loading…" />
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
          { label: 'Stock Transfer', to: LIST_PATH },
          { label: isEdit ? 'Edit' : 'New' },
        ]}
        title={isEdit ? `Edit ${code || 'stock transfer'}` : 'New stock transfer'}
        subtitle="Choose where stock is leaving, where it is going, then add the materials."
      />

      <form onSubmit={handleSubmit} className="space-y-6 pb-4">
        {error && <ErrorBanner message={error} />}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_auto_1fr] lg:items-start">
          <StepCard
            step={1}
            title="Where is it coming from?"
            hint="The project that currently has the materials."
            error={fieldErrors.fromProject}
            name="fromProject"
          >
            <div className="grid grid-cols-1 gap-5">
              <Field label="Project" required error={fieldErrors.fromProject}>
                <select
                  value={fromProject}
                  onChange={(e) => { setFromProject(e.target.value); setFromTask(''); clearError('fromProject'); }}
                  className={inputClass}
                >
                  <option value="">Select project</option>
                  {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
                </select>
              </Field>
              <TaskInput label="Task" value={fromTask} onChange={setFromTask} tasks={fromTasks} />
            </div>
          </StepCard>

          <div className="flex items-center justify-center lg:pt-16">
            <span className="flex size-10 items-center justify-center rounded-full bg-lime-200 text-forest" aria-hidden>
              <ArrowRight className="size-5" />
            </span>
          </div>

          <StepCard
            step={2}
            title="Where is it going?"
            hint="The project that will receive the materials."
            error={fieldErrors.toProject}
            name="toProject"
          >
            <div className="grid grid-cols-1 gap-5">
              <Field label="Project" required error={fieldErrors.toProject}>
                <select
                  value={toProject}
                  onChange={(e) => { setToProject(e.target.value); setToTask(''); clearError('toProject'); }}
                  className={inputClass}
                >
                  <option value="">Select project</option>
                  {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
                </select>
              </Field>
              <TaskInput label="Task" value={toTask} onChange={setToTask} tasks={toTasks} />
              <Field label="Sub task">
                <input value={toSubTask} onChange={(e) => setToSubTask(e.target.value)} className={inputClass} placeholder="Optional" />
              </Field>
            </div>
          </StepCard>
        </div>
        {sameEndpoint && (
          <p className="text-sm text-amber-700">From and to are the same project and task. You can still save if that is intentional.</p>
        )}

        <StepCard
          step={3}
          title="What is being moved?"
          hint="Search for a material to add it, then enter how much to transfer."
          error={fieldErrors.items}
          name="items"
        >
          {categories.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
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
          <ProductPicker items={items} stockById={stockById} onAdd={addItem} addedIds={addedIds} />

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
                const over = num(r.quantity) > avail + 1e-9;
                const lineError = fieldErrors.lines?.[i] || (over ? `Only ${qtyFmt(avail)} available` : undefined);
                return (
                  <article key={`${eid(r.item)}-${i}`} className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5" data-field={`line-${i}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{r.itemName}</p>
                        <p className="mt-0.5 text-xs text-slate-400">{[r.itemCode, r.unit].filter(Boolean).join(' · ')}</p>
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
                    <div className="mt-4">
                      <Field label="Quantity">
                        <QtyStepper value={r.quantity} onChange={(v) => updateRow(i, 'quantity', v)} error={lineError} />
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

        <StepCard step={4} title="Details" hint="Date, who is recording this, and an optional contact.">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Date" required>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Employee">
              <select value={employee} onChange={(e) => setEmployee(e.target.value)} className={inputClass}>
                <option value="">Select employee</option>
                {employees.map((u) => <option key={eid(u)} value={eid(u)}>{u.name}</option>)}
                {employee && !employees.some((u) => eid(u) === String(employee) || u.name === employee) && (
                  <option value={employee}>{employeeLabel(employees, employee)}</option>
                )}
              </select>
            </Field>
            <Field label="Contact" hint="Who is handing over or receiving the materials.">
              <input value={contact} onChange={(e) => setContact(e.target.value)} className={inputClass} placeholder="Optional" />
            </Field>
          </div>
          {code && <p className="mt-4 text-xs text-slate-400">Reference code <span className="font-medium text-slate-600">{code}</span></p>}
        </StepCard>

        <StickyFormBar
          summary={(
            <p>
              <span className="font-semibold text-slate-800">{rows.length} material{rows.length === 1 ? '' : 's'}</span>
              {rows.length > 0 && <span> · {qtyFmt(totalQty)} to transfer</span>}
            </p>
          )}
        >
          <button type="button" onClick={() => navigate(LIST_PATH)} className={btnOutline}>Cancel</button>
          <button type="submit" disabled={submitting} className={btnPrimary}>
            {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Save transfer'}
          </button>
        </StickyFormBar>
      </form>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}
