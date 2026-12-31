const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const { BudgetCategory } = require('../models/associations');
const OfficeAccountDefault = require('../models/OfficeAccountDefault');
const logActivity = require('../utils/activityLog');
const { resolveChartName } = require('../utils/officeExpensePosting');
const {
  ensureOfficeExpenseHeads,
  createOfficeExpenseHead,
  createOfficeExpenseGroup,
  listOfficeHeadGroups,
} = require('../utils/ensureOfficeExpenseHeads');
const {
  cleanDisplayName,
  findNameClash,
  categoryClashMessage,
  normalizeAccountName,
} = require('../utils/accountName');

const cleanAccount = (v) => {
  const s = String(v ?? '').trim();
  return s || null;
};

// A head's default debit account must be a real Chart of Accounts account.
// Returns the chart's exact name, null to clear, or throws a 400 message.
// `keep` is the value already stored: it may be sent back unchanged so a
// rename never fails because of an old bad value.
async function checkDefaultDr(value, keep) {
  const clean = cleanAccount(value);
  if (!clean) return null;
  const exact = await resolveChartName(clean);
  if (exact) return exact;
  if (keep && clean === keep) return clean;
  throw Object.assign(
    new Error(`"${clean}" is not in Chart of Accounts. Choose an account from the list.`),
    { status: 400 }
  );
}

router.get('/', auth, async (req, res) => {
  try {
    // Pull in Chart of Accounts expense heads created since the last list,
    // including accounts the owner just added under any Expense group.
    // Idempotent, so a refresh is enough.
    try {
      await ensureOfficeExpenseHeads();
    } catch (syncErr) {
      console.error('Office expense heads could not be synced:', syncErr.message);
    }
    const items = await BudgetCategory.findAll({ order: [['name', 'ASC']] });
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Credit-side defaults per payment channel (must stay above '/:id') ----
router.get('/account-defaults', auth, async (req, res) => {
  try {
    const row = await OfficeAccountDefault.findOne();
    res.json({
      cashAccount: row?.cashAccount || '',
      bankAccount: row?.bankAccount || '',
      chequeAccount: row?.chequeAccount || '',
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/account-defaults', auth, requireAdmin, async (req, res) => {
  try {
    const { cashAccount, bankAccount, chequeAccount } = req.body;
    let row = await OfficeAccountDefault.findOne();
    if (!row) row = await OfficeAccountDefault.create({});

    if (cashAccount !== undefined) row.cashAccount = cleanAccount(cashAccount);
    if (bankAccount !== undefined) row.bankAccount = cleanAccount(bankAccount);
    if (chequeAccount !== undefined) row.chequeAccount = cleanAccount(chequeAccount);
    await row.save();

    try {
      await logActivity({
        module: 'Category', action: 'Updated',
        message: 'Updated default payment accounts (cash / bank / cheque)',
        relatedType: 'OfficeAccountDefault', relatedId: row.id,
        performedBy: req.user?.name || 'Admin',
      });
    } catch { /* logging must never block a save */ }

    res.json({
      cashAccount: row.cashAccount || '',
      bankAccount: row.bankAccount || '',
      chequeAccount: row.chequeAccount || '',
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin-only: which Chart of Accounts ledgers became office heads, and why
// the rest were skipped. Same report the production migration prints.
router.get('/head-sync-report', auth, requireAdmin, async (req, res) => {
  try {
    const result = await ensureOfficeExpenseHeads({ diagnose: false });
    res.set('Cache-Control', 'no-store');
    res.json({
      created: result.created,
      linked: result.linked,
      total: result.total,
      considered: result.considered,
      skipped: result.skipped,
    });
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Expense groups a new office head can sit under, plus the default group.
router.get('/head-groups', auth, async (req, res) => {
  try {
    res.json(await listOfficeHeadGroups());
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Create an expense group from Daily Expense Entry and save it in Chart of
// Groups so a new head can sit under it.
router.post('/quick-group', auth, async (req, res) => {
  try {
    const created = await createOfficeExpenseGroup({
      name: req.body?.name,
      underId: req.body?.underId || req.body?.chartOfGroupId || null,
    });
    try {
      await logActivity({
        module: 'Category', action: 'Created',
        message: `Created expense group "${created.name}"`,
        relatedType: 'ChartOfGroup', relatedId: created.id,
        performedBy: req.user?.name || 'Admin',
      });
    } catch { /* logging must never block a save */ }
    res.status(201).json(created);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Create an office expense head from Daily Expense Entry: ledger account in
// the chosen Expense group plus the matching BudgetCategory, then return the head.
router.post('/quick-head', auth, async (req, res) => {
  try {
    const created = await createOfficeExpenseHead({
      name: req.body?.name,
      chartOfGroupId: req.body?.chartOfGroupId || req.body?.chartOfGroup || null,
      newGroupName: req.body?.newGroupName || null,
      newGroupUnderId: req.body?.newGroupUnderId || null,
    });
    try {
      await logActivity({
        module: 'Category', action: 'Created',
        message: `Created office expense head "${created.category.name}"`,
        budgetCategoryId: created.category.parentId || created.category.id,
        relatedType: 'BudgetCategory', relatedId: created.category.id,
        performedBy: req.user?.name || 'Admin',
      });
    } catch { /* logging must never block a save */ }
    res.status(201).json(created.category);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { name, description, parentId, defaultDrAccount } = req.body;
    if (!name) return res.status(400).json({ message: 'Name is required' });
    const cleanName = cleanDisplayName(name);
    const clash = findNameClash(await BudgetCategory.findAll({ attributes: ['id', 'name'] }), cleanName);
    if (clash) return res.status(409).json({ message: categoryClashMessage(clash.name) });
    const category = await BudgetCategory.create({
      name: cleanName,
      description: description || '',
      parentId: parentId || null,
      defaultDrAccount: await checkDefaultDr(defaultDrAccount),
    });

    await logActivity({
      module: 'Category', action: 'Created',
      message: `Created budget category "${category.name}"${parentId ? ' (subcategory)' : ''}`,
      budgetCategoryId: category.parentId || category.id,
      relatedType: 'BudgetCategory', relatedId: category.id,
      performedBy: req.user?.name || 'Admin',
    });

    res.status(201).json(category);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const category = await BudgetCategory.findByPk(req.params.id);
    if (!category) return res.status(404).json({ message: 'Not found' });
    const { name, description, parentId, defaultDrAccount } = req.body;
    const previousName = category.name;
    if (name !== undefined) {
      const cleanName = cleanDisplayName(name);
      if (!cleanName) return res.status(400).json({ message: 'Name is required' });
      if (normalizeAccountName(cleanName) !== normalizeAccountName(category.name)) {
        const clash = findNameClash(
          await BudgetCategory.findAll({ attributes: ['id', 'name'] }),
          cleanName,
          category.id,
        );
        if (clash) return res.status(409).json({ message: categoryClashMessage(clash.name) });
      }
      category.name = cleanName;
    }
    if (description !== undefined) category.description = description;
    if (parentId !== undefined) category.parentId = parentId || null;
    if (defaultDrAccount !== undefined) {
      category.defaultDrAccount = await checkDefaultDr(defaultDrAccount, category.defaultDrAccount);
    }
    await category.save();

    await logActivity({
      module: 'Category', action: 'Updated',
      message: name !== undefined && name !== previousName
        ? `Renamed budget category "${previousName}" to "${category.name}"`
        : `Updated budget category "${category.name}"`,
      budgetCategoryId: category.parentId || category.id,
      relatedType: 'BudgetCategory', relatedId: category.id,
      performedBy: req.user?.name || 'Admin',
    });

    res.json(category);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const category = await BudgetCategory.findByPk(req.params.id);
    if (!category) return res.status(404).json({ message: 'Not found' });

    // Don't leave orphaned subcategories pointing at a deleted parent —
    // promote them to top-level instead of silently breaking their parentId.
    await BudgetCategory.update({ parentId: null }, { where: { parentId: category.id } });

    await logActivity({
      module: 'Category', action: 'Deleted',
      message: `Deleted budget category "${category.name}"`,
      budgetCategoryId: category.parentId || category.id,
      relatedType: 'BudgetCategory', relatedId: category.id,
      performedBy: req.user?.name || 'Admin',
    });

    await category.destroy();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;