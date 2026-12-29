// Keeps Office Expense heads in BudgetCategory in step with Chart of Accounts.
// Office Expense Entry lists BudgetCategory rows, not ledger accounts, so a
// head created only in Chart of Accounts would otherwise never appear.
//
// An office spending account is an active expense ledger under Office /
// Indirect / Administrative expense groups (and their sub-groups). Income,
// asset, liability, contact, payment, and project-cost accounts are skipped.
const sequelize = require('../config/db');
const {
  norm,
  groupsById,
  isContactAccount,
  isPaymentAccount,
  isExpenseSection,
  isIncomeSection,
  isOfficeGroup,
  nextAccountCode,
} = require('./expenseAccountScope');
const { groupCostCategory, normalizeCostCategory } = require('./projectCostCategory');

const PREFERRED_GROUP_NAMES = [
  'office expenses',
  'office expense',
  'indirect expenses',
  'indirect expense',
  'administrative expenses',
  'administrative expense',
  'admin expenses',
];

const cleanText = (v) => String(v ?? '').trim();
const asPlain = (row) => {
  if (!row) return row;
  return typeof row.get === 'function' ? row.get({ plain: true }) : row;
};

let inflight = null;

async function tableName(candidates) {
  const names = (Array.isArray(candidates) ? candidates : [candidates]).map((n) => String(n).toLowerCase());
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN (${names.map(() => '?').join(',')})`,
    { replacements: names }
  );
  return rows[0]?.name || null;
}

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] }
  );
  return rows[0] || null;
}

async function ensureDefaultDrAccountColumn() {
  const table = await tableName(['budgetcategories', 'budget_categories']);
  if (!table) return false;
  if (await columnInfo(table, 'defaultDrAccount')) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`defaultDrAccount\` VARCHAR(255) NULL`);
  console.log(`[migration] added ${table}.defaultDrAccount`);
  return true;
}

function isProjectCostAccount(account, byId) {
  const row = asPlain(account) || {};
  if (normalizeCostCategory(row.costCategory)) return true;
  const group = asPlain(row.chartOfGroup)
    || (row.chartOfGroupId != null ? byId.get(Number(row.chartOfGroupId)) : null);
  return !!groupCostCategory(group, byId);
}

function isOfficeSpendingAccount(account, byId) {
  const row = asPlain(account);
  if (!row?.name) return false;
  if (isContactAccount(row)) return false;
  if (isPaymentAccount(row)) return false;
  if (isIncomeSection(row, byId)) return false;
  if (!isExpenseSection(row, byId)) return false;
  if (isProjectCostAccount(row, byId)) return false;
  const group = asPlain(row.chartOfGroup)
    || (row.chartOfGroupId != null ? byId.get(Number(row.chartOfGroupId)) : null);
  return isOfficeGroup(group, byId);
}

function findCategoryByName(categories, name) {
  const wanted = norm(name);
  if (!wanted) return null;
  return (categories || []).find((c) => norm(c.name) === wanted) || null;
}

async function loadChartRows() {
  const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const [accounts, groups] = await Promise.all([
    ChartOfAccount.findAll({
      include: [{
        model: ChartOfGroup,
        as: 'chartOfGroup',
        attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
      }],
    }),
    ChartOfGroup.findAll({ attributes: ['id', 'code', 'name', 'section', 'underId', 'costCategory'] }),
  ]);
  return { accounts, groups, byId: groupsById(groups) };
}

async function nextGroupCode() {
  const ChartOfGroup = require('../models/ChartOfGroup');
  const groups = await ChartOfGroup.findAll({ attributes: ['code'] });
  const numeric = groups
    .map((g) => parseInt(g.code, 10))
    .filter((n) => Number.isFinite(n));
  let code = String((numeric.length ? Math.max(...numeric) : 500) + 1).padStart(4, '0');
  const used = new Set(groups.map((g) => String(g.code)));
  while (used.has(code)) code = String(Number(code) + 1).padStart(4, '0');
  return code;
}

async function ensureExpenseRoot() {
  const ChartOfGroup = require('../models/ChartOfGroup');
  let root = await ChartOfGroup.findOne({ where: { name: 'Expense' } });
  if (!root) root = await ChartOfGroup.findOne({ where: { name: 'Expenses' } });
  if (!root) root = await ChartOfGroup.findOne({ where: { section: 'Expense', underId: null } });
  if (!root) {
    root = await ChartOfGroup.create({
      code: '500',
      name: 'Expense',
      underId: null,
      section: 'Expense',
    });
  }
  return root;
}

async function ensureOfficeExpenseGroup() {
  const ChartOfGroup = require('../models/ChartOfGroup');
  const groups = await ChartOfGroup.findAll();
  const byId = groupsById(groups);
  const preferred = PREFERRED_GROUP_NAMES
    .map((wanted) => groups.find((g) => norm(g.name) === wanted))
    .find(Boolean);
  if (preferred) return preferred;

  const officeLike = groups.find((g) => isOfficeGroup(g, byId) && !/^expenses?$/i.test(g.name || ''));
  if (officeLike) return officeLike;

  const root = await ensureExpenseRoot();
  return ChartOfGroup.create({
    code: await nextGroupCode(),
    name: 'Office Expenses',
    underId: root.id,
    section: root.section || 'Expense',
  });
}

async function linkOrCreateCategory(account, categories) {
  const BudgetCategory = require('../models/BudgetCategory');
  const name = cleanText(account.name).replace(/\s+/g, ' ');
  const existing = findCategoryByName(categories, name);
  if (existing) {
    if (!cleanText(existing.defaultDrAccount)) {
      existing.defaultDrAccount = name;
      await existing.save();
    }
    return { category: existing, created: false };
  }
  const category = await BudgetCategory.create({
    name,
    description: '',
    parentId: null,
    defaultDrAccount: name,
  });
  categories.push(category);
  return { category, created: true };
}

async function syncOfficeHeadForAccount(account) {
  if (!account) return null;
  await ensureDefaultDrAccountColumn();
  const { byId } = await loadChartRows();
  const populated = asPlain(account);
  if (!populated.chartOfGroup && populated.chartOfGroupId) {
    populated.chartOfGroup = byId.get(Number(populated.chartOfGroupId)) || null;
  }
  if (!isOfficeSpendingAccount(populated, byId)) return null;
  const BudgetCategory = require('../models/BudgetCategory');
  const categories = await BudgetCategory.findAll();
  const { category } = await linkOrCreateCategory(populated, categories);
  return category;
}

async function ensureOfficeExpenseHeads() {
  if (inflight) return inflight;
  inflight = (async () => {
    await ensureDefaultDrAccountColumn();
    const BudgetCategory = require('../models/BudgetCategory');
    const { accounts, byId } = await loadChartRows();
    const categories = await BudgetCategory.findAll();
    let created = 0;
    let linked = 0;
    for (const account of accounts) {
      if (!isOfficeSpendingAccount(account, byId)) continue;
      const result = await linkOrCreateCategory(account, categories);
      if (result.created) created += 1;
      else linked += 1;
    }
    return { created, linked, total: categories.length };
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function createOfficeExpenseHead({ name }) {
  const { ChartOfAccount, ChartOfGroup, BudgetCategory } = require('../models/associations');
  const cleanName = cleanText(name).replace(/\s+/g, ' ');
  if (!cleanName) {
    const err = new Error('Head name is required');
    err.status = 400;
    throw err;
  }

  await ensureDefaultDrAccountColumn();
  const { accounts, byId } = await loadChartRows();
  const clash = accounts.find((a) => norm(a.name) === norm(cleanName) && !isContactAccount(a));
  if (clash) {
    if (!isOfficeSpendingAccount(clash, byId)) {
      const err = new Error(`"${clash.name}" already exists and is not an office expense account.`);
      err.status = 409;
      throw err;
    }
    const categories = await BudgetCategory.findAll();
    const { category } = await linkOrCreateCategory(clash, categories);
    return { category, account: clash, createdAccount: false };
  }

  const group = await ensureOfficeExpenseGroup();
  const created = await ChartOfAccount.create({
    chartOfGroupId: group.id,
    code: await nextAccountCode(),
    name: cleanName,
    openingBalance: 0,
    isDefault: false,
    contactType: 'Others',
  });
  const populated = await ChartOfAccount.findByPk(created.id, {
    include: [{
      model: ChartOfGroup,
      as: 'chartOfGroup',
      attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
    }],
  });
  const categories = await BudgetCategory.findAll();
  const { category } = await linkOrCreateCategory(populated, categories);
  return { category, account: populated, createdAccount: true };
}

module.exports = {
  isOfficeSpendingAccount,
  isProjectCostAccount,
  ensureDefaultDrAccountColumn,
  ensureOfficeExpenseGroup,
  ensureOfficeExpenseHeads,
  syncOfficeHeadForAccount,
  createOfficeExpenseHead,
};
