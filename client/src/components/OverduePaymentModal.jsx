import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Printer, X } from 'lucide-react';
import { downloadInstallmentReceipt, payInstallment } from '../api/flatSale';
import { btnOutline, btnPrimary, inputClass } from './inventory/AdjustmentKit';
import CompanyAccountPaymentFields, { useCompanyAccounts } from './CompanyAccountPaymentFields';
import { defaultAccountId } from '../utils/companyAccounts';

export default function OverduePaymentModal({
  open, saleId, installmentId, defaultAmount, onClose, onPaid, title = 'Collect payment',
}) {
  const [method, setMethod] = useState('Cash');
  const [bankAccountId, setBankAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [recorded, setRecorded] = useState(null); // { paymentId, amount } after a successful save
  const [downloading, setDownloading] = useState(false);
  const { accounts, accountsError, loadAccounts } = useCompanyAccounts('/flat-sales/company-accounts');

  useEffect(() => {
    if (!open) return;
    setRecorded(null);
    setMethod('Cash');
    setAmount(defaultAmount != null ? String(defaultAmount) : '');
    setReceiptNo('');
    setChequeDate('');
    setComment('');
    setError('');
    loadAccounts().then((list) => setBankAccountId(defaultAccountId(list, 'Cash')));
  }, [open, defaultAmount]);

  if (!open) return null;

  async function handleSubmit() {
    const numAmount = Number(amount);
    if (!method) {
      setError('Choose how this payment was made.');
      return;
    }
    if (!numAmount || numAmount <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!bankAccountId) {
      setError(method === 'Cash'
        ? 'Choose the Cash in Hand account this payment is received into.'
        : 'Choose the bank account this payment is received into.');
      return;
    }
    if (method === 'Cheque' && !String(receiptNo || '').trim()) {
      setError('Enter the cheque number.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updatedSale = await payInstallment(saleId, installmentId, {
        amount: numAmount,
        method,
        paymentMethod: method,
        bankAccountId: Number(bankAccountId),
        receiptNo,
        chequeDate: method === 'Cheque' ? chequeDate : '',
        comment,
      });
      onPaid?.(updatedSale);
      // Find the payment just saved so its money receipt can be printed.
      const inst = (updatedSale?.FlatSaleInstallments || []).find((i) => String(i.id) === String(installmentId));
      const payments = inst?.FlatSaleInstallmentPayments || [];
      const latest = payments.reduce((a, b) => (Number(b.id) > Number(a?.id || 0) ? b : a), null);
      setRecorded({ paymentId: latest?.id || null, amount: numAmount });
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not record this payment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleReceipt() {
    setDownloading(true);
    setError('');
    try {
      await downloadInstallmentReceipt(saleId, installmentId, recorded?.paymentId);
    } catch {
      setError('Could not create the money receipt. You can print it later from the installment list.');
    } finally {
      setDownloading(false);
    }
  }

  if (recorded) {
    return createPortal(
      <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto bg-black/40 p-4">
        <div className="my-auto w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-xl">
          <div className="space-y-3 p-6 text-center">
            <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
            <h2 className="text-lg font-semibold text-[#0d5965]">Payment recorded</h2>
            <p className="text-sm text-slate-600">
              ৳{Number(recorded.amount).toLocaleString('en-IN')} collected. Print or download the money receipt for the buyer.
            </p>
            {error ? <p className="text-sm text-rose-700">{error}</p> : null}
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-stone-100 px-6 py-4">
            <button type="button" onClick={onClose} className={btnOutline}>Done</button>
            <button type="button" onClick={handleReceipt} disabled={downloading} className={btnPrimary}>
              <Printer size={16} className="mr-1.5 inline" />
              {downloading ? 'Preparing…' : 'Money receipt (PDF)'}
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="my-auto flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-stone-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-[#0d5965]">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-[#f6f7f9] hover:text-slate-600" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
          {error ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
          ) : null}

          <CompanyAccountPaymentFields
            method={method}
            onMethodChange={setMethod}
            accountId={bankAccountId}
            onAccountChange={setBankAccountId}
            accounts={accounts}
            accountsError={accountsError}
            chequeNo={receiptNo}
            onChequeNoChange={setReceiptNo}
            chequeDate={chequeDate}
            onChequeDateChange={setChequeDate}
            showAccount
            inputClass={inputClass}
          />

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Amount <span className="text-rose-500">*</span></label>
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
              placeholder="Amount"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Comment</label>
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className={inputClass}
              placeholder="Optional note"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-stone-100 px-6 py-4">
          <button type="button" onClick={onClose} className={btnOutline}>Close</button>
          <button type="button" onClick={handleSubmit} disabled={saving} className={btnPrimary}>
            {saving ? 'Saving…' : 'Record payment'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
