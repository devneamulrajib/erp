const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const {
  Expense, ExpenseApproval, Voucher, VoucherEntry, ChartOfAccount, Project,
} = require('../models/associations');
const {
  loadExpenseAccountScope,
  assertNonOfficeDebit,
  assertNonOfficeCredit,
  createNonOfficeExpenseAccount,
} = require('../utils/expenseAccountScope');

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

async function generateVoucherNo() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const fullPrefix = `EV${yy}${mm}${dd}`;
  const count = await Voucher.count({ where: { voucherNo: { [Op.like]: `${fullPrefix}%` } } });
  return `${fullPrefix}-${String(count + 1).padStart(4, '0')}`;
}

// drAccount/crAccount and project are stored on Expense as plain names
// (matching the dropdowns in ExpensePage.jsx), so resolve them to real
// ChartOfAccount/Project ids before writing ledger entries.
async function resolveAccountId(name) {
  if (!name) return null;
  const acc = await ChartOfAccount.findOne({ where: { name } });
  return acc ? acc.id : null;
}
async function resolveProjectId(name) {
  if (!name) return null;
  const proj = await Project.findOne({ where: { name } });
  return proj ? proj.id : null;
}

// Creates or refreshes the Voucher + 2 VoucherEntry rows backing one
// Expense record, so it posts into the general ledger (Trial Balance,
// Balance Sheet, Income Statement, Day Book). No bankId is set here —
// the Expense form has no Bank field, so these never appear in Bank
// Reconciliation or Cash/Bank Books.
async function syncExpenseVoucher(expense, req) {
  const drAccountId = await resolveAccountId(expense.drAccount);
  const crAccountId = await resolveAccountId(expense.crAccount);
  if (!drAccountId || !crAccountId) {
    throw new Error('Debit/Credit account not found in Chart of Accounts — please re-select from the dropdown');
  }
  const projectId = await resolveProjectId(expense.project);

  let voucher = expense.voucherId ? await Voucher.findByPk(expense.voucherId) : null;
  if (!voucher) {
    voucher = await Voucher.create({
      voucherNo: await generateVoucherNo(),
      type: 'Expense',
      addedBy: req.user?.name || 'Admin',
    });
    expense.voucherId = voucher.id;
  }

  voucher.date = expense.date;
  voucher.projectId = projectId;
  voucher.narration = expense.category || '';
  voucher.reference = expense.reference;
  voucher.amount = Number(expense.amount);
  voucher.attachment = expense.attachment || '';
  if (req.body?.paymentMethod) voucher.paymentMethod = String(req.body.paymentMethod).slice(0, 40);
  if (req.body?.paymentRef) voucher.chequeReceiptNo = String(req.body.paymentRef).slice(0, 80);
  await voucher.save();

  await VoucherEntry.destroy({ where: { voucherId: voucher.id } });
  await VoucherEntry.create({ accountId: drAccountId, debit: Number(expense.amount), credit: 0, voucherId: voucher.id });
  await VoucherEntry.create({ accountId: crAccountId, debit: 0, credit: Number(expense.amount), voucherId: voucher.id });

  return voucher;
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
    const { project, drAccount, crAccount, from, to } = req.query;
    const where = {};
    if (project) where.project = project;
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
    const { project, category, drAccount, crAccount, amount, reference, date } = req.body;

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

    const expense = await Expense.create({
      project: project || '',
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

    const fields = ['project', 'category', 'drAccount', 'crAccount', 'amount', 'reference', 'date'];
    if (!isNonAdmin) fields.push('status'); // Only Admin can change status directly

    fields.forEach((key) => {
      if (req.body[key] !== undefined) expense[key] = req.body[key];
    });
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

    if (expense.voucherId) {
      await Voucher.destroy({ where: { id: expense.voucherId } }); // cascades to its VoucherEntry rows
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