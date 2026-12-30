import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Search, Trash2, UserPlus } from 'lucide-react';
import api from '../api/axios';
import { getFlats } from '../api/flat';
import { getCustomers } from '../api/customer';
import { getProjects } from '../api/project';
import { getFlatSale, getNextFlatSaleCode, createFlatSale, updateFlatSale } from '../api/flatSale';
import CustomerAddModal from '../components/CustomerAddModal';
import CompanyAccountPaymentFields, {
  paymentAccountSummary,
  useCompanyAccounts,
} from '../components/CompanyAccountPaymentFields';
import { accountsForMethod, defaultAccountId, findAccount } from '../utils/companyAccounts';
import {
  Accordion, ConfirmDialog, ErrorBanner, Field, PageHeader, PageShell, StickyFormBar, StepCard,
  Toast, btnOutline, btnPrimary, cardClass, inputClass, listOf, num, scrollToField, todayISO, useToast,
} from '../components/inventory/AdjustmentKit';
import {
  Chip, FlatLandTabs, addPeriods,
  customerName, eid, formatBdt, projectName, unitNo, unitType,
} from '../components/inventory/FlatLandKit';

function asList(data) {
  return Array.isArray(data) ? data : listOf(data);
}

const PICKER_FILTERS = [
  { id: 'All', label: 'All' },
  { id: 'Available', label: 'Available', dot: 'bg-emerald-500' },
  { id: 'Hold', label: 'Hold', dot: 'bg-sky-500' },
  { id: 'Due', label: 'Due', dot: 'bg-amber-500' },
  { id: 'Sold', label: 'Sold', dot: 'bg-rose-500' },
];

const PICKER_SORT = { Available: 0, Hold: 1, Due: 2, Sold: 3 };

const PICKER_CARD = {
  Available: {
    card: 'border-emerald-200 bg-emerald-50',
    bar: 'bg-emerald-500',
    pill: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
    price: 'text-emerald-700',
  },
  Hold: {
    card: 'border-sky-200 bg-sky-50',
    bar: 'bg-sky-500',
    pill: 'bg-sky-100 text-sky-800 ring-sky-500/20',
    price: 'text-sky-700',
  },
  Due: {
    card: 'border-amber-200 bg-amber-50',
    bar: 'bg-amber-500',
    pill: 'bg-amber-100 text-amber-900 ring-amber-500/25',
    price: 'text-amber-700',
  },
  Sold: {
    card: 'border-rose-200 bg-rose-50',
    bar: 'bg-rose-500',
    pill: 'bg-rose-100 text-rose-800 ring-rose-500/20',
    price: 'text-rose-700',
  },
};

function pickerStatusOf(unit) {
  const raw = unit?.pickerStatus;
  if (raw === 'On installment') return 'Due';
  if (raw) return raw;
  if (unit?.sale) return num(unit.dueAmount ?? unit.sale.due ?? unit.due) > 0 ? 'Due' : 'Sold';
  if (unit?.status === 'Sold') return 'Sold';
  if (unit?.status === 'Booked') return num(unit.due) > 0 ? 'Due' : 'Sold';
  if (unit?.status === 'Hold') return 'Hold';
  return 'Available';
}

function isBookableUnit(unit, { isEdit, flatId } = {}) {
  if (isEdit && String(eid(unit)) === String(flatId)) return true;
  return pickerStatusOf(unit) === 'Available';
}

function PickerStatusPill({ status }) {
  const tone = PICKER_CARD[status] || PICKER_CARD.Sold;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tone.pill}`}>
      {status}
    </span>
  );
}

function holdWhen(value) {
  const s = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function buildSchedule(count, start, frequency, totalDue) {
  const n = Math.max(0, parseInt(count, 10) || 0);
  if (n === 0) return [];
  const base = Math.round((totalDue / n) * 100) / 100;
  const rows = [];
  let allocated = 0;
  for (let i = 0; i < n; i += 1) {
    const amount = i === n - 1 ? Math.round((totalDue - allocated) * 100) / 100 : base;
    allocated += amount;
    rows.push({ date: addPeriods(start, i, frequency), type: 'Installment', amount });
  }
  return rows;
}

export default function FlatSaleForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEdit = !!id;

  const [projects, setProjects] = useState([]);
  const [flats, setFlats] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [unitQuery, setUnitQuery] = useState('');
  const [unitStatusFilter, setUnitStatusFilter] = useState('All');
  const [pendingHold, setPendingHold] = useState(null);
  const [releasingHold, setReleasingHold] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');

  const [date, setDate] = useState(todayISO());
  const [code, setCode] = useState('');
  const [bookingNo, setBookingNo] = useState('');
  const [project, setProject] = useState(() => (id ? '' : (searchParams.get('projectId') || searchParams.get('project') || '')));
  const [flatId, setFlatId] = useState(() => (id ? '' : (searchParams.get('flatId') || searchParams.get('flat') || '')));
  const [collectionOfficer, setCollectionOfficer] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [crmClients, setCrmClients] = useState(null);
  const [crmClientId, setCrmClientId] = useState('');
  const [salesBy, setSalesBy] = useState('');
  const [ledger, setLedger] = useState('Flat Sales');

  const [rate, setRate] = useState('');
  const [parking, setParking] = useState('');
  const [utilityCharge, setUtilityCharge] = useState('');
  const [otherCost, setOtherCost] = useState('');
  const [discount, setDiscount] = useState('');
  const [bookingMoney, setBookingMoney] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [bankAccountId, setBankAccountId] = useState('');
  const [chequeReceiptNo, setChequeReceiptNo] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const { accounts, accountsError } = useCompanyAccounts('/flat-sales/company-accounts');

  const [noOfInstallment, setNoOfInstallment] = useState('6');
  const [startDate, setStartDate] = useState(addPeriods(todayISO(), 1, 'monthly'));
  const [frequency, setFrequency] = useState('monthly');
  const [installments, setInstallments] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [triedSave, setTriedSave] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useToast();
  const [savedPayments, setSavedPayments] = useState([]);

  useEffect(() => {
    getProjects().then((d) => setProjects(asList(d))).catch(() => setProjects([]));
    getCustomers().then((d) => setCustomers(asList(d))).catch(() => setCustomers([]));
    api.get('/crm/clients', { params: { limit: 200 } })
      .then((res) => setCrmClients(res.data?.rows || []))
      .catch((err) => setCrmClients(err.response?.status === 403 ? null : []));
  }, []);

  const loadFlats = useCallback(async () => {
    try {
      const data = await getFlats({ includeSold: 1 });
      setFlats(asList(data));
    } catch {
      setFlats([]);
    }
  }, []);

  useEffect(() => { loadFlats(); }, [loadFlats]);

  useEffect(() => {
    if (isEdit || !flatId || !flats.length) return;
    const match = flats.find((f) => String(eid(f)) === String(flatId));
    if (!match) return;
    setProject(String(match.projectId || eid(match.project) || ''));
    if (!isBookableUnit(match, { isEdit, flatId })) {
      setFlatId('');
      return;
    }
    setRate((prev) => (prev === '' ? (match.price ?? '') : prev));
    setParking((prev) => (prev === '' ? (match.parkingCost ?? '') : prev));
    setUtilityCharge((prev) => (prev === '' ? (match.utilityCharge ?? '') : prev));
  }, [flats, flatId, isEdit]);

  useEffect(() => {
    if (isEdit) return;
    getNextFlatSaleCode().then((c) => setCode(c || '')).catch(() => {});
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;
    getFlatSale(id).then((sale) => {
      setDate(sale.date || todayISO());
      setCode(sale.code || '');
      setBookingNo(sale.bookingNo || '');
      setProject(String(sale.projectId || eid(sale.Project || sale.project) || ''));
      setFlatId(String(sale.flatId || eid(sale.Flat || sale.flat) || ''));
      setCollectionOfficer(sale.collectionOfficer || '');
      setCustomerId(String(sale.customerId || eid(sale.Customer || sale.customer || sale.ChartOfAccount) || ''));
      setCrmClientId(sale.crmClientId ? String(sale.crmClientId) : '');
      setSalesBy(sale.salesBy || '');
      setLedger(sale.ledger || 'Flat Sales');
      setAttachmentName(sale.attachment || '');
      setRate(sale.rate ?? '');
      setParking(sale.parking ?? '');
      setUtilityCharge(sale.utilityCharge ?? '');
      setOtherCost(sale.otherCost ?? '');
      setDiscount(sale.discount ?? '');
      setBookingMoney(sale.bookingMoney ?? '');
      setPaymentMethod(sale.paymentMethod || 'Cash');
      setBankAccountId(sale.bankAccountId ? String(sale.bankAccountId) : '');
      setChequeReceiptNo(sale.chequeReceiptNo || '');
      setChequeDate(sale.chequeDate || '');
      const inst = sale.FlatSaleInstallments || sale.installments || [];
      setInstallments(inst.map((r) => ({
        date: r.date || '',
        type: r.type || 'Installment',
        amount: r.amount ?? '',
      })));
      if (inst.length) setNoOfInstallment(String(inst.length));
      if (inst[0]?.date) setStartDate(String(inst[0].date).slice(0, 10));
      setSavedPayments(inst.flatMap((row) => (row.FlatSaleInstallmentPayments || []).map((payment) => ({
        ...payment,
        installmentDate: row.date,
      }))));
    }).catch((err) => {
      setLoadError(err.response?.data?.message || err.message || 'Could not load this sale.');
    });
  }, [id, isEdit]);

  useEffect(() => {
    if (!accounts.length) return;
    setBankAccountId((current) => {
      const stillValid = accountsForMethod(accounts, paymentMethod).some((row) => String(row.id) === String(current));
      return stillValid ? current : defaultAccountId(accounts, paymentMethod);
    });
  }, [accounts, paymentMethod]);

  const scopedUnits = useMemo(() => {
    let list = flats;
    if (project) list = list.filter((f) => String(f.projectId || eid(f.project)) === String(project));
    const q = unitQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((f) => [
        f.flatLandNo, f.code, f.unit, f.buyerName, f.soldTo, projectName(f, projects),
      ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
    }
    return list;
  }, [flats, project, unitQuery, projects]);

  const unitCounts = useMemo(() => {
    const counts = { All: scopedUnits.length, Available: 0, Hold: 0, Due: 0, Sold: 0 };
    scopedUnits.forEach((f) => {
      const status = pickerStatusOf(f);
      if (counts[status] != null) counts[status] += 1;
    });
    return counts;
  }, [scopedUnits]);

  const visibleUnits = useMemo(() => {
    const list = unitStatusFilter === 'All'
      ? scopedUnits
      : scopedUnits.filter((f) => pickerStatusOf(f) === unitStatusFilter);
    return [...list].sort((a, b) => {
      const byStatus = (PICKER_SORT[pickerStatusOf(a)] ?? 9) - (PICKER_SORT[pickerStatusOf(b)] ?? 9);
      if (byStatus) return byStatus;
      return String(a.flatLandNo || a.code || '').localeCompare(String(b.flatLandNo || b.code || ''), undefined, { numeric: true });
    });
  }, [scopedUnits, unitStatusFilter]);

  const selectedFlat = useMemo(
    () => flats.find((f) => String(eid(f)) === String(flatId)) || null,
    [flats, flatId],
  );

  const visibleCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => [c.name, c.code, c.mobile, c.phone]
      .filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
  }, [customers, customerQuery]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(eid(c)) === String(customerId)) || null,
    [customers, customerId],
  );

  const flatSize = selectedFlat?.size ? num(selectedFlat.size) : 0;
  const subtotal = num(rate) * flatSize;
  const grandTotal = subtotal + num(parking) + num(utilityCharge) + num(otherCost) - num(discount);
  const dueAmount = grandTotal - num(bookingMoney);
  const installmentTotal = installments.reduce((sum, r) => sum + num(r.amount), 0);

  function pickUnit(f) {
    setFlatId(eid(f));
    setProject(String(f.projectId || eid(f.project) || project || ''));
    setRate(f.price ?? '');
    setParking(f.parkingCost ?? '');
    setUtilityCharge(f.utilityCharge ?? '');
  }

  function openExistingSale(f) {
    const saleId = f.saleId || f.sale?.id;
    if (!saleId) return;
    if (pickerStatusOf(f) === 'Due') {
      const unit = f.flatLandNo || f.code || '';
      navigate(`/inventory-module/installment-report${unit ? `?unit=${encodeURIComponent(unit)}` : ''}`);
      return;
    }
    navigate(`/inventory-module/flat-sale/add/${saleId}`);
  }

  function onUnitClick(f) {
    if (isBookableUnit(f, { isEdit, flatId })) {
      pickUnit(f);
      return;
    }
    if (pickerStatusOf(f) === 'Hold') {
      setPendingHold(f);
      return;
    }
    openExistingSale(f);
  }

  async function releaseHold() {
    if (!pendingHold) return;
    setReleasingHold(true);
    try {
      await api.put(`/sell/units/${eid(pendingHold)}/hold`, { hold: false });
      setToast({ type: 'ok', message: `${unitNo(pendingHold)} is available again.` });
      setPendingHold(null);
      await loadFlats();
    } catch (err) {
      setToast({ type: 'err', message: err.response?.data?.message || 'Could not release this hold.' });
    } finally {
      setReleasingHold(false);
    }
  }

  function generateSchedule() {
    const start = startDate || addPeriods(date || todayISO(), 1, 'monthly');
    setInstallments(buildSchedule(noOfInstallment, start, frequency, dueAmount));
  }

  function updateInstallment(index, key, value) {
    setInstallments((prev) => prev.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }
  function removeInstallment(index) {
    setInstallments((prev) => prev.filter((_, i) => i !== index));
  }
  function addInstallmentRow() {
    const last = installments[installments.length - 1];
    const nextDate = last?.date ? addPeriods(last.date, 1, frequency) : (startDate || date);
    setInstallments((prev) => [...prev, { date: nextDate, type: 'Installment', amount: '' }]);
  }

  async function handleCustomerCreated(customer) {
    const selectedId = String(eid(customer) || customer.id || '');
    try {
      const list = asList(await getCustomers());
      setCustomers(list);
    } catch {
      setCustomers((prev) => [customer, ...prev.filter((c) => String(eid(c)) !== selectedId)]);
    }
    setCustomerId(selectedId);
    setCustomerQuery('');
    setToast({ type: 'ok', message: `${customer?.name || 'Customer'} added and selected.` });
  }

  function validate() {
    const errs = {};
    if (!flatId) errs.flat = 'Choose an available unit.';
    if (!project) errs.project = 'This unit needs a project.';
    if (!customerId) errs.customer = 'Choose or add a customer.';
    if (num(bookingMoney) > grandTotal && grandTotal > 0) errs.bookingMoney = 'Booking money cannot be more than the grand total.';
    if (num(bookingMoney) > 0 && !bankAccountId) {
      errs.bankAccountId = paymentMethod === 'Cash'
        ? 'Choose the Cash in Hand account this payment is received into.'
        : 'Choose the bank account this payment is received into.';
    }
    if (num(bookingMoney) > 0 && paymentMethod === 'Cheque' && !String(chequeReceiptNo || '').trim()) {
      errs.chequeReceiptNo = 'Enter the cheque number.';
    }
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
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        code, date, bookingNo, project, flat: flatId, customer: customerId,
        collectionOfficer, salesBy, ledger, attachment: attachmentName,
        rate: num(rate), parking: num(parking), utilityCharge: num(utilityCharge),
        otherCost: num(otherCost), discount: num(discount),
        bookingMoney: num(bookingMoney),
        crmClientId: crmClientId || null,
        paymentMethod,
        bankAccountId: bankAccountId ? Number(bankAccountId) : null,
        chequeReceiptNo,
        chequeDate: paymentMethod === 'Cheque' ? chequeDate : '',
        installments: installments.map((r) => ({ date: r.date, type: r.type || 'Installment', amount: num(r.amount) })),
      };
      if (isEdit) await updateFlatSale(id, payload);
      else await createFlatSale(payload);
      navigate('/inventory-module/flat-sale');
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
          { label: 'Flat/Land sale', to: '/inventory-module/flat-sale' },
          { label: isEdit ? 'Edit sale' : 'New sale' },
        ]}
        title={isEdit ? 'Edit sale' : 'Book a flat or land'}
        subtitle="Pick a unit, choose the customer, set the price and down payment, then preview the installment plan."
      >
        <FlatLandTabs />
      </PageHeader>

      {loadError ? <ErrorBanner message={loadError} /> : null}

      <form onSubmit={handleSubmit} className="space-y-5">
        {formError ? <ErrorBanner message={formError} /> : null}

        <StepCard step={1} title="Choose a unit" hint="Available units can be booked. Hold, Due, and Sold units stay visible so you can tell them apart." error={triedSave ? fieldErrors.flat || fieldErrors.project : undefined} name="flat">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Chip active={!project} onClick={() => setProject('')}>All projects</Chip>
            {projects.map((p) => (
              <Chip key={eid(p)} active={String(project) === String(eid(p))} onClick={() => setProject(eid(p))}>
                {p.name}
              </Chip>
            ))}
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={unitQuery} onChange={(e) => setUnitQuery(e.target.value)} placeholder="Search unit number…" className={`${inputClass} pl-9`} />
            </div>
          </div>
          <div className="mb-3 inline-flex max-w-full flex-wrap rounded-lg border border-stone-200 bg-[#f6f7f9] p-0.5">
            {PICKER_FILTERS.map((item) => {
              const active = unitStatusFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setUnitStatusFilter(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {item.dot ? <span className={`size-1.5 rounded-full ${item.dot}`} /> : null}
                  {item.label} ({unitCounts[item.id] || 0})
                </button>
              );
            })}
          </div>
          {visibleUnits.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-200 bg-[#f6f7f9] px-4 py-6 text-sm text-slate-500">
              No units{project ? ' in this project' : ''} match these filters. Add a unit first, or clear the filters.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {visibleUnits.map((f) => {
                const status = pickerStatusOf(f);
                const tone = PICKER_CARD[status] || PICKER_CARD.Available;
                const bookable = isBookableUnit(f, { isEdit, flatId });
                const active = bookable && String(eid(f)) === String(flatId);
                const buyer = f.buyerName || f.soldTo || f.sale?.customerName || '';
                const due = num(f.dueAmount ?? f.sale?.due ?? f.due);
                const paid = num(f.totalPaid ?? f.sale?.paid ?? f.paid);
                const total = num(f.totalPrice ?? f.sale?.grandTotal ?? f.grandTotal);
                const heldFor = f.holdFor || f.customer || '';
                const heldOn = holdWhen(f.holdAt || f.updatedAt);
                return (
                  <button
                    key={eid(f)}
                    type="button"
                    onClick={() => onUnitClick(f)}
                    className={`relative overflow-hidden rounded-xl border p-3 pl-4 text-left transition ${tone.card} ${
                      active ? 'ring-2 ring-[#0d5965]' : 'hover:border-[#0d5965]/35'
                    }`}
                  >
                    <span className={`absolute inset-y-0 left-0 w-1 ${tone.bar}`} />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{unitNo(f)}</p>
                        <p className="text-xs text-slate-500">{unitType(f)} · {projectName(f, projects)}</p>
                      </div>
                      <PickerStatusPill status={status} />
                    </div>
                    {status === 'Available' ? (
                      <>
                        <p className={`mt-2 text-sm font-semibold tabular-nums ${tone.price}`}>{formatBdt(f.grandTotal)}</p>
                        {f.size ? <p className="text-xs text-slate-400">{f.size} {unitType(f) === 'Land' ? 'units' : 'sqft'}</p> : null}
                      </>
                    ) : status === 'Hold' ? (
                      <>
                        <p className={`mt-2 text-sm font-semibold tabular-nums ${tone.price}`}>{formatBdt(f.grandTotal)}</p>
                        <p className="mt-1 text-xs text-slate-600">
                          {heldFor ? `Held for ${heldFor}` : 'On hold'}
                          {heldOn ? ` · ${heldOn}` : ''}
                        </p>
                        {f.size ? <p className="text-xs text-slate-400">{f.size} {unitType(f) === 'Land' ? 'units' : 'sqft'}</p> : null}
                      </>
                    ) : (
                      <>
                        {buyer ? <p className="mt-2 text-sm text-slate-700">{buyer}</p> : null}
                        {status === 'Due' ? (
                          <p className={`mt-1 text-sm font-semibold tabular-nums ${tone.price}`}>Due {formatBdt(due)}</p>
                        ) : (
                          <p className={`mt-1 text-sm font-medium ${tone.price}`}>Fully paid</p>
                        )}
                        <p className="text-xs tabular-nums text-slate-500">{formatBdt(paid)} paid of {formatBdt(total)}</p>
                        {f.size ? <p className="text-xs text-slate-400">{f.size} {unitType(f) === 'Land' ? 'units' : 'sqft'}</p> : null}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {triedSave && fieldErrors.flat ? <p className="mt-2 text-xs font-medium text-rose-600">{fieldErrors.flat}</p> : null}
        </StepCard>

        <StepCard step={2} title="Customer" hint="Pick an existing customer or add a new one." error={triedSave ? fieldErrors.customer : undefined} name="customer">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} placeholder="Search by name or mobile…" className={`${inputClass} pl-9`} />
            </div>
            <button type="button" onClick={() => setCustomerModalOpen(true)} className={btnOutline}>
              <UserPlus className="size-4" /> New customer
            </button>
          </div>
          {visibleCustomers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-200 bg-[#f6f7f9] px-4 py-6 text-sm text-slate-500">
              No customers found. Add one to continue.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-xl border border-stone-200">
              {visibleCustomers.map((c) => {
                const active = String(eid(c)) === String(customerId);
                return (
                  <button
                    key={eid(c)}
                    type="button"
                    onClick={() => setCustomerId(eid(c))}
                    className={`flex w-full items-center justify-between gap-3 border-b border-stone-100 px-4 py-2.5 text-left last:border-0 ${
                      active ? 'bg-[#f6f7f9]' : 'bg-white hover:bg-[#f6f7f9]/60'
                    }`}
                  >
                    <span>
                      <span className="font-medium text-slate-900">{namedSafe(c)}</span>
                      {c.mobile || c.phone ? <span className="ml-2 text-xs text-slate-400">{c.mobile || c.phone}</span> : null}
                    </span>
                    {active ? <span className="text-[11px] font-semibold text-[#0d5965]">Selected</span> : null}
                  </button>
                );
              })}
            </div>
          )}
          {triedSave && fieldErrors.customer ? <p className="mt-2 text-xs font-medium text-rose-600">{fieldErrors.customer}</p> : null}
          {Array.isArray(crmClients) && (
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Link a CRM client</span>
              <select className={inputClass} value={crmClientId} onChange={(e) => setCrmClientId(e.target.value)}>
                <option value="">Not linked</option>
                {crmClients.map((c) => (
                  <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-slate-400">Optional. The accounting customer above is still required.</span>
            </label>
          )}
        </StepCard>

        <StepCard step={3} title="Price and down payment" hint="Rate × size, plus extras, minus any discount. Booking money is collected now.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Sale date">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Rate">
              <input type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Parking">
              <input type="number" min="0" step="any" value={parking} onChange={(e) => setParking(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Utility charge">
              <input type="number" min="0" step="any" value={utilityCharge} onChange={(e) => setUtilityCharge(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Other cost">
              <input type="number" min="0" step="any" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Discount">
              <input type="number" min="0" step="any" value={discount} onChange={(e) => setDiscount(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Booking / down payment" error={triedSave ? fieldErrors.bookingMoney : undefined} name="bookingMoney">
              <input type="number" min="0" step="any" value={bookingMoney} onChange={(e) => setBookingMoney(e.target.value)} className={inputClass} />
            </Field>
            <div className="grid gap-4 sm:col-span-2 lg:col-span-4 sm:grid-cols-2">
              <CompanyAccountPaymentFields
                method={paymentMethod}
                onMethodChange={setPaymentMethod}
                accountId={bankAccountId}
                onAccountChange={setBankAccountId}
                accounts={accounts}
                accountsError={accountsError}
                chequeNo={chequeReceiptNo}
                onChequeNoChange={setChequeReceiptNo}
                chequeDate={chequeDate}
                onChequeDateChange={setChequeDate}
                showAccount
                inputClass={inputClass}
                Field={Field}
                accountError={triedSave ? fieldErrors.bankAccountId || fieldErrors.chequeReceiptNo : undefined}
              />
            </div>
            <div className={`${cardClass} bg-[#f6f7f9] p-4 sm:col-span-2`}>
              <div className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Subtotal</p>
                  <p className="mt-1 font-semibold tabular-nums">{formatBdt(subtotal)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Grand total</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#0d5965]">{formatBdt(grandTotal)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Still to schedule</p>
                  <p className="mt-1 font-semibold tabular-nums text-amber-700">{formatBdt(dueAmount)}</p>
                </div>
              </div>
              {selectedFlat ? <p className="mt-2 text-xs text-slate-400">Size {selectedFlat.size || '—'} × rate {formatBdt(rate)}</p> : null}
            </div>
          </div>
          <div className="mt-4">
            <Accordion title="More details" hint="Booking number, officers, ledger and attachment — optional.">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Booking no.">
                  <input value={bookingNo} onChange={(e) => setBookingNo(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Collection officer">
                  <input value={collectionOfficer} onChange={(e) => setCollectionOfficer(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Sold by">
                  <input value={salesBy} onChange={(e) => setSalesBy(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Ledger">
                  <input value={ledger} onChange={(e) => setLedger(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Attachment name">
                  <input value={attachmentName} onChange={(e) => setAttachmentName(e.target.value)} className={inputClass} placeholder="Optional file name" />
                </Field>
                {code ? <p className="self-end text-xs text-slate-400">Sale code {code}</p> : null}
              </div>
            </Accordion>
          </div>
        </StepCard>

        <StepCard step={4} title="Installment plan" hint="Set how many payments, when they start, and how often. You can edit any row after generating.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Number of installments">
              <input type="number" min="0" value={noOfInstallment} onChange={(e) => setNoOfInstallment(e.target.value)} className={inputClass} />
            </Field>
            <Field label="First installment date">
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Frequency">
              <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className={inputClass}>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="weekly">Weekly</option>
              </select>
            </Field>
            <div className="flex items-end">
              <button type="button" onClick={generateSchedule} className={btnPrimary}>Generate schedule</button>
            </div>
          </div>
          <div className="mt-4 overflow-hidden rounded-xl border border-stone-200">
            <table className="min-w-full text-sm">
              <thead className="bg-[#f6f7f9] text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">#</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Date</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Type</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Amount</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {installments.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-6 text-center text-sm text-slate-400">No schedule yet. Generate one, or add a row by hand.</td></tr>
                ) : installments.map((row, i) => (
                  <tr key={`${row.date}-${i}`} className="border-t border-stone-100">
                    <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                    <td className="px-3 py-2"><input type="date" value={row.date || ''} onChange={(e) => updateInstallment(i, 'date', e.target.value)} className={inputClass} /></td>
                    <td className="px-3 py-2"><input value={row.type || ''} onChange={(e) => updateInstallment(i, 'type', e.target.value)} className={inputClass} /></td>
                    <td className="px-3 py-2"><input type="number" min="0" step="any" value={row.amount} onChange={(e) => updateInstallment(i, 'amount', e.target.value)} className={inputClass} /></td>
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => removeInstallment(i)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove row">
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" onClick={addInstallmentRow} className={btnOutline}><Plus className="size-4" /> Add a row</button>
            <p className="text-slate-500">
              Schedule total <span className="font-semibold tabular-nums text-slate-800">{formatBdt(installmentTotal)}</span>
              {Math.abs(installmentTotal - dueAmount) > 0.5 ? (
                <span className="ml-2 text-amber-700">· differs from the amount still due ({formatBdt(dueAmount)})</span>
              ) : null}
            </p>
          </div>
        </StepCard>

        <StepCard step={5} title="Review" hint="Check this once, then save. The unit will be marked booked.">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Unit</dt><dd className="font-medium">{selectedFlat ? `${unitNo(selectedFlat)} · ${projectName(selectedFlat, projects)}` : '—'}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt><dd className="font-medium">{selectedCustomer ? namedSafe(selectedCustomer) : '—'}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Grand total</dt><dd className="font-semibold text-[#0d5965]">{formatBdt(grandTotal)}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Down payment</dt><dd>{formatBdt(bookingMoney)} · {paymentAccountSummary(paymentMethod, findAccount(accounts, bankAccountId)?.name)}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Installments</dt><dd>{installments.length} · {formatBdt(installmentTotal)}</dd></div>
            <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">Sale date</dt><dd>{date || '—'}</dd></div>
          </dl>
          {savedPayments.length > 0 ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-stone-200">
              <p className="bg-[#f6f7f9] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Installment collections</p>
              <table className="min-w-full text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Date</th>
                    <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Method</th>
                    <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase">Account</th>
                    <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {savedPayments.map((payment) => (
                    <tr key={payment.id} className="border-t border-stone-100">
                      <td className="px-3 py-2">{String(payment.date || '').slice(0, 10) || '—'}</td>
                      <td className="px-3 py-2">{payment.method || 'Cash'}</td>
                      <td className="px-3 py-2">{payment.accountName || '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatBdt(payment.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </StepCard>

        <StickyFormBar
          summary={<>Total <span className="font-semibold text-[#0d5965]">{formatBdt(grandTotal)}</span> · due {formatBdt(dueAmount)}</>}
        >
          <button type="button" onClick={() => navigate('/inventory-module/flat-sale')} className={btnOutline}>Cancel</button>
          <button type="submit" disabled={submitting} className={btnPrimary}>{submitting ? 'Saving…' : (isEdit ? 'Save changes' : 'Save sale')}</button>
        </StickyFormBar>
      </form>

      <CustomerAddModal open={customerModalOpen} onClose={() => setCustomerModalOpen(false)} onCreated={handleCustomerCreated} />
      <ConfirmDialog
        open={!!pendingHold}
        title="This unit is on hold"
        text={pendingHold ? [
          `${unitNo(pendingHold)} cannot be booked until the hold is released.`,
          pendingHold.holdFor || pendingHold.customer ? `Held for ${pendingHold.holdFor || pendingHold.customer}.` : '',
          holdWhen(pendingHold.holdAt || pendingHold.updatedAt) ? `Held on ${holdWhen(pendingHold.holdAt || pendingHold.updatedAt)}.` : '',
        ].filter(Boolean).join(' ') : ''}
        confirmLabel="Release hold"
        busy={releasingHold}
        onConfirm={releaseHold}
        onCancel={() => { if (!releasingHold) setPendingHold(null); }}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </PageShell>
  );
}

function namedSafe(c) {
  return customerName({ ChartOfAccount: c, customer: c }) !== '—'
    ? (c?.name || customerName({ customer: c }))
    : (c?.name || '—');
}
