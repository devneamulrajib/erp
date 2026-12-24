import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import {
  closeProject,
  getProjectSettlement,
  payProjectInvestor,
  saveProjectProfitShare,
} from '../api/project';
import CompanyAccountPaymentFields, { useCompanyAccounts } from './CompanyAccountPaymentFields';
import { accountsForMethod, findAccount } from '../utils/companyAccounts';
import { btnOutline, btnPrimary, cardClass, inputClass } from './inventory/AdjustmentKit';

const money = (v) => `${Number(v) < 0 ? '-' : ''}\u09f3${Math.abs(Number(v) || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export default function ProjectCloseoutModal({ projectId, open, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [amount, setAmount] = useState('');
  const [profitShare, setProfitShare] = useState('');
  const [method, setMethod] = useState('Bank');
  const [accountId, setAccountId] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(todayISO());
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const { accounts, accountsError } = useCompanyAccounts('/investor-management/company-banks');

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    setError('');
    try {
      const res = await getProjectSettlement(projectId);
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load investor settlement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, projectId]);

  const paying = useMemo(
    () => (data?.investors || []).find((r) => Number(r.investmentId) === Number(payingId)) || null,
    [data, payingId],
  );
  const selected = findAccount(accounts, accountId);
  const available = selected ? Number(selected.currentBalance) || 0 : 0;
  const payAmount = Number(amount) || 0;
  const overAvailable = payAmount > 0 && selected && payAmount > available + 0.001;

  function accountFor(nextMethod, needed) {
    const list = accountsForMethod(accounts, nextMethod);
    const funded = list.find((account) => Number(account.currentBalance) + 0.001 >= Number(needed || 0));
    return String((funded || list[0] || {}).id || '');
  }

  function startPay(row) {
    setPayingId(row.investmentId);
    setAmount(String(row.payableNow || ''));
    setProfitShare(String(row.profitShare ?? ''));
    setMethod('Bank');
    setAccountId(accountFor('Bank', row.payableNow));
    setChequeNo('');
    setReferenceNo('');
    setPaymentDate(todayISO());
    setError('');
  }

  function changeMethod(next) {
    setMethod(next);
    setAccountId(accountFor(next, payAmount || paying?.payableNow));
    if (next === 'Cash') {
      setChequeNo('');
      setChequeDate(todayISO());
    }
  }

  async function saveShare(row) {
    setBusy(true);
    setError('');
    try {
      const res = await saveProjectProfitShare(projectId, {
        investmentId: row.investmentId,
        profitShare: profitShare === '' ? null : Number(profitShare),
      });
      setData(res.data);
      const next = (res.data.investors || []).find((r) => Number(r.investmentId) === Number(row.investmentId));
      if (next) setAmount(String(next.payableNow || ''));
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the profit share.');
    } finally {
      setBusy(false);
    }
  }

  async function submitPay(e) {
    e.preventDefault();
    if (!paying) return;
    if (!(payAmount > 0)) {
      setError('Enter a payment amount greater than 0.');
      return;
    }
    if (!accountId) {
      setError(method === 'Cash' ? 'Choose the Cash in Hand account to pay from.' : 'Choose the bank account to pay from.');
      return;
    }
    if (overAvailable) {
      setError(`${selected.name} only has ${money(available)} available.`);
      return;
    }
    if (method === 'Cheque' && !String(chequeNo).trim()) {
      setError('Enter the cheque number.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (String(profitShare) !== String(paying.profitShare)) {
        await saveProjectProfitShare(projectId, { investmentId: paying.investmentId, profitShare: Number(profitShare) });
      }
      const res = await payProjectInvestor(projectId, {
        investmentId: paying.investmentId,
        amount: payAmount,
        profitShare: profitShare === '' ? undefined : Number(profitShare),
        method,
        bankAccountId: Number(accountId),
        chequeNo,
        chequeDate,
        referenceNo,
        paymentDate,
      });
      setData(res.data.settlement);
      setPayingId(null);
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record this payment.');
    } finally {
      setBusy(false);
    }
  }

  async function markClosed() {
    setBusy(true);
    setError('');
    try {
      const res = await closeProject(projectId);
      setData(res.data);
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not close this project.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto p-4">
      <button type="button" className="absolute inset-0 bg-slate-900/40" aria-label="Close" onClick={busy ? undefined : onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="close-project-title" className={`${cardClass} relative z-10 my-6 w-full max-w-5xl p-6`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="close-project-title" className="text-base font-semibold text-slate-900">Close project</h3>
            <p className="mt-1 text-sm text-slate-500">
              Settle each investor, then mark the project Completed. Payable now is principal plus profit share, minus amounts already paid.
            </p>
          </div>
          <button type="button" className="rounded-lg p-1 text-slate-400 hover:bg-stone-50 hover:text-slate-700" onClick={onClose} aria-label="Close dialog">
            <X className="size-4" />
          </button>
        </div>

        {loading ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading settlement…</p>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">Net profit</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">{money(data?.totals?.netProfit)}</p>
              </div>
              <div className="rounded-xl border border-stone-200 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">Principal</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">{money(data?.totals?.principal)}</p>
              </div>
              <div className="rounded-xl border border-stone-200 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">Already paid</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">{money(data?.totals?.alreadyPaid)}</p>
              </div>
              <div className="rounded-xl border border-stone-200 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">Payable now</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">{money(data?.totals?.payableNow)}</p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">{data?.profitBasis?.source}. Share uses {data?.profitBasis?.shareField}.</p>

            <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Investor</th>
                    <th className="px-3 py-2 text-right">Principal</th>
                    <th className="px-3 py-2 text-right">Share</th>
                    <th className="px-3 py-2 text-right">Profit share</th>
                    <th className="px-3 py-2 text-right">Paid out</th>
                    <th className="px-3 py-2 text-right">Payable now</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {(data?.investors || []).length === 0 ? (
                    <tr><td colSpan={8} className="px-3 py-6 text-center text-sm text-slate-500">No investors on this project. You can mark it Completed.</td></tr>
                  ) : (data.investors.map((row) => (
                    <tr key={row.investmentId} className="border-b border-stone-100 last:border-0">
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-800">{row.investorName}</p>
                        <p className="text-xs text-slate-400">{row.investmentCode} · {row.profitShareLabel}</p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(row.principal)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{Number(row.sharePercent || 0).toLocaleString('en-BD', { maximumFractionDigits: 2 })}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(row.profitShare)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(row.alreadyPaid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{money(row.payableNow)}</td>
                      <td className="px-3 py-2 text-slate-600">{row.settlementStatus}</td>
                      <td className="px-3 py-2 text-right">
                        {row.payableNow > 0.005 ? (
                          <button type="button" className={`${btnOutline} h-8 text-xs`} onClick={() => startPay(row)}>Pay</button>
                        ) : (
                          <span className="text-xs text-slate-400">Settled</span>
                        )}
                      </td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>

            {paying && (
              <form onSubmit={submitPay} className="mt-4 space-y-3 rounded-xl border border-stone-200 p-4">
                <p className="text-sm font-semibold text-slate-800">Pay {paying.investorName}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Profit share</span>
                    <input className={inputClass} type="number" min="0" step="0.01" value={profitShare} onChange={(e) => setProfitShare(e.target.value)} />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Payable amount</span>
                    <input className={inputClass} type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Payment date</span>
                    <input className={inputClass} type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                  </label>
                </div>
                <CompanyAccountPaymentFields
                  purpose="pay"
                  preferAmount={payAmount || paying?.payableNow}
                  method={method}
                  onMethodChange={changeMethod}
                  accountId={accountId}
                  onAccountChange={setAccountId}
                  accounts={accounts}
                  accountsError={accountsError}
                  chequeNo={method === 'Cheque' ? chequeNo : referenceNo}
                  onChequeNoChange={method === 'Cheque' ? setChequeNo : setReferenceNo}
                  chequeDate={chequeDate}
                  onChequeDateChange={setChequeDate}
                  inputClass={inputClass}
                />
                {overAvailable && (
                  <p className="text-sm text-rose-700">{selected.name} only has {money(available)} available.</p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className={btnOutline} onClick={() => saveShare(paying)} disabled={busy}>Save profit share</button>
                  <button type="button" className={btnOutline} onClick={() => setPayingId(null)} disabled={busy}>Cancel</button>
                  <button type="submit" className={btnPrimary} disabled={busy || overAvailable}>
                    {busy && <Loader2 className="size-4 animate-spin" />}
                    Record payment
                  </button>
                </div>
              </form>
            )}

            {(data?.investors || []).some((r) => (r.payments || []).length) && (
              <div className="mt-4">
                <h4 className="mb-2 text-sm font-semibold text-slate-800">Settlement history</h4>
                <div className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Investor</th>
                        <th className="px-3 py-2">Payment</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.investors || []).flatMap((row) => (row.payments || []).map((p) => (
                        <tr key={p.id} className="border-b border-stone-100 last:border-0">
                          <td className="px-3 py-2">{String(p.paymentDate || '').slice(0, 10)}</td>
                          <td className="px-3 py-2">{row.investorName}</td>
                          <td className="px-3 py-2">{p.paymentCode}</td>
                          <td className="px-3 py-2">{[p.paymentMethod, ...(p.accounts || [])].filter(Boolean).join(' · ')}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{money(p.amount)}</td>
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose} disabled={busy}>Close</button>
          {data?.closed ? (
            <span className="inline-flex h-10 items-center text-sm text-slate-500">This project is Completed.</span>
          ) : (
            <button type="button" className={btnPrimary} onClick={markClosed} disabled={busy || loading || !data?.canClose}>
              Mark Completed
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
