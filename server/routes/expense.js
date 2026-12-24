const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const {
  Expense, ExpenseApproval, Voucher, VoucherEntry,
} = require('../models/associations');
const {
  loadExpenseAccountScope,
  assertNonOfficeDebit,
  assertNonOfficeCredit,
  createNonOfficeExpenseAccount,
  createNonOfficeExpenseGroup,
  groupsById,
} = require('../utils/expenseAccountScope');
const { resolveProjectLink } = require('../utils/projectLink');
const { syncExpense, unpost, listedCashAccount } = require('../utils/operationalPosting');
const { listCompanyAccountsWithBalances } = require('../utils/companyBankAccounts');
const { validateCompanyAccount } = require('../utils/investorPaymentAccounts');
const {
  expenseCostCategory,
  normalizeCostCategory,
} = require('../utils/projectCostCategory');
const { ChartOfGroup } = require('../models/associations');

const uploadDir = path.join(__dirname, '..', 'uploads', 'expenses');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});
const upload = multer({ storage });

async function generateReference() {
  const count = await Expense.count();
  return `EXP${String(count + 1).padStart(5, '0')}`;
}

// Creates or refreshes the Voucher + 2 VoucherEntry rows backing one
// Expense record, so it posts into the general ledger (Trial Balance,
// Balance Sheet, Income Statement, Day Book). Pending / rejected expenses
// stay off the approved books. bankId is filled from the Paid From account
// when that account is a Bank/Cash book.
async function syncExpenseVoucher(expense, req) {
  return syncExpense(expense, { addedBy: req.user?.name || 'Admin' });
}

function normalizePayMethod(method) {
  if (/cheque/i.test(String(method || ''))) return 'Cheque';
  if (/bank/i.test(String(method || ''))) return 'Bank';
  if (/cash/i.test(String(method || ''))) return 'Cash';
  return String(method || '').trim();
}

async function resolvePaidFrom({ bankAccountId, paymentMethod, crAccount, amount }) {
  const id = Number(bankAccountId) || null;
  if (!id) return { crAccount, bankAccountId: null, paymentMethod: paymentMethod || null };

  const method = normalizePayMethod(paymentMethod) || 'Cash';
  if (!['Cash', 'Bank', 'Cheque'].includes(method)) {
    const err = new Error('Choose Cash, Bank or Cheque.');
    err.status = 400;
    throw err;
  }
  const live = await listCompanyAccountsWithBalances();
  const account = live.find((row) => String(row.id) === String(id));
  const problem = validateCompanyAccount({ method, account, purpose: 'payout' });
  if (problem) {
    const err = new Error(problem.replace(/^Line \d+:\s*/, ''));
    err.status = 400;
    throw err;
  }
  const spend = Number(amount) || 0;
  if (spend > (Number(account.currentBalance) || 0) + 0.001) {
    const err = new Error(`Selected account only has ৳${Number(account.currentBalance || 0).toLocaleString('en-IN')} available`);
    err.status = 400;
    throw err;
  }
  const listed = await listedCashAccount(id, method);
  return {
    crAccount: listed.ledger?.name || account.name,
    bankAccountId: id,
    paymentMethod: method,
  };
}

async function resolveExpenseCategory(drAccount, requested) {
  const stored = normalizeCostCategory(requested);
  if (stored) return stored;
  const account = await assertNonOfficeDebit(drAccount);
  const groups = await ChartOfGroup.findAll();
  return expenseCostCategory(
    { drAccount, costCategory: account.costCategory },
    { account, group: account.chartOfGroup, groupsById: groupsById(groups) },
  );
}

const listInclude = [
  { model: ExpenseApproval },
];

// GET /next-code
router.get('/next-code', auth, async (req, res) => {
  try {
    res.json({ code: await generateReference() });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /entry-options — Spent-on heads for project/site/company expenses only.
router.get('/entry-options', auth, async (req, res) => {
  try {
    res.json(await loadExpenseAccountScope());
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Listed Bank / Cash in Hand accounts with live balances, for Expense Entry.
router.get('/company-accounts', auth, async (req, res) => {
  try {
    res.json(await listCompanyAccountsWithBalances());
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /quick-account — add a non-office expense head from Expense Entry.
router.post('/quick-account', auth, async (req, res) => {
  try {
    const created = await createNonOfficeExpenseAccount({
      name: req.body?.name,
      chartOfGroupId: req.body?.chartOfGroupId || req.body?.chartOfGroup,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// POST /quick-group — add a non-office expense group from Expense Entry.
router.post('/quick-group', auth, async (req, res) => {
  try {
    const created = await createNonOfficeExpenseGroup({
      name: req.body?.name,
      costCategory: req.body?.costCategory,
    });
    res.status(201).json(created);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// GET /
router.get('/', auth, async (req, res) => {
  try {
    const { project, projectId, drAccount, crAccount, from, to } = req.query;
    const where = {};
    if (projectId) where.projectId = projectId;
    else if (project) {
      where[Op.or] = [{ project }, { projectId: project }];
    }
    if (drAccount) where.drAccount = drAccount;
    if (crAccount) where.crAccount = crAccount;
    if (from || to) {
      where.date = {};
      if (from) where.date[Op.gte] = new Date(from);
      if (to) where.date[Op.lte] = new Date(to);
    }

    const expenses = await Expense.findAll({
      where,
      include: listInclude,
      order: [['createdAt', 'DESC']],
    });
    res.json(expenses);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /:id
router.get('/:id', auth, async (req, res) => {
  try {
    const expense = await Expense.findByPk(req.params.id, { include: listInclude });
    if (!expense) return res.status(404).json({ message: 'Not found' });
    res.json(expense);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /
// Tells admins (bell + phone push) about a new request from a non-admin user. Never throws.
const notifyAdminOfRequest = (req, ...args) => {
  if (['superadmin', 'admin'].includes(req.user?.role)) return;
  Promise.resolve()
    .then(() => require('../utils/notify').notifyAdmin(...args))
    .catch((e) => console.error('notifyAdmin failed:', e.message));
};

router.post('/', auth, upload.single('attachment'), async (req, res) => {
  try {
    const {
      project, projectId, category, drAccount, amount, reference, date,
      bankAccountId, paymentMethod, costCategory,
    } = req.body;
    let { crAccount } = req.body;

    if (!drAccount || !amount) {
      return res.status(400).json({ message: 'Debit account, Credit account and Amount are required' });
    }

    let paid;
    try {
      paid = await resolvePaidFrom({ bankAccountId, paymentMethod, crAccount, amount });
      crAccount = paid.crAccount;
    } catch (payErr) {
      return res.status(payErr.status || 400).json({ message: payErr.message });
    }

    if (!crAccount) {
      return res.status(400).json({ message: 'Debit account, Credit account and Amount are required' });
    }
    if (String(drAccount).trim() === String(crAccount).trim()) {
      return res.status(400).json({ message: 'The expense account and the account the money leaves must be different.' });
    }
    try {
      await assertNonOfficeDebit(drAccount);
      await assertNonOfficeCredit(crAccount);
    } catch (scopeErr) {
      return res.status(scopeErr.status || 400).json({ message: scopeErr.message });
    }

    const link = await resolveProjectLink({ projectId, project });
    let resolvedCategory = '';
    try {
      resolvedCategory = await resolveExpenseCategory(drAccount, costCategory);
    } catch {
      resolvedCategory = normalizeCostCategory(costCategory) || '';
    }

    const isAdmin = ['superadmin', 'admin'].includes(req.user?.role);
    // Expense Entry pays from a listed Bank / Cash account and posts at once
    // so the project cost breakdown updates with the saved voucher.
    const postNow = !!paid.bankAccountId || isAdmin;

    const expense = await Expense.create({
      project: link.project || '',
      projectId: link.projectId,
      category: category || '',
      costCategory: resolvedCategory || null,
      drAccount,
      crAccount,
      amount: Number(amount),
      reference: reference || await generateReference(),
      date: date || Date.now(),
      addedBy: req.user?.name || 'Admin',
      attachment: req.file ? `/uploads/expenses/${req.file.filename}` : '',
      bankAccountId: paid.bankAccountId,
      paymentMethod: paid.paymentMethod || paymentMethod || null,
      status: postNow ? 'approved' : 'pending',
    });

    notifyAdminOfRequest(
      req,
      'ExpenseRequest',
      `New expense ${expense.reference} by ${req.user?.name || 'Staff'}: ৳${Number(expense.amount).toLocaleString()}${expense.category ? ` (${expense.category})` : ''}`.slice(0, 250),
      'Expense',
      expense.id,
    );

    try {
      await syncExpenseVoucher(expense, req);
      await expense.save();
    } catch (voucherErr) {
      // Expense itself was saved; surface the ledger-posting failure separately
      // so the user knows the books aren't in sync for this record.
      return res.status(201).json({ ...expense.toJSON(), ledgerWarning: voucherErr.message });
    }

    res.status(201).json(expense);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /:id
router.put('/:id', auth, upload.single('attachment'), async (req, res) => {
  try {
    const expense = await Expense.findByPk(req.params.id);
    if (!expense) return res.status(404).json({ message: 'Not found' });

    // RESTRICTION: Non-admin cannot edit approved expenses
    const isNonAdmin = !['superadmin', 'admin'].includes(req.user?.role);
    if (isNonAdmin && String(expense.status).toLowerCase() === 'approved') {
      return res.status(403).json({ message: 'Approved expenses cannot be edited by an Accountant. Contact Admin.' });
    }

    const fields = ['project', 'projectId', 'category', 'costCategory', 'drAccount', 'crAccount', 'amount', 'reference', 'date', 'bankAccountId', 'paymentMethod'];
    if (!isNonAdmin) fields.push('status'); // Only Admin can change status directly

    fields.forEach((key) => {
      if (req.body[key] !== undefined) expense[key] = req.body[key];
    });
    const link = await resolveProjectLink({ projectId: expense.projectId, project: expense.project });
    expense.projectId = link.projectId;
    expense.project = link.project || expense.project || '';
    try {
      if (req.body.bankAccountId) {
        const paid = await resolvePaidFrom({
          bankAccountId: req.body.bankAccountId,
          paymentMethod: req.body.paymentMethod || expense.paymentMethod,
          crAccount: expense.crAccount,
          amount: expense.amount,
        });
        expense.crAccount = paid.crAccount;
        expense.bankAccountId = paid.bankAccountId;
        expense.paymentMethod = paid.paymentMethod;
      }
      await assertNonOfficeDebit(expense.drAccount);
      await assertNonOfficeCredit(expense.crAccount);
      expense.costCategory = await resolveExpenseCategory(expense.drAccount, expense.costCategory);
    } catch (scopeErr) {
      return res.status(scopeErr.status || 400).json({ message: scopeErr.message });
    }
    if (req.file) expense.attachment = `/uploads/expenses/${req.file.filename}`;

    // If an Accountant edits a rejected expense, reset it back to 'pending'
    if (isNonAdmin && String(expense.status).toLowerCase() === 'rejected') {
      expense.status = 'pending';
    }

    await expense.save();

    try {
      await syncExpenseVoucher(expense, req);
      await expense.save();
    } catch (voucherErr) {
      return res.json({ ...expense.toJSON(), ledgerWarning: voucherErr.message });
    }

    res.json(expense);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const expense = await Expense.findByPk(req.params.id);
    if (!expense) return res.status(404).json({ message: 'Not found' });

    // RESTRICTION: Non-admin cannot delete approved expenses
    const isNonAdmin = !['superadmin', 'admin'].includes(req.user?.role);
    if (isNonAdmin && String(expense.status).toLowerCase() === 'approved') {
      return res.status(403).json({ message: 'Approved expenses cannot be deleted by an Accountant. Contact Admin.' });
    }

    await unpost('expense', expense.id);
    if (expense.voucherId) {
      await VoucherEntry.destroy({ where: { voucherId: expense.voucherId } });
      await Voucher.destroy({ where: { id: expense.voucherId } });
    }
    await expense.destroy();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /:id/duplicate
router.post('/:id/duplicate', auth, async (req, res) => {
  try {
    const original = await Expense.findByPk(req.params.id);
    if (!original) return res.status(404).json({ message: 'Not found' });
    try {
      await assertNonOfficeDebit(original.drAccount);
      await assertNonOfficeCredit(original.crAccount);
    } catch (scopeErr) {
      return res.status(scopeErr.status || 400).json({ message: scopeErr.message });
    }

    const copy = original.toJSON();
    delete copy.id;
    delete copy.createdAt;
    delete copy.updatedAt;
    delete copy.voucherId;
    copy.reference = await generateReference();
    copy.date = Date.now();
    copy.status = 'pending';

    const created = await Expense.create(copy);
    // Note: approvals are intentionally not duplicated (matches original behavior of resetting to [])

    try {
      await syncExpenseVoucher(created, req);
      await created.save();
    } catch (voucherErr) {
      return res.status(201).json({ ...created.toJSON(), ledgerWarning: voucherErr.message });
    }

    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;