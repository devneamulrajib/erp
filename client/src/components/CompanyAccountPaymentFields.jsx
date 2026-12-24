import { useEffect, useState } from 'react';
import api from '../api/axios';
import {
  accountsForMethod,
  defaultAccountId,
  findAccount,
  formatAccountMoney,
  receiveOptionLabel,
} from '../utils/companyAccounts';

export const SALE_PAY_METHODS = ['Cash', 'Bank', 'Cheque'];

function asAccountList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  for (const key of ['accounts', 'rows', 'allAccounts', 'data']) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

export function useCompanyAccounts(endpoint) {
  const [accounts, setAccounts] = useState([]);
  const [accountsError, setAccountsError] = useState('');
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  async function loadAccounts() {
    setLoadingAccounts(true);
    try {
      const res = await api.get(endpoint);
      const list = asAccountList(res.data);
      setAccounts(list);
      setAccountsError('');
      return list;
    } catch {
      setAccounts([]);
      setAccountsError('Could not load Bank & Cash accounts');
      return [];
    } finally {
      setLoadingAccounts(false);
    }
  }

  useEffect(() => {
    loadAccounts();
  }, [endpoint]);

  return { accounts, accountsError, loadingAccounts, loadAccounts };
}

export default function CompanyAccountPaymentFields({
  method,
  onMethodChange,
  accountId,
  onAccountChange,
  accounts,
  accountsError,
  chequeNo,
  onChequeNoChange,
  chequeDate,
  onChequeDateChange,
  showAccount = true,
  inputClass,
  Field,
  accountError,
  purpose = 'receive',
  preferAmount = 0,
}) {
  const methodAccounts = accountsForMethod(accounts, method);
  const selected = findAccount(accounts, accountId);

  function pickAccount(next) {
    if (Number(preferAmount) > 0) {
      const funded = accountsForMethod(accounts, next)
        .find((account) => Number(account.currentBalance) + 0.001 >= Number(preferAmount));
      if (funded) return String(funded.id);
    }
    return defaultAccountId(accounts, next);
  }

  function changeMethod(next) {
    onMethodChange(next);
    onAccountChange(pickAccount(next));
    if (next === 'Cash') {
      onChequeNoChange?.('');
      onChequeDateChange?.('');
    }
  }

  const methodButtons = (
    <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-3 gap-2">
      {SALE_PAY_METHODS.map((item) => {
        const on = method === item;
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => changeMethod(item)}
            className={`rounded-lg border px-2 py-2 text-sm font-semibold transition ${
              on
                ? 'border-[#0d5965] bg-[#0d5965] text-white'
                : 'border-stone-200 bg-white text-slate-700 hover:border-stone-300'
            }`}
          >
            {item}
          </button>
        );
      })}
    </div>
  );

  const methodField = Field ? (
    <Field label="Payment method">{methodButtons}</Field>
  ) : (
    <div className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">Payment method</span>
      {methodButtons}
    </div>
  );

  const paying = purpose === 'pay';
  const accountLabel = paying
    ? (method === 'Cash' ? 'Pay from Cash in Hand' : 'Pay from bank account')
    : (method === 'Cash' ? 'Receive into Cash in Hand' : 'Receive into bank account');
  const accountSelect = (
    <>
      <select
        value={accountId}
        onChange={(e) => onAccountChange(e.target.value)}
        className={inputClass}
      >
        <option value="">{method === 'Cash' ? 'Choose Cash in Hand' : 'Choose bank account'}</option>
        {methodAccounts.map((account) => (
          <option key={account.id} value={account.id}>
            {receiveOptionLabel(account)}
          </option>
        ))}
      </select>
      {accountsError ? <p className="mt-1 text-xs font-medium text-rose-600">{accountsError}</p> : null}
      {!accountsError && methodAccounts.length === 0 ? (
        <p className="mt-1 text-xs text-amber-700">
          {method === 'Cash'
            ? 'Add a Cash in Hand account under Accounting → Bank & Cash Accounts.'
            : 'Add a bank account under Accounting → Bank & Cash Accounts.'}
        </p>
      ) : null}
      {selected ? (
        <p className="mt-1 text-xs text-slate-500">
          Available: {formatAccountMoney(selected.currentBalance)}
        </p>
      ) : null}
      {accountError ? <p className="mt-1 text-xs font-medium text-rose-600">{accountError}</p> : null}
    </>
  );

  return (
    <>
      {methodField}
      {showAccount ? (
        Field ? (
          <Field label={accountLabel}>{accountSelect}</Field>
        ) : (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{accountLabel}</span>
            {accountSelect}
          </label>
        )
      ) : null}
      {showAccount && method === 'Bank' ? (
        Field ? (
          <Field label="Reference / Transaction No.">
            <input
              value={chequeNo}
              onChange={(e) => onChequeNoChange(e.target.value)}
              className={inputClass}
              placeholder="Optional"
            />
          </Field>
        ) : (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Reference / Transaction No.</span>
            <input
              value={chequeNo}
              onChange={(e) => onChequeNoChange(e.target.value)}
              className={inputClass}
              placeholder="Optional"
            />
          </label>
        )
      ) : null}
      {showAccount && method === 'Cheque' ? (
        <>
          {Field ? (
            <Field label="Cheque No.">
              <input
                value={chequeNo}
                onChange={(e) => onChequeNoChange(e.target.value)}
                className={inputClass}
                placeholder="Cheque number"
              />
            </Field>
          ) : (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Cheque No.</span>
              <input
                value={chequeNo}
                onChange={(e) => onChequeNoChange(e.target.value)}
                className={inputClass}
                placeholder="Cheque number"
              />
            </label>
          )}
          {Field ? (
            <Field label="Cheque Date">
              <input
                type="date"
                value={chequeDate || ''}
                onChange={(e) => onChequeDateChange(e.target.value)}
                className={inputClass}
              />
            </Field>
          ) : (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Cheque Date</span>
              <input
                type="date"
                value={chequeDate || ''}
                onChange={(e) => onChequeDateChange(e.target.value)}
                className={inputClass}
              />
            </label>
          )}
        </>
      ) : null}
    </>
  );
}

export function paymentAccountSummary(method, accountName) {
  const parts = [method || 'Cash'];
  if (accountName) parts.push(accountName);
  return parts.join(' · ');
}
