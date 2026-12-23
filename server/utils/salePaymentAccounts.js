// Validates Flat / Land sale receipts against listed Bank and Cash in Hand
// accounts. Incoming money is a deposit, so available-balance overdraft
// checks used for outgoing PO payments do not apply here.
const { BankAccount } = require('../models/associations');
const { inferAccountType } = require('./cashFlow');
const { validateCompanyAccount } = require('./investorPaymentAccounts');
const { listCompanyAccountsWithBalances } = require('./companyBankAccounts');
const { ensureSalePaymentAccountColumns } = require('./ensureSalePaymentAccount');

const METHODS = ['Cash', 'Bank', 'Cheque'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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

async function accountNameMap(ids) {
  const unique = [...new Set((ids || []).map((id) => Number(id)).filter(Boolean))];
  if (!unique.length) return {};
  const accounts = await BankAccount.findAll({ where: { id: unique } });
  const names = {};
  accounts.forEach((account) => { names[account.id] = account.name; });
  return names;
}

/**
 * Normalises a sale / installment / land-sale receipt and requires a listed
 * Cash in Hand or Bank account when money is actually received.
 */
async function prepareSaleReceipt({
  paymentMethod,
  method,
  isCheque,
  bankAccountId,
  amount,
  chequeReceiptNo,
  receiptNo,
  chequeDate,
  requireAccount = true,
} = {}) {
  await ensureSalePaymentAccountColumns();

  const value = round2(amount);
  const payMethod = normalizeMethod(paymentMethod || method, isCheque);
  const reference = String(chequeReceiptNo || receiptNo || '').trim();
  const accountId = Number(bankAccountId) || null;
  const date = chequeDate ? String(chequeDate).slice(0, 10) : null;

  if (!(value > 0)) {
    return {
      paymentMethod: payMethod,
      bankAccountId: accountId,
      chequeReceiptNo: reference,
      receiptNo: reference,
      chequeDate: date,
      amount: 0,
    };
  }

  if (!METHODS.includes(payMethod)) {
    throw bad('Choose Cash, Bank or Cheque.');
  }

  if (requireAccount || accountId) {
    if (!accountId) {
      throw bad(payMethod === 'Cash'
        ? 'Choose the Cash in Hand account this payment is received into.'
        : 'Choose the bank account this payment is received into.');
    }
    const live = await listCompanyAccountsWithBalances();
    const liveById = {};
    live.forEach((account) => { liveById[String(account.id)] = account; });
    const account = await loadAccount(accountId, liveById);
    const problem = validateCompanyAccount({
      method: payMethod,
      account,
      purpose: 'receipt',
    });
    if (problem) throw bad(problem.replace(/^Line \d+:\s*/, ''));
  }

  if (payMethod === 'Cheque' && !reference) {
    throw bad('Enter the cheque number.');
  }

  return {
    paymentMethod: payMethod,
    bankAccountId: accountId,
    chequeReceiptNo: reference,
    receiptNo: reference,
    chequeDate: date,
    amount: value,
  };
}

async function attachSalePaymentAccounts(sale) {
  if (!sale) return sale;
  const plain = typeof sale.get === 'function' ? sale.get({ plain: true }) : { ...sale };
  const ids = [plain.bankAccountId];
  (plain.FlatSaleInstallments || plain.installments || []).forEach((inst) => {
    (inst.FlatSaleInstallmentPayments || inst.payments || []).forEach((payment) => {
      ids.push(payment.bankAccountId);
    });
  });
  const names = await accountNameMap(ids);
  plain.accountName = plain.bankAccountId ? (names[plain.bankAccountId] || null) : null;
  (plain.FlatSaleInstallments || []).forEach((inst) => {
    (inst.FlatSaleInstallmentPayments || []).forEach((payment) => {
      payment.accountName = payment.bankAccountId ? (names[payment.bankAccountId] || null) : null;
    });
  });
  return plain;
}

async function attachLandReceiptAccounts(receipts) {
  const rows = Array.isArray(receipts) ? receipts : [];
  const names = await accountNameMap(rows.map((row) => row.bankAccountId));
  return rows.map((row) => {
    const plain = typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
    return {
      ...plain,
      accountName: plain.bankAccountId ? (names[plain.bankAccountId] || null) : null,
    };
  });
}

module.exports = {
  METHODS,
  normalizeMethod,
  prepareSaleReceipt,
  attachSalePaymentAccounts,
  attachLandReceiptAccounts,
  accountNameMap,
  round2,
};
