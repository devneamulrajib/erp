import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import { getItems } from '../api/item';
import { getProjects } from '../api/project';
import { getChartOfAccounts } from '../api/chartOfAccounts';
import { getChartOfGroupOptions } from '../api/chartOfGroup';
import { createContact, getNextContactCode } from '../api/contactAccounts';
import { getSale, getNextSaleCode, createSale, updateSale } from '../api/sale';
import api from '../api/axios';
import {
  ErrorBanner, Field, PageHeader, PageShell, ProductPicker, QtyStepper, StickyFormBar, StepCard,
  btnOutline, btnPrimary, cardClass, eid, inputClass, listOf, num, scrollToField, todayISO,
} from '../components/inventory/AdjustmentKit';
import { ProgressBar } from '../components/inventory/FlatLandKit';
import { formatBdt } from '../components/inventory/SaleKit';

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

function lineAmount(row) {
  const raw = num(row.rate) * num(row.quantity);
  const discount = num(row.discount);
  return Math.max(0, raw - discount);
}

export default function SalePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const duplicateId = location.state?.duplicate;
  const isEdit = !!id;

  const [customers, setCustomers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [items, setItems] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [stockById, setStockById] = useState({});
  const [customerQuery, setCustomerQuery] = useState('');

  const [date, setDate] = useState(todayISO());
  const [customer, setCustomer] = useState('');
  const [ledger, setLedger] = useState('Flat Sales');
  const [code, setCode] = useState('');
  const [project, setProject] = useState('');
  const [titleOfWork, setTitleOfWork] = useState('');
  const [refWoNo, setRefWoNo] = useState('');
  const [content, setContent] = useState('');
  const [rows, setRows] = useState([]);

  const [vatIncluded, setVatIncluded] = useState(false);
  const [vatPercent, setVatPercent] = useState('');
  const [aitIncluded, setAitIncluded] = useState(false);
  const [aitPercent, setAitPercent] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [paid, setPaid] = useState('');
  const [attachmentName, setAttachmentName] = useState('');

  const [payments, setPayments] = useState([]);
  const [payMethod, setPayMethod] = useState('Cash');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [chequeReceiptNo, setChequeReceiptNo] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [triedSave, setTriedSave] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    getChartOfAccounts({ contactType: 'Customer' }).then((d) => setCustomers(asList(d))).catch(() => setCustomers([]));
    getProjects().then((d) => setProjects(asList(d))).catch(() => setProjects([]));
    getItems().then((d) => setItems(asList(d))).catch(() => setItems([]));
    getChartOfAccounts().then((d) => setAccounts(asList(d))).catch(() => setAccounts([]));
    api.get('/purchase/stock-report/all')
      .then((res) => {
        const map = {};
        asList(res.data).forEach((it) => { map[String(eid(it))] = num(it.stockQty ?? it.closingQty); });
        setStockById(map);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isEdit) return;
    getNextSaleCode().then((c) => setCode(c || '')).catch(() => {});
  }, [isEdit]);

  useEffect(() => {
    const loadId = isEdit ? id : duplicateId;
    if (!loadId) return undefined;
    let cancelled = false;
    getSale(loadId).then((s) => {
      if (cancelled) return;
      setDate(s.date || todayISO());
      setCustomer(String(s.customerId || eid(s.ChartOfAccount || s.customer) || ''));
      setLedger(s.ledger || 'Flat Sales');
      if (isEdit) setCode(s.code || '');
      setProject(String(s.projectId || eid(s.Project || s.project) || ''));
      setTitleOfWork(s.titleOfWork || '');
      setRefWoNo(s.refWoNo || '');
      setContent(s.content || '');
      const lines = s.SaleItems || s.items || [];
      setRows(lines.map((r) => ({
        item: String(r.itemId || r.item || ''),
        itemName: r.itemName || '',
        description: r.description || '',
        unit: r.unit || '',
        quantity: r.quantity ?? 0,
        rate: r.rate ?? 0,
        discount: 0,
        image: r.image || '',
        amount: r.amount ?? 0,
      })));
      setVatIncluded(!!s.vatIncluded);
      setVatPercent(s.vatPercent ?? '');
      setAitIncluded(!!s.aitIncluded);
      setAitPercent(s.aitPercent ?? '');
      setInterestRate(s.interestRate ?? '');
      setPaid(s.paid ?? '');
      setAttachmentName(s.attachment || '');
      const pays = s.SalePayments || s.payments || [];
      setPayments(pays.map((p) => ({
        transactionId: p.transactionId || '',
        method: p.method || 'Cash',
        chequeReceiptNo: p.chequeReceiptNo || '',
        amount: p.amount ?? 0,
        date: p.date || todayISO(),
      })));
    }).catch((err) => {
      setLoadError(err.response?.data?.message || err.message || 'Could not load this sale.');
    });
    return () => { cancelled = true; };
  }, [id, isEdit, duplicateId]);

  const visibleCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => [c.name, c.code, c.mobile, c.email]
      .filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
  }, [customers, customerQuery]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(eid(c)) === String(customer)) || null,
    [customers, customer],
  );

  const subtotal = useMemo(() => rows.reduce((sum, r) => sum + lineAmount(r), 0), [rows]);
  const vatAmount = vatIncluded ? subtotal * (num(vatPercent) / 100) : 0;
  const aitAmount = aitIncluded ? subtotal * (num(aitPercent) / 100) : 0;
  const interestAmount = subtotal * (num(interestRate) / 100);
  const grandTotal = subtotal + vatAmount + aitAmount + interestAmount;
  const paymentsTotal = payments.reduce((sum, p) => sum + num(p.amount), 0);
  const received = payments.length > 0 ? paymentsTotal : num(paid);
  const dueAmount = grandTotal - received;
  const addedIds = rows.map((r) => String(r.item)).filter(Boolean);

  function addItem(it) {
    const idStr = String(eid(it));
    if (rows.some((r) => String(r.item) === idStr)) return;
    setRows((prev) => [...prev, {
      item: idStr,
      itemName: it.name || '',
      description: '',
      unit: it.unit || '',
      quantity: 1,
      rate: it.salePrice || it.purchasePrice || 0,
      discount: 0,
      image: '',
      amount: 0,
    }]);
  }
  function updateRow(i, key, value) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));
  }
  function removeRow(i) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function addPayment() {
    if (num(paymentAmount) <= 0) return;
    setPayments((prev) => [...prev, {
      transactionId: `TXN${Math.floor(100000 + Math.random() * 900000)}`,
      method: payMethod,
      chequeReceiptNo,
      amount: num(paymentAmount),
      date: paymentDate,
    }]);
    setPaymentAmount('');
    setChequeReceiptNo('');
  }
  function removePayment(i) {
    setPayments((prev) => prev.filter((_, idx) => idx !== i));
  }

  function handleCustomerCreated(created) {
    const row = created?.data || created;
    setCustomers((prev) => [row, ...prev]);
    setCustomer(String(eid(row) || row.id || ''));
    setCustomerModalOpen(false);
  }

  function validate() {
    const errs = {};
    if (!customer) errs.customer = 'Choose or add a customer.';
    if (!rows.length) errs.items = 'Add at least one item.';
    const stockErrs = {};
    rows.forEach((r, i) => {
      if (!r.item) stockErrs[i] = 'Pick an item.';
      else if (num(r.quantity) <= 0) stockErrs[i] = 'Quantity must be more than zero.';
      else if (stockById[String(r.item)] != null && num(r.quantity) > num(stockById[String(r.item)])) {
        stockErrs[i] = `Only ${stockById[String(r.item)]} in stock.`;
      }
    });
    if (Object.keys(stockErrs).length) errs.stock = stockErrs;
    if (received > grandTotal && grandTotal > 0) errs.paid = 'Received amount cannot be more than the grand total.';
    return errs;
  }

  async function handleSubmit(e) {
    e?.preventDefault();
    setTriedSave(true);
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      scrollToField(errs.customer ? 'customer' : errs.items || errs.stock ? 'items' : 'paid');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      let paymentRows = payments;
      if (paymentRows.length === 0 && num(paid) > 0) {
        paymentRows = [{
          transactionId: `TXN${Math.floor(100000 + Math.random() * 900000)}`,
          method: payMethod,
          chequeReceiptNo,
          amount: num(paid),
          date: paymentDate || date,
        }];
      }
      const payload = {
        code, date, customer, ledger, project, titleOfWork, refWoNo, content,
        items: rows.map((r) => ({
          item: r.item,
          itemName: r.itemName,
          description: r.description,
          unit: r.unit,
          quantity: num(r.quantity),
          rate: num(r.rate),
          image: r.image || '',
          amount: lineAmount(r),
        })),
        subtotal,
        vatIncluded, vatPercent: num(vatPercent), vatAmount,
        aitIncluded, aitPercent: num(aitPercent), aitAmount,
        interestRate: num(interestRate), interestAmount,
        grandTotal,
        paid: received,
        due: dueAmount,
        attachment: attachmentName,
        payments: paymentRows,
      };
      if (isEdit) await updateSale(id, payload);
      else await createSale(payload);
      navigate('/billing/item_sale_list');
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || 'Could not save this sale.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[
          { label: 'Home', to: '/dashboard' },
          { label: 'Sale list', to: '/billing/item_sale_list' },
          { label: isEdit ? 'Edit sale' : (duplicateId ? 'Duplicate sale' : 'New sale') },
        ]}
        title={isEdit ? 'Edit sale' : 'New item sale'}
        subtitle="Pick the customer, add the items, record what was received, then save."
      />

      {loadError ? <ErrorBanner message={loadError} /> : null}

      <form onSubmit={handleSubmit} className="space-y-5">
        {formError ? <ErrorBanner message={formError} /> : null}

        <StepCard step={1} title="Customer and project" hint="Customers come from Chart of Accounts (Customer contacts)." error={triedSave ? fieldErrors.customer : undefined} name="customer">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} placeholder="Search by name, code or mobile…" className={`${inputClass} pl-9`} />
            </div>
            <button type="button" onClick={() => setCustomerModalOpen(true)} className={btnOutline}>
              <UserPlus className="size-4" /> New customer
            </button>
          </div>
          {visibleCustomers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-200 bg-[#f6f7f9] px-4 py-6 text-sm text-slate-500">
              No customer contacts found. Add one to continue — this uses the same Customer accounts as the rest of billing, not the separate Customers table.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-xl border border-stone-200">
              {visibleCustomers.map((c) => {
                const active = String(eid(c)) === String(customer);
                return (
                  <button
                    key={eid(c)}
                    type="button"
                    onClick={() => setCustomer(eid(c))}
                    className={`flex w-full items-center justify-between gap-3 border-b border-stone-100 px-4 py-2.5 text-left last:border-0 ${active ? 'bg-[#f6f7f9]' : 'bg-white hover:bg-[#f6f7f9]/60'}`}
                  >
                    <span>
                      <span className="font-medium text-slate-900">{c.name}</span>
                      {c.mobile ? <span className="ml-2 text-xs text-slate-400">{c.mobile}</span> : null}
                      {c.code ? <span className="ml-2 text-xs text-slate-400">{c.code}</span> : null}
                    </span>
                    {active ? <span className="text-[11px] font-semibold text-[#0d5965]">Selected</span> : null}
                  </button>
                );
              })}
            </div>
          )}
          {triedSave && fieldErrors.customer ? <p className="mt-2 text-xs font-medium text-rose-600">{fieldErrors.customer}</p> : null}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Project">
              <select value={project} onChange={(e) => setProject(e.target.value)} className={inputClass}>
                <option value="">No project</option>
                {projects.map((p) => <option key={eid(p)} value={eid(p)}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Title / name of work">
              <input value={titleOfWork} onChange={(e) => setTitleOfWork(e.target.value)} className={inputClass} placeholder="Optional" />
            </Field>
          </div>
        </StepCard>

        <StepCard step={2} title="Items" hint="Search by name or code. Quantity cannot be more than the stock on hand." error={triedSave ? fieldErrors.items : undefined} name="items">
          <ProductPicker items={items} stockById={stockById} onAdd={addItem} addedIds={addedIds} />
          <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
            <table className="min-w-full text-sm">
              <thead className="bg-[#f6f7f9] text-slate-600">
                <tr>
                  {['Item', 'Stock', 'Qty', 'Unit', 'Rate', 'Discount', 'Amount', ''].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-400">No items yet. Search above to add one.</td></tr>
                ) : rows.map((r, i) => {
                  const stock = stockById[String(r.item)];
                  const stockErr = triedSave ? fieldErrors.stock?.[i] : undefined;
                  const over = stock != null && num(r.quantity) > num(stock);
                  return (
                    <tr key={r.item || i} className="border-t border-stone-100 align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{r.itemName || '—'}</div>
                        <input value={r.description} onChange={(e) => updateRow(i, 'description', e.target.value)} className={`${inputClass} mt-1`} placeholder="Description (optional)" />
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-600">{stock == null ? '—' : stock}</td>
                      <td className="px-3 py-2">
                        <QtyStepper value={r.quantity} onChange={(v) => updateRow(i, 'quantity', v)} min={0} error={stockErr} name={`qty-${i}`} />
                      </td>
                      <td className="px-3 py-2 text-slate-600">{r.unit || '—'}</td>
                      <td className="px-3 py-2">
                        <input type="number" min="0" step="any" value={r.rate} onChange={(e) => updateRow(i, 'rate', e.target.value)} className={`${inputClass} w-28`} />
                      </td>
                      <td className="px-3 py-2">
                        <input type="number" min="0" step="any" value={r.discount} onChange={(e) => updateRow(i, 'discount', e.target.value)} className={`${inputClass} w-24`} />
                      </td>
                      <td className={`px-3 py-2 font-semibold tabular-nums ${over ? 'text-rose-700' : 'text-slate-900'}`}>{formatBdt(lineAmount(r))}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => removeRow(i)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove item">
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {triedSave && fieldErrors.items ? <p className="mt-2 text-xs font-medium text-rose-600">{fieldErrors.items}</p> : null}
        </StepCard>

        <StepCard step={3} title="Payment" hint="VAT, AIT and interest are added to the subtotal. Record what was received today.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Include VAT">
              <label className="flex h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={vatIncluded} onChange={(e) => setVatIncluded(e.target.checked)} />
                Add VAT
              </label>
            </Field>
            <Field label="VAT %">
              <input type="number" min="0" step="any" value={vatPercent} onChange={(e) => setVatPercent(e.target.value)} className={inputClass} disabled={!vatIncluded} />
            </Field>
            <Field label="Include AIT">
              <label className="flex h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={aitIncluded} onChange={(e) => setAitIncluded(e.target.checked)} />
                Add AIT
              </label>
            </Field>
            <Field label="AIT %">
              <input type="number" min="0" step="any" value={aitPercent} onChange={(e) => setAitPercent(e.target.value)} className={inputClass} disabled={!aitIncluded} />
            </Field>
            <Field label="Interest %">
              <input type="number" min="0" step="any" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Receive ledger" hint="Stored as the sale ledger name.">
              <select value={ledger} onChange={(e) => setLedger(e.target.value)} className={inputClass}>
                {!accounts.some((a) => a.name === ledger) ? <option value={ledger}>{ledger || 'Select a ledger'}</option> : null}
                {accounts.map((a) => <option key={eid(a)} value={a.name}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Amount received" error={triedSave ? fieldErrors.paid : undefined} name="paid">
              <input type="number" min="0" step="any" value={payments.length > 0 ? received : paid} onChange={(e) => setPaid(e.target.value)} className={inputClass} readOnly={payments.length > 0} />
            </Field>
            <div className={`${cardClass} bg-[#f6f7f9] p-4`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Grand total</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#0d5965]">{formatBdt(grandTotal)}</p>
              <p className="mt-2 text-xs text-slate-500">Due {formatBdt(dueAmount)}</p>
            </div>
          </div>
          <div className="mt-4">
            <ProgressBar paid={received} due={dueAmount} total={grandTotal} />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Payment method">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className={inputClass}>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Bank">Bank</option>
              </select>
            </Field>
            <Field label="Payment date">
              <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Cheque / receipt no.">
              <input value={chequeReceiptNo} onChange={(e) => setChequeReceiptNo(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Payment amount">
              <input type="number" min="0" step="any" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} className={inputClass} />
            </Field>
            <div className="flex items-end">
              <button type="button" onClick={addPayment} className={btnOutline}><Plus className="size-4" /> Add payment</button>
            </div>
          </div>
          {payments.length > 0 ? (
            <div className="mt-3 overflow-hidden rounded-xl border border-stone-200">
              <table className="min-w-full text-sm">
                <thead className="bg-[#f6f7f9] text-slate-600">
                  <tr>
                    {['Date', 'Method', 'Receipt', 'Amount', ''].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p, i) => (
                    <tr key={p.transactionId || i} className="border-t border-stone-100">
                      <td className="px-3 py-2">{p.date}</td>
                      <td className="px-3 py-2">{p.method}</td>
                      <td className="px-3 py-2">{p.chequeReceiptNo || '—'}</td>
                      <td className="px-3 py-2 tabular-nums">{formatBdt(p.amount)}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => removePayment(i)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove payment">
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </StepCard>

        <StepCard step={4} title="Details" hint="The sale date defaults to today. Ref, notes and an attachment name are optional.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Sale date">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Reference">
              <input value={refWoNo} onChange={(e) => setRefWoNo(e.target.value)} className={inputClass} placeholder="Ref / work order no." />
            </Field>
            <Field label="Attachment name">
              <input type="file" onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')} className={inputClass} />
              {attachmentName ? <p className="mt-1 text-xs text-slate-400">{attachmentName}</p> : null}
            </Field>
            {code ? <p className="self-end text-xs text-slate-400">Sale code {code}</p> : null}
            <Field label="Notes" className="sm:col-span-2 lg:col-span-4">
              <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={3} className={inputClass} placeholder="Optional notes for this sale" />
            </Field>
          </div>
          <div className={`mt-4 ${cardClass} bg-[#f6f7f9] p-4 text-sm`}>
            <p className="font-medium text-slate-800">Review</p>
            <p className="mt-1 text-slate-600">
              {selectedCustomer ? selectedCustomer.name : 'No customer'} · {rows.length} item{rows.length === 1 ? '' : 's'} · total {formatBdt(grandTotal)} · received {formatBdt(received)}
            </p>
          </div>
        </StepCard>

        <StickyFormBar
          summary={<>Total <span className="font-semibold text-[#0d5965]">{formatBdt(grandTotal)}</span> · due {formatBdt(dueAmount)}</>}
        >
          <button type="button" onClick={() => navigate('/billing/item_sale_list')} className={btnOutline}>Cancel</button>
          <button type="submit" disabled={submitting} className={btnPrimary}>{submitting ? 'Saving…' : (isEdit ? 'Save changes' : 'Save sale')}</button>
        </StickyFormBar>
      </form>

      <CustomerQuickAdd open={customerModalOpen} onClose={() => setCustomerModalOpen(false)} onCreated={handleCustomerCreated} />
    </PageShell>
  );
}

function CustomerQuickAdd({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [chartOfGroup, setChartOfGroup] = useState('');
  const [code, setCode] = useState('');
  const [groups, setGroups] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName('');
    setMobile('');
    setChartOfGroup('');
    setError('');
    getChartOfGroupOptions().then((d) => setGroups(asList(d))).catch(() => setGroups([]));
    getNextContactCode('Customer')
      .then((res) => setCode(res?.data?.code || res?.code || ''))
      .catch(() => setCode(''));
  }, [open]);

  if (!open) return null;

  async function submit() {
    if (!name.trim() || !chartOfGroup || !code) {
      setError('Name, account group and code are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('contactType', 'Customer');
      fd.append('name', name.trim());
      fd.append('code', code);
      fd.append('chartOfGroup', chartOfGroup);
      if (mobile.trim()) fd.append('mobile', mobile.trim());
      const created = await createContact(fd);
      onCreated?.(created);
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not add this customer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-auto flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-stone-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-[#0d5965]">New customer account</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-[#f6f7f9]" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-6">
          {error ? <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div> : null}
          <Field label="Name" required>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Mobile">
            <input value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Account group" required hint="Required for a Customer contact in Chart of Accounts.">
            <select value={chartOfGroup} onChange={(e) => setChartOfGroup(e.target.value)} className={inputClass}>
              <option value="">Select a group</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.code ? `${g.code} — ${g.name}` : g.name}</option>)}
            </select>
          </Field>
          {code ? <p className="text-xs text-slate-400">Code {code}</p> : null}
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t border-stone-100 px-6 py-4">
          <button type="button" onClick={onClose} className={btnOutline}>Close</button>
          <button type="button" onClick={submit} disabled={saving} className={btnPrimary}>{saving ? 'Saving…' : 'Add customer'}</button>
        </div>
      </div>
    </div>,
    document.body
    )
  );
}
