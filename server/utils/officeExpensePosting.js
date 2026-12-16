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
  BudgetCategory,
  PaySlip,
  EmployeeAdvance,
} = require('../models/associations');
const OfficeAccountDefault = require('../models/OfficeAccountDefault');

const VOUCHER_TYPE = 'Office Expense';
// Bkash and Due are how the money left (or that it has not left yet).
// They are still one credit account on the voucher, same as Cash / Bank / Cheque.
const PAYMENT_METHODS = ['Cash', 'Bank', 'Cheque', 'Bkash', 'Due'];

const cleanText = (v) => String(v ?? '').trim();
const cleanMethod = (v) => (PAYMENT_METHODS.includes(v) ? v : '');

// Error that carries an HTTP status so routes can answer with it directly.
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const normName = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();

// Chart of Accounts lookup tolerant of case / extra spaces. Returns the
// exact stored name, or '' when there is no match or more than one.
function chartLookup(all, name) {
  const want = normName(name);
  if (!want) return '';
  const hits = all.filter((a) => normName(a.name) === want);
  return hits.length === 1 ? hits[0].name : '';
}

// Public helper: the exact Chart of Accounts name for `name`, or ''.
async function resolveChartName(name, t) {
  if (!cleanText(name)) return '';
  const all = await ChartOfAccount.findAll({ attributes: ['id', 'name'], transaction: t });
  return chartLookup(all, name);
}

// Which payment channel an account belongs to. Supplier contacts are "due"
// (the credit is their payable account). A name is checked only after that,
// so a supplier called "Bank Traders" is not treated as a bank.
function accountKind(account) {
  const name = String(account?.name || '');
  if (/bkash|b-kash|nagad|rocket/i.test(name)) return 'Bkash';
  if (account?.contactType === 'Supplier') return 'Due';
  if (/accounts payable|sundry creditors?|payable/i.test(name)) return 'Due';
  if (/cash/i.test(name) && !/bank/i.test(name)) return 'Cash';
  if (/bank/i.test(name)) return 'Bank';
  return '';
}

// The credit account for a payment channel, or '' when it cannot be chosen
// safely (more than one bank, more than one supplier, and no saved default).
function suggestCreditName(all, method, savedDefault) {
  const clean = PAYMENT_METHODS.includes(method) ? method : 'Cash';
  if (clean === 'Cash' || clean === 'Bank' || clean === 'Cheque') {
    const exact = chartLookup(all, savedDefault);
    if (exact) return exact;
  }
  const kind = clean === 'Cheque' ? 'Bank' : clean;
  if (kind === 'Due') {
    const generic = (all || []).filter((a) => /accounts payable|sundry creditors?/i.test(String(a.name || '')));
    if (generic.length === 1) return generic[0].name;
  }
  const hits = (all || []).filter((a) => accountKind(a) === kind);
  return hits.length === 1 ? hits[0].name : '';
}

// Fill debit/credit when the client did not send them.
//   Debit : the head's default account -> the parent head's default -> a Chart
//           of Accounts account with the same name as the head.
//   Credit: the payment-channel default (Cash / Bank / Cheque).
// A default that is not in Chart of Accounts is ignored. When nothing usable
// is found, `problems` holds a plain-language message for the user.
async function applyAccountDefaults(body) {
  const all = await ChartOfAccount.findAll({ attributes: ['id', 'name', 'contactType'] });
  const problems = [];

  let drAccount = cleanText(body.drAccount);
  let crAccount = cleanText(body.crAccount);

  if (!drAccount && body.budgetCategory) {
    const cat = await BudgetCategory.findByPk(body.budgetCategory);
    const parent = cat?.parentId ? await BudgetCategory.findByPk(cat.parentId) : null;
    const defaults = [cat?.defaultDrAccount, parent?.defaultDrAccount].filter((v) => cleanText(v));
    drAccount = defaults.map((d) => chartLookup(all, d)).find(Boolean)
      || chartLookup(all, cat?.name)
      || chartLookup(all, parent?.name)
      || '';
    if (!drAccount) {
      const head = cat?.name || 'this expense head';
      problems.push(defaults.length
        ? `The debit account "${cleanText(defaults[0])}" saved for "${head}" is not in Chart of Accounts. Ask an admin to choose a valid account for it in Budget Categories, or pick one under Advanced.`
        : `"${head}" has no debit account yet. Ask an admin to set one in Budget Categories, or pick one under Advanced.`);
    }
  }

  if (!crAccount) {
    const d = await OfficeAccountDefault.findOne();
    const method = cleanMethod(body.paymentMethod) || 'Cash';
    const saved = (method === 'Cash'
      ? d?.cashAccount
      : method === 'Cheque'
        ? d?.chequeAccount || d?.bankAccount
        : method === 'Bank'
          ? d?.bankAccount
          : '') || '';
    crAccount = suggestCreditName(all, method, saved);
    if (!crAccount) {
      const friendly = {
        Cash: 'No cash account is set. Ask an admin to set the default cash account, or pick one under Accounting view.',
        Bank: 'Choose which bank the money left, or ask an admin to set the default bank account.',
        Cheque: 'Choose which bank the cheque is drawn on, or ask an admin to set the default bank account.',
        Bkash: 'No bKash account was found in Chart of Accounts. Add one whose name contains bKash, or pick the account under Accounting view.',
        Due: 'Choose which supplier this is owed to.',
      };
      problems.push(cleanText(saved)
        ? `The default ${method.toLowerCase()} account "${cleanText(saved)}" is not in Chart of Accounts. Ask an admin to fix it in Budget Categories, or pick one under Accounting view.`
        : (friendly[method] || friendly.Cash));
    }
  }

  return { drAccount, crAccount, problems };
}

async function findAccountId(name, label, t) {
  const clean = cleanText(name);
  if (!clean) throw fail(`${label} account is required`);
  let matches = await ChartOfAccount.findAll({
    where: { name: clean },
    attributes: ['id'],
    order: [['id', 'ASC']],
    transaction: t,
  });
  if (matches.length === 0) {
    // No exact match: accept a name that differs only by case or extra spaces,
    // but only when exactly one account fits (never guess between two).
    const norm = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();
    const want = norm(clean);
    const all = await ChartOfAccount.findAll({
      attributes: ['id', 'name'],
      order: [['id', 'ASC']],
      transaction: t,
    });
    matches = all.filter((a) => norm(a.name) === want);
  }
  if (matches.length === 0) {
    throw fail(`${label} account "${clean}" was not found in Chart of Accounts. Re-select it from the dropdown.`);
  }
  if (matches.length > 1) {
    throw fail(`More than one account is named "${clean}" in Chart of Accounts. Rename one so the entry posts to the right account.`);
  }
  return matches[0].id;
}

// Looks both accounts up. Used on every save (even while pending) so a bad
// account is caught now and not later at approval time.
async function resolveAccountIds(drAccount, crAccount, t) {
  const drId = await findAccountId(drAccount, 'Debit', t);
  const crId = await findAccountId(crAccount, 'Credit', t);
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
  const { drId, crId } = await resolveAccountIds(expense.drAccount, expense.crAccount, t);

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
  accountKind,
  suggestCreditName,
  applyAccountDefaults,
  resolveChartName,
  resolveAccountIds,
  isManagedElsewhere,
  postExpense,
  unpostExpense,
  syncLedger,
};