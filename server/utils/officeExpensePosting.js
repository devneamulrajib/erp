// server/utils/officeExpensePosting.js
//
// Single place that turns an OfficeExpense into ledger entries.
//
//   approved           -> Voucher (type 'Office Expense', status 'approved') + one Dr line + one Cr line
//   pending / rejected -> nothing on the ledger (any old voucher is removed)
//
// Every function takes the caller's Sequelize transaction `t`, so the expense
// and its journal entry are saved together or not at all.
const { Op } = require('sequelize');
const {
  Voucher,
  VoucherEntry,
  VoucherApproval,
  ChartOfAccount,
  ChartOfGroup,
  BudgetCategory,
  OfficeExpense,
  PaySlip,
  EmployeeAdvance,
} = require('../models/associations');
const OfficeAccountDefault = require('../models/OfficeAccountDefault');
const {
  PAYMENT_METHODS,
  cleanMethod,
  ensurePaymentCreditAccount,
  defaultCreditNameFor,
} = require('./officeExpensePayment');

const VOUCHER_TYPE = 'Office Expense';

const cleanText = (v) => String(v ?? '').trim();

// Error that carries an HTTP status so routes can answer with it directly.
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const normName = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();

const CONTACT_TYPES = new Set(['Customer', 'Supplier', 'Investor']);
const ACCOUNT_ATTRS = ['id', 'name', 'code', 'contactType', 'chartOfGroupId'];
const GROUP_INCLUDE = {
  model: ChartOfGroup,
  as: 'chartOfGroup',
  attributes: ['id', 'name', 'section'],
  required: false,
};

const asPlain = (row) => {
  if (!row) return row;
  return typeof row.get === 'function' ? row.get({ plain: true }) : row;
};

const isContactAccount = (account) => CONTACT_TYPES.has(String(account?.contactType || ''));
const groupSection = (account) => cleanText(account?.chartOfGroup?.section || account?.section || '');
const groupName = (account) => cleanText(account?.chartOfGroup?.name || '');

function describeAccount(account) {
  const row = asPlain(account) || {};
  const code = cleanText(row.code) || `id ${row.id}`;
  const section = groupSection(row) || 'no section';
  const group = groupName(row) || 'no group';
  const type = cleanText(row.contactType) || 'Others';
  return `${code} ${cleanText(row.name)} (${section} / ${group} / ${type})`;
}

function ambiguousAccountError(name, matches) {
  const listed = (matches || []).map(describeAccount).join('; ');
  return fail(
    `More than one account is named "${name}" in Chart of Accounts: ${listed}. Rename one so the entry posts to the right account.`
  );
}

function sectionFitsSide(account, side) {
  const section = groupSection(account).toLowerCase();
  if (!section) return false;
  if (side === 'debit') return section.includes('expense');
  if (side === 'credit') {
    return section.includes('asset') || section.includes('liabilit');
  }
  return false;
}

// Choose one Chart of Accounts row from name matches.
// A unique match is always kept. Extra matches are narrowed by ledger vs
// contact, then by Chart of Group section, then by earlier postings.
// Returns { account } when one row remains, otherwise { remaining }.
function chooseAccount(matches, { side, preferredIds } = {}) {
  const rows = (matches || []).map(asPlain).filter(Boolean);
  if (rows.length <= 1) return { account: rows[0] || null, remaining: rows };

  let pool = rows;

  if (side === 'debit') {
    const books = pool.filter((a) => !isContactAccount(a));
    if (books.length) pool = books;
  } else if (side === 'credit') {
    // Office expenses can still be credited to a supplier (pay later), so
    // keep Supplier rows. Customer / Investor rows are not payment accounts.
    const payable = pool.filter((a) => !['Customer', 'Investor'].includes(String(a.contactType || '')));
    if (payable.length) pool = payable;
  } else {
    const books = pool.filter((a) => !isContactAccount(a));
    if (books.length) pool = books;
  }
  if (pool.length === 1) return { account: pool[0], remaining: pool };

  if (side === 'debit' || side === 'credit') {
    const sectionHits = pool.filter((a) => sectionFitsSide(a, side));
    if (sectionHits.length === 1) return { account: sectionHits[0], remaining: sectionHits };
    if (sectionHits.length > 1) pool = sectionHits;
  }
  if (pool.length === 1) return { account: pool[0], remaining: pool };

  const preferred = new Set((preferredIds || []).map(Number).filter((id) => id > 0));
  if (preferred.size) {
    const hist = pool.filter((a) => preferred.has(Number(a.id)));
    if (hist.length === 1) return { account: hist[0], remaining: hist };
    if (hist.length > 1) pool = hist;
  }
  if (pool.length === 1) return { account: pool[0], remaining: pool };
  return { account: null, remaining: pool.length ? pool : rows };
}

async function loadChartAccounts(t) {
  return ChartOfAccount.findAll({
    attributes: ACCOUNT_ATTRS,
    include: [GROUP_INCLUDE],
    order: [['id', 'ASC']],
    transaction: t,
  });
}

async function historicalAccountIds({ budgetCategoryId, side, t }) {
  if (!budgetCategoryId || (side !== 'debit' && side !== 'credit')) return [];
  const expenses = await OfficeExpense.findAll({
    where: {
      budgetCategoryId,
      status: 'approved',
      voucherId: { [Op.ne]: null },
    },
    attributes: ['voucherId'],
    order: [['id', 'DESC']],
    limit: 25,
    transaction: t,
  });
  const voucherIds = [...new Set(expenses.map((e) => e.voucherId).filter(Boolean))];
  if (!voucherIds.length) return [];
  const entries = await VoucherEntry.findAll({
    where: {
      voucherId: { [Op.in]: voucherIds },
      ...(side === 'debit' ? { debit: { [Op.gt]: 0 } } : { credit: { [Op.gt]: 0 } }),
    },
    attributes: ['accountId'],
    transaction: t,
  });
  return [...new Set(entries.map((e) => e.accountId).filter(Boolean))];
}

// Chart of Accounts lookup tolerant of case / extra spaces. Returns the
// exact stored name, or '' when there is no match or the remaining rows
// are still ambiguous after ledger / section / history checks.
function chartLookup(all, name, opts = {}) {
  const want = normName(name);
  if (!want) return '';
  const hits = all.filter((a) => normName(asPlain(a).name) === want);
  if (hits.length === 1) return asPlain(hits[0]).name;
  if (hits.length === 0) return '';
  const picked = chooseAccount(hits, opts);
  return picked.account ? picked.account.name : '';
}

// Public helper: the exact Chart of Accounts name for `name`, or ''.
async function resolveChartName(name, t) {
  if (!cleanText(name)) return '';
  const all = await loadChartAccounts(t);
  return chartLookup(all, name);
}

// Fill debit/credit when the client did not send them.
//   Debit : the head's default account -> the parent head's default -> a Chart
//           of Accounts account with the same name as the head.
//   Credit: the payment-channel default (Cash / Bank / Cheque).
// A default that is not in Chart of Accounts is ignored. When nothing usable
// is found, `problems` holds a plain-language message for the user.
async function applyAccountDefaults(body) {
  const method = cleanMethod(body.paymentMethod) || 'Cash';
  if (method === 'MFS' || method === 'Pay later') {
    try {
      await ensurePaymentCreditAccount({
        paymentMethod: method,
        mfsProvider: body.mfsProvider,
      });
    } catch (err) {
      console.error('Payment ledger could not be ensured:', err.message);
    }
  }

  const all = await loadChartAccounts();
  const problems = [];

  let drAccount = cleanText(body.drAccount);
  let crAccount = cleanText(body.crAccount);
  if (crAccount) {
    crAccount = chartLookup(all, crAccount, { side: 'credit' }) || crAccount;
  }

  if (!drAccount && body.budgetCategory) {
    const cat = await BudgetCategory.findByPk(body.budgetCategory);
    const parent = cat?.parentId ? await BudgetCategory.findByPk(cat.parentId) : null;
    const defaults = [cat?.defaultDrAccount, parent?.defaultDrAccount].filter((v) => cleanText(v));
    const debitOpts = { side: 'debit' };
    drAccount = defaults.map((d) => chartLookup(all, d, debitOpts)).find(Boolean)
      || chartLookup(all, cat?.name, debitOpts)
      || chartLookup(all, parent?.name, debitOpts)
      || '';
    if (!drAccount) {
      const head = cat?.name || 'this expense head';
      problems.push(defaults.length
        ? `The debit account "${cleanText(defaults[0])}" saved for "${head}" is not in Chart of Accounts. Ask an admin to choose a valid account for it in Budget Categories, or pick one under Advanced.`
        : `"${head}" has no debit account yet. Ask an admin to set one in Budget Categories, or pick one under Advanced.`);
    }
  }

  if (crAccount && (method === 'MFS' || method === 'Pay later') && !chartLookup(all, crAccount, { side: 'credit' })) {
    const ensured = await ensurePaymentCreditAccount({
      paymentMethod: method,
      mfsProvider: body.mfsProvider,
    });
    crAccount = ensured?.name || crAccount;
  }

  if (!crAccount) {
    const d = await OfficeAccountDefault.findOne();
    const saved = defaultCreditNameFor(method, d, body.mfsProvider);
    crAccount = chartLookup(all, saved, { side: 'credit' });
    if (!crAccount && (method === 'MFS' || method === 'Pay later')) {
      const ensured = await ensurePaymentCreditAccount({
        paymentMethod: method,
        mfsProvider: body.mfsProvider,
      });
      crAccount = ensured?.name || '';
    }
    if (!crAccount) {
      problems.push(cleanText(saved)
        ? `The default ${method.toLowerCase()} account "${cleanText(saved)}" is not in Chart of Accounts. Ask an admin to fix it in Budget Categories > Default payment accounts, or pick one under Advanced.`
        : `No default ${method.toLowerCase()} account is set. Ask an admin to set it in Budget Categories > Default payment accounts, or pick one under Advanced.`);
    }
  }

  return { drAccount, crAccount, problems };
}

async function findAccountId(name, label, t, opts = {}) {
  const clean = cleanText(name);
  if (!clean) throw fail(`${label} account is required`);
  const side = opts.side || (label === 'Debit' ? 'debit' : label === 'Credit' ? 'credit' : '');
  let matches = await ChartOfAccount.findAll({
    where: { name: clean },
    attributes: ACCOUNT_ATTRS,
    include: [GROUP_INCLUDE],
    order: [['id', 'ASC']],
    transaction: t,
  });
  if (matches.length === 0) {
    // No exact match: accept a name that differs only by case or extra spaces.
    const want = normName(clean);
    const all = await loadChartAccounts(t);
    matches = all.filter((a) => normName(asPlain(a).name) === want);
  }
  if (matches.length === 0) {
    throw fail(`${label} account "${clean}" was not found in Chart of Accounts. Re-select it from the dropdown.`);
  }
  // Unique name: keep the existing single-match behaviour, including a lone
  // contact row if that is the only account with this name.
  if (matches.length === 1) return asPlain(matches[0]).id;

  let picked = chooseAccount(matches, { side });
  if (!picked.account && opts.budgetCategoryId) {
    const preferredIds = await historicalAccountIds({
      budgetCategoryId: opts.budgetCategoryId,
      side,
      t,
    });
    picked = chooseAccount(matches, { side, preferredIds });
  }
  if (picked.account) return picked.account.id;
  throw ambiguousAccountError(clean, matches);
}

// Looks both accounts up. Used on every save (even while pending) so a bad
// account is caught now and not later at approval time.
async function resolveAccountIds(drAccount, crAccount, t, opts = {}) {
  const drId = await findAccountId(drAccount, 'Debit', t, { ...opts, side: 'debit' });
  const crId = await findAccountId(crAccount, 'Credit', t, { ...opts, side: 'credit' });
  return { drId, crId };
}

// OE<yy><mm><dd>-0001. Uses the highest existing suffix (not a row count) so a
// deleted voucher can never cause a duplicate number.
async function generateVoucherNo(t) {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const prefix = `OE${yy}${mm}${dd}`;
  const last = await Voucher.findOne({
    where: { voucherNo: { [Op.like]: `${prefix}-%` } },
    order: [['voucherNo', 'DESC']],
    transaction: t,
  });
  const lastSeq = last ? parseInt(String(last.voucherNo).split('-').pop(), 10) || 0 : 0;
  return `${prefix}-${String(lastSeq + 1).padStart(4, '0')}`;
}

// Payroll creates its own OfficeExpense + voucher (with its own lines). Those
// are never rebuilt here, only their voucher status is mirrored.
async function isManagedElsewhere(expense, t) {
  const [slip, advance] = await Promise.all([
    PaySlip.findOne({ where: { officeExpenseId: expense.id }, attributes: ['id'], transaction: t }),
    EmployeeAdvance.findOne({ where: { officeExpenseId: expense.id }, attributes: ['id'], transaction: t }),
  ]);
  return !!(slip || advance);
}

// Create or rebuild the voucher and its Dr/Cr lines. Marks the voucher approved.
async function postExpense(expense, user, t) {
  const amount = Number(expense.amount) || 0;
  if (!(amount > 0)) throw fail('Amount must be greater than 0');
  if (cleanText(expense.drAccount) === cleanText(expense.crAccount)) {
    throw fail('Debit and Credit accounts must be different');
  }
  const { drId, crId } = await resolveAccountIds(expense.drAccount, expense.crAccount, t, {
    budgetCategoryId: expense.budgetCategoryId,
  });

  let voucher = expense.voucherId ? await Voucher.findByPk(expense.voucherId, { transaction: t }) : null;
  if (!voucher) {
    voucher = await Voucher.create({
      voucherNo: await generateVoucherNo(t),
      type: VOUCHER_TYPE,
      date: expense.date,
      addedBy: user?.name || 'Admin',
    }, { transaction: t });
  } else {
    voucher.editedBy = user?.name || voucher.editedBy;
  }

  voucher.date = expense.date;
  voucher.narration = expense.title || '';
  voucher.reference = expense.reference;
  voucher.amount = amount;
  voucher.attachment = expense.attachment || '';
  voucher.paymentMethod = expense.paymentMethod || voucher.paymentMethod;
  voucher.status = 'approved';
  await voucher.save({ transaction: t });

  await VoucherEntry.destroy({ where: { voucherId: voucher.id }, transaction: t });
  const lines = [
    { accountId: drId, debit: amount, credit: 0, voucherId: voucher.id },
    { accountId: crId, debit: 0, credit: amount, voucherId: voucher.id },
  ];
  const totalDr = lines.reduce((s, l) => s + l.debit, 0);
  const totalCr = lines.reduce((s, l) => s + l.credit, 0);
  if (Math.abs(totalDr - totalCr) > 0.005) throw fail('Journal entry is not balanced');
  await VoucherEntry.bulkCreate(lines, { transaction: t });

  expense.voucherId = voucher.id;
  return voucher;
}

// Remove the voucher and its lines, so the expense no longer touches the ledger.
async function unpostExpense(expense, t) {
  if (!expense.voucherId) return;
  const voucherId = expense.voucherId;
  // Detach first: where officeexpenses.voucherId was created with
  // ON DELETE CASCADE (Sequelize's default for this association), deleting
  // the voucher would otherwise delete the expense row itself.
  expense.voucherId = null;
  if (expense.id) {
    await expense.constructor.update({ voucherId: null }, { where: { id: expense.id }, transaction: t });
  }
  await VoucherEntry.destroy({ where: { voucherId }, transaction: t });
  await VoucherApproval.destroy({ where: { voucherId }, transaction: t });
  await Voucher.destroy({ where: { id: voucherId }, transaction: t });
}

// The one call routes make after changing an expense: puts the ledger in line
// with expense.status. The caller must save the expense afterwards.
async function syncLedger(expense, user, t) {
  const status = String(expense.status || '').toLowerCase();

  if (await isManagedElsewhere(expense, t)) {
    if (expense.voucherId) {
      const voucherStatus = status === 'approved' ? 'approved' : status === 'rejected' ? 'rejected' : 'pending';
      await Voucher.update({ status: voucherStatus }, { where: { id: expense.voucherId }, transaction: t });
    }
    return null;
  }

  if (status === 'approved') return postExpense(expense, user, t);
  await unpostExpense(expense, t);
  return null;
}

module.exports = {
  VOUCHER_TYPE,
  PAYMENT_METHODS,
  cleanText,
  cleanMethod,
  fail,
  applyAccountDefaults,
  resolveChartName,
  resolveAccountIds,
  chooseAccount,
  chartLookup,
  describeAccount,
  isManagedElsewhere,
  postExpense,
  unpostExpense,
  syncLedger,
};