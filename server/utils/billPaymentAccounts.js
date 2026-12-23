// Validates Purchase Order / supplier bill payments against the company's
// listed Bank and Cash in Hand accounts and their live available balances.
const { BankAccount } = require('../models/associations');
const { inferAccountType } = require('./cashFlow');
const { validateCompanyAccount } = require('./investorPaymentAccounts');
const { listCompanyAccountsWithBalances } = require('./companyBankAccounts');
const { ensureBillPaymentAccountColumn } = require('./ensureBillPaymentAccount');

const METHODS = ['Cash', 'Bank', 'Cheque'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const bdt = (n) => `৳${Number(n || 0).toLocaleString('en-IN')}`;

function bad(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function normalizeMethod(method, isCheque) {
  if (isCheque || /cheque/i.test(String(method || ''))) return 'Cheque';
  if (/^bank$/i.test(String(method || '').trim()) || /bank transfer/i.test(String(method || ''))) return 'Bank';
  if (/cash/i.test(String(method || ''))) return 'Cash';
  const clean = String(method || '').trim();
  return METHODS.includes(clean) ? clean : (clean || 'Cash');
}

function paymentKey(payment) {
  return String(payment?.transactionId || '').trim();
}

async function loadAccount(id, liveById) {
  if (!id) return null;
  if (liveById[String(id)]) return liveById[String(id)];
  const row = await BankAccount.findByPk(id);
  if (!row) return null;
  const plain = row.get({ plain: true });
  return {
    ...plain,
    accountType: inferAccountType(plain),
    currentBalance: 0,
  };
}

function cleanPayment(raw, prev) {
  const method = normalizeMethod(raw?.paymentMethod || prev?.paymentMethod, raw?.isCheque ?? prev?.isCheque);
  const bankAccountId = Number(raw?.bankAccountId || prev?.bankAccountId) || null;
  return {
    transactionId: raw?.transactionId || prev?.transactionId || null,
    paymentMethod: method,
    isCheque: method === 'Cheque' || !!raw?.isCheque,
    chequeReceiptNo: raw?.chequeReceiptNo != null ? String(raw.chequeReceiptNo) : (prev?.chequeReceiptNo || ''),
    amount: round2(raw?.amount),
    date: raw?.date || prev?.date || null,
    bankAccountId,
  };
}

/**
 * Normalises incoming bill payments, keeps bankAccountId on existing rows,
 * and rejects a new payment that exceeds the selected account's live balance.
 *
 * requireCompanyAccount: when true (PO Invoice & Payment modal), every new
 * payment must pick a listed Cash / Bank account.
 */
async function prepareBillPayments({
  incoming,
  existing = [],
  requireCompanyAccount = false,
} = {}) {
  await ensureBillPaymentAccountColumn();

  const live = await listCompanyAccountsWithBalances();
  const liveById = {};
  live.forEach((account) => { liveById[String(account.id)] = account; });

  const existingByTxn = {};
  (existing || []).forEach((row) => {
    const key = paymentKey(row);
    if (key) existingByTxn[key] = row;
  });

  const prepared = [];
  const newSpend = {};

  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const prev = paymentKey(raw) ? existingByTxn[paymentKey(raw)] : null;
    const payment = cleanPayment(raw, prev);
    if (!(payment.amount > 0)) throw bad('Enter a payment amount greater than 0');

    const isNew = !prev;
    const needsAccount = requireCompanyAccount || !!payment.bankAccountId || !!prev?.bankAccountId;

    if (needsAccount) {
      if (!METHODS.includes(payment.paymentMethod)) {
        throw bad('Choose Cash, Bank or Cheque.');
      }
      if (!payment.bankAccountId) {
        throw bad(payment.paymentMethod === 'Cash'
          ? 'Choose the Cash in Hand account this payment is paid from.'
          : 'Choose the bank account this payment is paid from.');
      }
      const account = await loadAccount(payment.bankAccountId, liveById);
      const problem = validateCompanyAccount({
        method: payment.paymentMethod,
        account,
        purpose: 'payout',
      });
      if (problem) throw bad(problem.replace(/^Line \d+:\s*/, ''));
      if (payment.paymentMethod === 'Cheque' && !String(payment.chequeReceiptNo || '').trim()) {
        throw bad('Enter the cheque number.');
      }
      if (isNew) {
        newSpend[payment.bankAccountId] = round2((newSpend[payment.bankAccountId] || 0) + payment.amount);
      }
    }

    prepared.push(payment);
  }

  for (const [id, spend] of Object.entries(newSpend)) {
    const account = liveById[String(id)] || await loadAccount(id, liveById);
    const available = round2(account?.currentBalance);
    if (spend > available + 0.001) {
      throw bad(`Selected account only has ${bdt(available)} available`);
    }
  }

  return prepared;
}

async function attachPaymentAccounts(payments) {
  const rows = Array.isArray(payments) ? payments : [];
  const ids = [...new Set(rows.map((p) => Number(p.bankAccountId)).filter(Boolean))];
  if (!ids.length) {
    return rows.map((p) => {
      const plain = typeof p.get === 'function' ? p.get({ plain: true }) : { ...p };
      return { ...plain, accountName: plain.accountName || null };
    });
  }
  const accounts = await BankAccount.findAll({ where: { id: ids } });
  const names = {};
  accounts.forEach((account) => { names[account.id] = account.name; });
  return rows.map((p) => {
    const plain = typeof p.get === 'function' ? p.get({ plain: true }) : { ...p };
    return {
      ...plain,
      accountName: plain.bankAccountId ? (names[plain.bankAccountId] || null) : null,
    };
  });
}

module.exports = {
  METHODS,
  normalizeMethod,
  prepareBillPayments,
  attachPaymentAccounts,
  bdt,
  round2,
};
