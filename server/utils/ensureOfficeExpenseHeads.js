// Keeps Office Expense heads in BudgetCategory in step with Chart of Accounts.
// Office Expense Entry lists BudgetCategory rows, not ledger accounts, so a
// head created only in Chart of Accounts would otherwise never appear.
//
// An office spending account is an active expense ledger under any Expense
// group, at any depth (Office Expenses, Transportation & Communication Cost,
// and so on). Income, asset, liability, contact, payment, and project-cost
// accounts are skipped.
const sequelize = require('../config/db');
const {
  norm,
  groupsById,
  isContactAccount,
  isPaymentAccount,
  isExpenseSection,
  isIncomeSection,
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

function isProjectCostGroup(group, byId) {
  return !!groupCostCategory(asPlain(group), byId);
}

function isOfficeSpendingAccount(account, byId) {
  const row = asPlain(account);
  if (!row?.name) return false;
  if (isContactAccount(row)) return false;
  if (isPaymentAccount(row)) return false;
  if (isIncomeSection(row, byId)) return false;
  if (!isExpenseSection(row, byId)) return false;
  if (isProjectCostAccount(row, byId)) return false;
  return true;
}

function isOfficeHeadGroup(group, byId) {
  const row = asPlain(group);
  if (!row?.id) return false;
  if (!isExpenseSection({ chartOfGroup: row, chartOfGroupId: row.id }, byId)) return false;
  if (isProjectCostGroup(row, byId)) return false;
  return true;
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

  const officeLike = groups.find((g) => isOfficeHeadGroup(g, byId) && !/^expenses?$/i.test(g.name || ''));
  if (officeLike) return officeLike;

  const root = await ensureExpenseRoot();
  return ChartOfGroup.create({
    code: await nextGroupCode(),
    name: 'Office Expenses',
    underId: root.id,
    section: root.section || 'Expense',
  });
}

function serializeHeadGroup(group) {
  const row = asPlain(group) || {};
  return {
    id: row.id,
    code: row.code || '',
    name: row.name,
    section: row.section || '',
    underId: row.underId ?? null,
  };
}

async function listOfficeHeadGroups() {
  const { groups, byId } = await loadChartRows();
  const defaultGroup = await ensureOfficeExpenseGroup();
  const items = groups
    .filter((g) => isOfficeHeadGroup(g, byId))
    .map(serializeHeadGroup)
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    groups: items,
    defaultGroupId: defaultGroup?.id || items[0]?.id || null,
  };
}

async function resolveHeadGroup(chartOfGroupId) {
  const ChartOfGroup = require('../models/ChartOfGroup');
  if (!chartOfGroupId) return ensureOfficeExpenseGroup();
  const group = await ChartOfGroup.findByPk(chartOfGroupId);
  if (!group) {
    const err = new Error('Choose an expense group from Chart of Accounts.');
    err.status = 400;
    throw err;
  }
  const { byId } = await loadChartRows();
  if (!isOfficeHeadGroup(group, byId)) {
    const err = new Error('New expense heads must sit in an Expense group.');
    err.status = 400;
    throw err;
  }
  return group;
}

async function createOfficeExpenseGroup({ name, underId }) {
  const { ChartOfGroup } = require('../models/associations');
  const cleanName = cleanText(name).replace(/\s+/g, ' ');
  if (!cleanName) {
    const err = new Error('Group name is required');
    err.status = 400;
    throw err;
  }

  const clash = (await ChartOfGroup.findAll()).find((g) => norm(g.name) === norm(cleanName));
  if (clash) {
    const err = new Error(`A group named "${clash.name}" already exists.`);
    err.status = 409;
    throw err;
  }

  const parent = underId
    ? await resolveHeadGroup(underId)
    : await ensureExpenseRoot();
  const { byId } = await loadChartRows();
  if (!isExpenseSection({ chartOfGroup: parent, chartOfGroupId: parent.id }, byId)
    && !/^expenses?$/i.test(parent.name || '')) {
    const err = new Error('A new expense group must sit under an Expense group.');
    err.status = 400;
    throw err;
  }

  const group = await ChartOfGroup.create({
    code: await nextGroupCode(),
    name: cleanName,
    underId: parent.id,
    section: parent.section || 'Expense',
  });
  return serializeHeadGroup(group);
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

async function createOfficeExpenseHead({
  name, chartOfGroupId, newGroupName, newGroupUnderId,
} = {}) {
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

  let group;
  if (cleanText(newGroupName)) {
    group = await createOfficeExpenseGroup({
      name: newGroupName,
      underId: newGroupUnderId || chartOfGroupId || null,
    });
    group = await ChartOfGroup.findByPk(group.id);
  } else {
    group = await resolveHeadGroup(chartOfGroupId);
  }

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
  isOfficeHeadGroup,
  isProjectCostAccount,
  ensureDefaultDrAccountColumn,
  ensureOfficeExpenseGroup,
  ensureOfficeExpenseHeads,
  syncOfficeHeadForAccount,
  createOfficeExpenseHead,
  createOfficeExpenseGroup,
  listOfficeHeadGroups,
};
