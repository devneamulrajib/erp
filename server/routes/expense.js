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
} = require('../utils/expenseAccountScope');
const { resolveProjectLink } = require('../utils/projectLink');
const { syncExpense, unpost } = require('../utils/operationalPosting');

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
    const { project, projectId, category, drAccount, crAccount, amount, reference, date } = req.body;

    if (!drAccount || !crAccount || !amount) {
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
    const expense = await Expense.create({
      project: link.project || '',
      projectId: link.projectId,
      category: category || '',
      drAccount,
      crAccount,
      amount: Number(amount),
      reference: reference || await generateReference(),
      date: date || Date.now(),
      addedBy: req.user?.name || 'Admin',
      attachment: req.file ? `/uploads/expenses/${req.file.filename}` : '',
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

    const fields = ['project', 'projectId', 'category', 'drAccount', 'crAccount', 'amount', 'reference', 'date'];
    if (!isNonAdmin) fields.push('status'); // Only Admin can change status directly

    fields.forEach((key) => {
      if (req.body[key] !== undefined) expense[key] = req.body[key];
    });
    const link = await resolveProjectLink({ projectId: expense.projectId, project: expense.project });
    expense.projectId = link.projectId;
    expense.project = link.project || expense.project || '';
    try {
      await assertNonOfficeDebit(expense.drAccount);
      await assertNonOfficeCredit(expense.crAccount);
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