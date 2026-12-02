import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { payInstallment } from '../api/flatSale';
import { btnOutline, btnPrimary, inputClass } from './inventory/AdjustmentKit';

export default function OverduePaymentModal({
  open, saleId, installmentId, defaultAmount, onClose, onPaid, title = 'Collect payment',
}) {
  const [method, setMethod] = useState('Cash');
  const [amount, setAmount] = useState('');
  const [receiptNo, setReceiptNo] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMethod('Cash');
    setAmount(defaultAmount != null ? String(defaultAmount) : '');
    setReceiptNo('');
    setComment('');
    setError('');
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
    setSaving(true);
    setError('');
    try {
      const updatedSale = await payInstallment(saleId, installmentId, {
        amount: numAmount,
        method,
        receiptNo,
        comment,
      });
      onPaid?.(updatedSale);
      onClose();
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not record this payment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-[#0f3d33]">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-[#f6f5f0] hover:text-slate-600" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {error ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
          ) : null}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Payment method <span className="text-rose-500">*</span></label>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputClass}>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>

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
            <label className="mb-1 block text-sm font-medium text-slate-700">Cheque / receipt no.</label>
            <input
              value={receiptNo}
              onChange={(e) => setReceiptNo(e.target.value)}
              className={inputClass}
              placeholder="Optional"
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

        <div className="flex items-center justify-end gap-3 border-t border-stone-100 px-6 py-4">
          <button type="button" onClick={onClose} className={btnOutline}>Close</button>
          <button type="button" onClick={handleSubmit} disabled={saving} className={btnPrimary}>
            {saving ? 'Saving…' : 'Record payment'}
          </button>
        </div>
      </div>
    </div>
  );
}
