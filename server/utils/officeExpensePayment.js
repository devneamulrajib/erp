// Payment channels for Office Expense, including MFS (bKash / Nagad) and
// Pay later (credit / due). Missing MFS or payable ledgers are created so
// posting always has a real Chart of Accounts credit account.
const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
const { nextAccountCode } = require('./expenseAccountScope');
const { normalizeAccountName, cleanDisplayName } = require('./accountName');

const PAYMENT_METHODS = ['Cash', 'Bank', 'Cheque', 'MFS', 'Pay later'];
const MFS_PROVIDERS = ['bKash', 'Nagad'];
const PAYABLE_LEDGER_NAME = 'Office Expense Payable';

const cleanText = (v) => String(v ?? '').trim();

function cleanMethod(value) {
  const raw = cleanText(value);
  if (!raw) return '';
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (lower === 'cash') return 'Cash';
  if (lower === 'bank' || lower === 'bank transfer') return 'Bank';
  if (lower === 'cheque' || lower === 'check') return 'Cheque';
  if (lower === 'mfs') return 'MFS';
  if (lower === 'pay later' || lower === 'paylater' || lower === 'credit' || lower === 'due') return 'Pay later';
  return PAYMENT_METHODS.includes(raw) ? raw : '';
}

function cleanMfsProvider(value) {
  const raw = cleanText(value).toLowerCase();
  if (raw === 'bkash' || raw === 'b-kash' || raw === 'b kash') return 'bKash';
  if (raw === 'nagad') return 'Nagad';
  return MFS_PROVIDERS.includes(cleanText(value)) ? cleanText(value) : '';
}

function paymentStatusFor(method) {
  return cleanMethod(method) === 'Pay later' ? 'due' : 'paid';
}

function formatPaymentLabel(expense) {
  const method = cleanMethod(expense?.paymentMethod) || cleanText(expense?.paymentMethod);
  if (method === 'MFS') {
    const provider = cleanMfsProvider(expense?.mfsProvider);
    return provider ? `MFS · ${provider}` : 'MFS';
  }
  if (method === 'Pay later') return 'Pay later (due)';
  return method || '';
}

async function findAccountByName(name) {
  const wanted = normalizeAccountName(name);
  if (!wanted) return null;
  const rows = await ChartOfAccount.findAll();
  return rows.find((row) => normalizeAccountName(row.name) === wanted) || null;
}

async function findGroupByName(names) {
  const wanted = (Array.isArray(names) ? names : [names]).map(normalizeAccountName).filter(Boolean);
  const groups = await ChartOfGroup.findAll();
  return groups.find((g) => wanted.includes(normalizeAccountName(g.name))) || null;
}

async function ensureRootGroup({ name, section, codePrefix }) {
  let root = await findGroupByName([name, `${name}s`]);
  if (root) return root;
  const groups = await ChartOfGroup.findAll({ attributes: ['code'] });
  const used = new Set(groups.map((g) => String(g.code)));
  let code = String(codePrefix);
  let n = 1;
  while (used.has(code)) {
    code = `${codePrefix}${n}`;
    n += 1;
  }
  return ChartOfGroup.create({
    code,
    name,
    underId: null,
    section,
  });
}

async function ensureChildGroup({ name, parent, section, codeHint }) {
  const existing = await findGroupByName(name);
  if (existing) return existing;
  const groups = await ChartOfGroup.findAll({ attributes: ['code'] });
  const used = new Set(groups.map((g) => String(g.code)));
  let code = String(codeHint);
  let n = 1;
  while (used.has(code)) {
    code = `${codeHint}${n}`;
    n += 1;
  }
  return ChartOfGroup.create({
    code,
    name,
    underId: parent.id,
    section: parent.section || section,
  });
}

async function ensureLedger({ name, group }) {
  const existing = await findAccountByName(name);
  if (existing) return existing;
  return ChartOfAccount.create({
    chartOfGroupId: group.id,
    code: await nextAccountCode(),
    name: cleanDisplayName(name),
    openingBalance: 0,
    isDefault: false,
    contactType: 'Others',
  });
}

async function ensureMfsLedger(provider) {
  const name = cleanMfsProvider(provider) || 'bKash';
  const existing = await findAccountByName(name);
  if (existing) return existing;
  const assets = await ensureRootGroup({ name: 'Assets', section: 'Assets', codePrefix: '100' });
  const cashLike = await findGroupByName(['Cash in Hand', 'Cash', 'MFS', 'Mobile Banking'])
    || await ensureChildGroup({
      name: 'MFS',
      parent: assets,
      section: 'Assets',
      codeHint: '130',
    });
  return ensureLedger({ name, group: cashLike });
}

async function ensurePayableLedger() {
  const existing = await findAccountByName(PAYABLE_LEDGER_NAME)
    || await findAccountByName('Accrued Expenses')
    || await findAccountByName('Accounts Payable');
  if (existing) return existing;
  const liability = await ensureRootGroup({ name: 'Liability', section: 'Liability', codePrefix: '200' });
  const payableGroup = await findGroupByName(['Current Liabilities', 'Payables', 'Sundry Creditors'])
    || await ensureChildGroup({
      name: 'Current Liabilities',
      parent: liability,
      section: 'Liability',
      codeHint: '210',
    });
  return ensureLedger({ name: PAYABLE_LEDGER_NAME, group: payableGroup });
}

async function ensurePaymentCreditAccount({ paymentMethod, mfsProvider } = {}) {
  const method = cleanMethod(paymentMethod);
  if (method === 'MFS') return ensureMfsLedger(mfsProvider);
  if (method === 'Pay later') return ensurePayableLedger();
  return null;
}

function defaultCreditNameFor(method, defs, mfsProvider) {
  const cleaned = cleanMethod(method);
  if (cleaned === 'Cash') return defs?.cashAccount || '';
  if (cleaned === 'Cheque') return defs?.chequeAccount || defs?.bankAccount || '';
  if (cleaned === 'Bank') return defs?.bankAccount || '';
  if (cleaned === 'MFS') return cleanMfsProvider(mfsProvider) || '';
  if (cleaned === 'Pay later') return PAYABLE_LEDGER_NAME;
  return defs?.cashAccount || '';
}

module.exports = {
  PAYMENT_METHODS,
  MFS_PROVIDERS,
  PAYABLE_LEDGER_NAME,
  cleanMethod,
  cleanMfsProvider,
  paymentStatusFor,
  formatPaymentLabel,
  ensureMfsLedger,
  ensurePayableLedger,
  ensurePaymentCreditAccount,
  defaultCreditNameFor,
};
