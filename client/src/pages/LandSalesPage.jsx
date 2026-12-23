// Record a land sale (whole land or part of it) and the cash received.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import {
  ErrorBanner,
  PageHeader,
  PageShell,
  btnOutline,
  btnPrimary,
  cardClass,
  inputClass,
} from '../components/inventory/AdjustmentKit';
import CompanyAccountPaymentFields, { useCompanyAccounts } from '../components/CompanyAccountPaymentFields';
import { defaultAccountId } from '../utils/companyAccounts';

const money = (v) => `\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

function fmtDate(v) {
  const s = String(v || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '—';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function Field({ label, hint, children }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export default function LandSalesPage() {
  const [params, setParams] = useSearchParams();
  const saleId = params.get('sale') || '';
  const prefProjectId = params.get('projectId') || params.get('project') || '';
  const [rows, setRows] = useState([]);
  const [lands, setLands] = useState([]);
  const [options, setOptions] = useState(null);
  const [sale, setSale] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [crmClients, setCrmClients] = useState(null);
  const [form, setForm] = useState({
    projectId: '',
    whole: true,
    saleArea: '',
    buyerName: '',
    buyerId: '',
    crmClientId: '',
    salePrice: '',
    receivedNow: '',
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }),
    nextCollectionDate: '',
    note: '',
    debitAccountId: '',
    creditAccountId: '',
    paymentMethod: 'Cash',
    bankAccountId: '',
    chequeReceiptNo: '',
    chequeDate: '',
  });
  const [receive, setReceive] = useState({
    amount: '',
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }),
    debitAccountId: '',
    creditAccountId: '',
    paymentMethod: 'Cash',
    bankAccountId: '',
    chequeReceiptNo: '',
    chequeDate: '',
  });
  const { accounts, accountsError } = useCompanyAccounts('/land-sales/company-accounts');

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  async function loadList() {
    const [salesRes, optRes, projectsRes] = await Promise.all([
      api.get('/land-sales'),
      api.get('/projects/deal-options'),
      api.get('/projects', { params: { category: 'Land' } }),
    ]);
    setRows(salesRes.data || []);
    setOptions(optRes.data);
    const nextLands = Array.isArray(projectsRes.data) ? projectsRes.data : [];
    setLands(nextLands);
    if (prefProjectId && nextLands.some((p) => String(p.id) === String(prefProjectId))) {
      setForm((f) => ({ ...f, projectId: String(prefProjectId) }));
    }
    const sug = optRes.data?.suggested || {};
    setForm((f) => ({
      ...f,
      debitAccountId: f.debitAccountId || sug.cashId || '',
      creditAccountId: f.creditAccountId || sug.salesCreditId || '',
    }));
    setReceive((f) => ({
      ...f,
      debitAccountId: f.debitAccountId || sug.cashId || '',
      creditAccountId: f.creditAccountId || sug.salesCreditId || '',
    }));
    if (!sug.salesCreditId) setShowAccounts(true);
  }

  useEffect(() => {
    if (!accounts.length) return;
    setForm((f) => ({
      ...f,
      bankAccountId: f.bankAccountId || defaultAccountId(accounts, f.paymentMethod || 'Cash'),
    }));
    setReceive((f) => ({
      ...f,
      bankAccountId: f.bankAccountId || defaultAccountId(accounts, f.paymentMethod || 'Cash'),
    }));
  }, [accounts]);

  useEffect(() => {
    loadList().catch((err) => setError(err.response?.data?.message || 'Could not load land sales.'));
    api.get('/crm/clients', { params: { limit: 200 } })
      .then((res) => setCrmClients(res.data?.rows || []))
      .catch((err) => setCrmClients(err.response?.status === 403 ? null : []));
  }, [prefProjectId]);

  useEffect(() => {
    if (!saleId) {
      setSale(null);
      return;
    }
    api.get(`/land-sales/${saleId}`)
      .then((res) => setSale(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Could not open that sale.'));
  }, [saleId]);

  async function onCreate(e) {
    e.preventDefault();
    if (Number(form.receivedNow) > 0 && !form.bankAccountId) {
      setError(form.paymentMethod === 'Cash'
        ? 'Choose the Cash in Hand account this payment is received into.'
        : 'Choose the bank account this payment is received into.');
      return;
    }
    if (Number(form.receivedNow) > 0 && form.paymentMethod === 'Cheque' && !String(form.chequeReceiptNo || '').trim()) {
      setError('Enter the cheque number.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.post('/land-sales', {
        ...form,
        projectId: Number(form.projectId),
        buyerId: form.buyerId || null,
        crmClientId: form.crmClientId || null,
        whole: form.whole,
        receivedNow: form.receivedNow || 0,
        paymentMethod: form.paymentMethod,
        bankAccountId: form.bankAccountId ? Number(form.bankAccountId) : null,
        chequeReceiptNo: form.chequeReceiptNo,
        chequeDate: form.chequeDate,
      });
      if (res.data.accountingError) {
        setError(`Sale saved. The cash was not posted: ${res.data.accountingError}`);
      }
      setParams({ sale: String(res.data.id) });
      await loadList();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the sale.');
    } finally {
      setSaving(false);
    }
  }

  async function onReceive(e) {
    e.preventDefault();
    if (!receive.bankAccountId) {
      setError(receive.paymentMethod === 'Cash'
        ? 'Choose the Cash in Hand account this payment is received into.'
        : 'Choose the bank account this payment is received into.');
      return;
    }
    if (receive.paymentMethod === 'Cheque' && !String(receive.chequeReceiptNo || '').trim()) {
      setError('Enter the cheque number.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.post(`/land-sales/${sale.id}/receive`, {
        ...receive,
        bankAccountId: receive.bankAccountId ? Number(receive.bankAccountId) : null,
      });
      setSale(res.data);
      setReceive((f) => ({ ...f, amount: '', chequeReceiptNo: '', chequeDate: '' }));
      await loadList();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record the money.');
    } finally {
      setSaving(false);
    }
  }

  const books = options?.books || [];

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'Sell', to: '/sell' }, { label: 'Land sales' }]}
        title="Land sales"
        subtitle="Sell a whole land or part of it. Money received is a receipt in Accounting."
      >
        <Link to="/sell" className={btnOutline}>Sell dashboard</Link>
      </PageHeader>

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={onCreate} className={`${cardClass} space-y-4 p-5`}>
          <h2 className="text-sm font-semibold text-slate-900">1. New sale</h2>
          <Field label="Land">
            <select className={inputClass} value={form.projectId} onChange={(e) => set('projectId', e.target.value)} required>
              <option value="">Choose land</option>
              {lands.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </Field>
          <div className="flex gap-2 text-sm">
            <button type="button" className={`rounded-full px-3 py-1 ${form.whole ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600'}`} onClick={() => set('whole', true)}>Whole land</button>
            <button type="button" className={`rounded-full px-3 py-1 ${!form.whole ? 'bg-forest text-white' : 'bg-stone-100 text-slate-600'}`} onClick={() => set('whole', false)}>Part of it</button>
          </div>
          {!form.whole && (
            <Field label="Area being sold" hint="Use the same unit as the land (katha, decimal, acre or sq ft).">
              <input className={inputClass} inputMode="decimal" value={form.saleArea} onChange={(e) => set('saleArea', e.target.value)} />
            </Field>
          )}
          <Field label="Buyer">
            <input className={inputClass} value={form.buyerName} onChange={(e) => set('buyerName', e.target.value)} placeholder="Buyer’s name" />
          </Field>
          {Array.isArray(crmClients) && (
            <Field label="Link a CRM client" hint="Optional. Fills the buyer name when it is empty.">
              <select className={inputClass} value={form.crmClientId} onChange={(e) => {
                const crmClientId = e.target.value;
                const hit = crmClients.find((c) => String(c.id) === crmClientId);
                setForm((f) => ({ ...f, crmClientId, buyerName: f.buyerName || hit?.name || '' }));
              }}>
                <option value="">Not linked</option>
                {crmClients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ''}{c.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Link a customer" hint="Optional.">
            <select className={inputClass} value={form.buyerId} onChange={(e) => {
              const buyerId = e.target.value;
              const hit = (options?.buyers || []).find((b) => String(b.id) === buyerId);
              setForm((f) => ({ ...f, buyerId, buyerName: hit?.name || f.buyerName }));
            }}>
              <option value="">Not linked</option>
              {(options?.buyers || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sale price">
              <input className={inputClass} inputMode="decimal" value={form.salePrice} onChange={(e) => set('salePrice', e.target.value)} required />
            </Field>
            <Field label="Received now" hint="Leave 0 if they will pay later.">
              <input className={inputClass} inputMode="decimal" value={form.receivedNow} onChange={(e) => set('receivedNow', e.target.value)} />
            </Field>
            {Number(form.receivedNow) > 0 ? (
              <div className="col-span-2 space-y-3">
                <CompanyAccountPaymentFields
                  method={form.paymentMethod}
                  onMethodChange={(paymentMethod) => setForm((f) => ({
                    ...f,
                    paymentMethod,
                    bankAccountId: defaultAccountId(accounts, paymentMethod),
                    chequeReceiptNo: '',
                    chequeDate: '',
                  }))}
                  accountId={form.bankAccountId}
                  onAccountChange={(bankAccountId) => set('bankAccountId', bankAccountId)}
                  accounts={accounts}
                  accountsError={accountsError}
                  chequeNo={form.chequeReceiptNo}
                  onChequeNoChange={(chequeReceiptNo) => set('chequeReceiptNo', chequeReceiptNo)}
                  chequeDate={form.chequeDate}
                  onChequeDateChange={(chequeDate) => set('chequeDate', chequeDate)}
                  showAccount
                  inputClass={inputClass}
                />
              </div>
            ) : null}
            <Field label="Sale date">
              <input className={inputClass} type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label="Next collection date" hint="Optional. Used for upcoming and overdue.">
              <input className={inputClass} type="date" value={form.nextCollectionDate} onChange={(e) => set('nextCollectionDate', e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-col items-start gap-3">
            <button type="button" className="text-xs font-medium text-petrol-700" onClick={() => setShowAccounts((v) => !v)}>
              {showAccounts ? 'Hide sale income account' : 'Sale income account'}
            </button>
            {showAccounts && (
              <Field label="Sale income">
                <select className={inputClass} value={form.creditAccountId} onChange={(e) => set('creditAccountId', e.target.value)}>
                  <option value="">Choose account</option>
                  {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
            )}
            <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save sale'}</button>
          </div>
        </form>

        <div className="space-y-4">
          <section className={`${cardClass} p-5`}>
            <h2 className="text-sm font-semibold text-slate-900">Sales</h2>
            {!rows.length ? <p className="mt-3 text-sm text-slate-500">No land sales yet.</p> : (
              <ul className="mt-3 divide-y divide-stone-100">
                {rows.map((row) => (
                  <li key={row.id}>
                    <button type="button" className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm" onClick={() => setParams({ sale: String(row.id) })}>
                      <span>
                        <span className="font-medium text-slate-800">{row.code} · {row.projectName}</span>
                        <span className="block text-xs text-slate-500">{row.buyerName} · {row.whole ? 'Whole land' : 'Part'} · {fmtDate(row.date)}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block">{money(row.salePrice)}</span>
                        <span className="block text-xs text-slate-500">Due {money(row.due)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {sale && (
            <section className={`${cardClass} space-y-3 p-5`}>
              <h2 className="text-sm font-semibold text-slate-900">2. Money from {sale.buyerName}</h2>
              <p className="text-sm text-slate-600">
                {sale.code} · price {money(sale.salePrice)} · received {money(sale.received)} · still due {money(sale.due)}
              </p>
              {sale.due > 0 && (
                <form onSubmit={onReceive} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Amount received">
                    <input className={inputClass} inputMode="decimal" value={receive.amount} onChange={(e) => setReceive((f) => ({ ...f, amount: e.target.value }))} />
                  </Field>
                  <Field label="Date">
                    <input className={inputClass} type="date" value={receive.date} onChange={(e) => setReceive((f) => ({ ...f, date: e.target.value }))} />
                  </Field>
                  <div className="sm:col-span-2 space-y-3">
                    <CompanyAccountPaymentFields
                      method={receive.paymentMethod}
                      onMethodChange={(paymentMethod) => setReceive((f) => ({
                        ...f,
                        paymentMethod,
                        bankAccountId: defaultAccountId(accounts, paymentMethod),
                        chequeReceiptNo: '',
                        chequeDate: '',
                      }))}
                      accountId={receive.bankAccountId}
                      onAccountChange={(bankAccountId) => setReceive((f) => ({ ...f, bankAccountId }))}
                      accounts={accounts}
                      accountsError={accountsError}
                      chequeNo={receive.chequeReceiptNo}
                      onChequeNoChange={(chequeReceiptNo) => setReceive((f) => ({ ...f, chequeReceiptNo }))}
                      chequeDate={receive.chequeDate}
                      onChequeDateChange={(chequeDate) => setReceive((f) => ({ ...f, chequeDate }))}
                      showAccount
                      inputClass={inputClass}
                    />
                  </div>
                  <Field label="Sale income">
                    <select className={inputClass} value={receive.creditAccountId} onChange={(e) => setReceive((f) => ({ ...f, creditAccountId: e.target.value }))}>
                      <option value="">Choose account</option>
                      {books.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </Field>
                  <button type="submit" className={btnPrimary} disabled={saving}>Record receipt</button>
                </form>
              )}
              {(sale.receipts || []).length > 0 && (
                <ul className="text-xs text-slate-500">
                  {sale.receipts.map((r) => (
                    <li key={r.id}>
                      {fmtDate(r.date)} · {money(r.amount)} · {r.paymentMethod || 'Cash'}
                      {r.accountName ? ` · ${r.accountName}` : ''}
                      {r.chequeReceiptNo ? ` · ${r.chequeReceiptNo}` : ''}
                      {' · voucher '}{r.voucherId || '—'}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </PageShell>
  );
}
