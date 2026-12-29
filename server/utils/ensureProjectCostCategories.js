// Adds costCategory on ledger groups, accounts and expenses, then creates the
// four project expense groups if they are missing. Safe to run more than once.
const sequelize = require('../config/db');
const {
  PROJECT_COST_CATEGORIES,
  inferCostCategoryFromName,
  normalizeCostCategory,
  norm,
} = require('./projectCostCategory');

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

async function addColumn(table, column, sql) {
  if (!table) return false;
  if (await columnInfo(table, column)) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${sql}`);
  console.log(`[migration] added ${table}.${column}`);
  return true;
}

async function ensureCostCategoryColumns() {
  const groups = await tableName(['chart_of_groups', 'chartofgroups']);
  const accounts = await tableName(['chartofaccounts', 'chart_of_accounts']);
  const expenses = await tableName(['expenses']);
  if (groups) await addColumn(groups, 'costCategory', '`costCategory` VARCHAR(32) NULL');
  if (accounts) await addColumn(accounts, 'costCategory', '`costCategory` VARCHAR(32) NULL');
  if (expenses) {
    await addColumn(expenses, 'costCategory', '`costCategory` VARCHAR(32) NULL');
    await addColumn(expenses, 'bankAccountId', '`bankAccountId` INT NULL');
    await addColumn(expenses, 'paymentMethod', '`paymentMethod` VARCHAR(32) NULL');
  }
  return { groups, accounts, expenses };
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

async function ensureDirectExpenses(root) {
  const ChartOfGroup = require('../models/ChartOfGroup');
  const { Op } = require('sequelize');
  let direct = await ChartOfGroup.findOne({
    where: {
      name: { [Op.or]: ['Direct expenses', 'Direct Expenses', 'Direct expense'] },
    },
  });
  if (!direct) {
    direct = await ChartOfGroup.create({
      code: await nextGroupCode(),
      name: 'Direct expenses',
      underId: root.id,
      section: root.section || 'Expense',
    });
  } else if (!direct.underId) {
    direct.underId = root.id;
    direct.section = root.section || 'Expense';
    await direct.save();
  }
  return direct;
}

async function findGroupByName(name) {
  const ChartOfGroup = require('../models/ChartOfGroup');
  const rows = await ChartOfGroup.findAll();
  const wanted = norm(name);
  return rows.find((g) => norm(g.name) === wanted) || null;
}

async function ensureCategoryGroups() {
  const root = await ensureExpenseRoot();
  const parent = await ensureDirectExpenses(root);
  const created = [];
  for (const category of PROJECT_COST_CATEGORIES) {
    let group = await findGroupByName(category.groupName);
    if (!group) {
      group = await require('../models/ChartOfGroup').create({
        code: await nextGroupCode(),
        name: category.groupName,
        underId: parent.id,
        section: parent.section || root.section || 'Expense',
        costCategory: category.key,
      });
      created.push(group.name);
    } else {
      let dirty = false;
      if (normalizeCostCategory(group.costCategory) !== category.key) {
        group.costCategory = category.key;
        dirty = true;
      }
      if (!group.underId) {
        group.underId = parent.id;
        dirty = true;
      }
      if (norm(group.section) !== 'expense' && !/expense/i.test(group.section || '')) {
        group.section = parent.section || 'Expense';
        dirty = true;
      }
      if (dirty) await group.save();
    }
  }
  return { root, parent, created };
}

function isOfficeName(name) {
  return /office|indirect|administrative/i.test(String(name || ''));
}

async function mapObviousAccounts(groupsByName) {
  const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const {
    isOfficeAccount, collectOfficeNames, groupsById, isPaymentAccount, isContactAccount,
  } = require('./expenseAccountScope');
  const BudgetCategory = require('../models/BudgetCategory');
  const OfficeExpense = require('../models/OfficeExpense');

  const [accounts, groups, categories, officeExpenses] = await Promise.all([
    ChartOfAccount.findAll({
      include: [{ model: ChartOfGroup, as: 'chartOfGroup', attributes: ['id', 'name', 'section', 'underId', 'costCategory'] }],
    }),
    ChartOfGroup.findAll(),
    BudgetCategory.findAll({ attributes: ['id', 'name', 'defaultDrAccount'] }).catch(() => []),
    OfficeExpense.findAll({ attributes: ['drAccount'] }).catch(() => []),
  ]);
  const byId = groupsById(groups);
  const officeNames = collectOfficeNames({ categories, officeExpenses });
  let mapped = 0;

  for (const account of accounts) {
    if (isOfficeAccount(account, officeNames, byId) || isOfficeName(account.chartOfGroup?.name)) continue;
    if (account.contactType && account.contactType !== 'Others') continue;
    if (isContactAccount(account) || isPaymentAccount(account)) continue;
    const groupCategory = normalizeCostCategory(account.chartOfGroup?.costCategory);
    const inferred = inferCostCategoryFromName(account.name) || groupCategory;
    if (!inferred) continue;
    const target = groupsByName[inferred];
    let dirty = false;
    if (normalizeCostCategory(account.costCategory) !== inferred) {
      account.costCategory = inferred;
      dirty = true;
    }
    if (target && Number(account.chartOfGroupId) !== Number(target.id)) {
      const currentGroup = account.chartOfGroup;
      const alreadyInCategoryGroup = PROJECT_COST_CATEGORIES.some(
        (c) => currentGroup && norm(currentGroup.name) === norm(c.groupName)
      );
      // Move obvious heads such as "Site Labor" into Labour. Leave accounts
      // that already sit in one of the four category groups where they are.
      if (!alreadyInCategoryGroup) {
        account.chartOfGroupId = target.id;
        dirty = true;
      }
    }
    if (dirty) {
      await account.save();
      mapped += 1;
    }
  }
  return mapped;
}

async function repairPaymentAccounts() {
  const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const { isPaymentAccount, isContactAccount } = require('./expenseAccountScope');
  const { findGroupId } = require('./bankCashLedger');
  const accounts = await ChartOfAccount.findAll({
    include: [{ model: ChartOfGroup, as: 'chartOfGroup' }],
  });
  let repaired = 0;
  for (const account of accounts) {
    if (isContactAccount(account) || !isPaymentAccount(account)) continue;
    const inCostGroup = PROJECT_COST_CATEGORIES.some(
      (c) => account.chartOfGroup && norm(account.chartOfGroup.name) === norm(c.groupName)
    );
    if (!inCostGroup && !account.costCategory) continue;
    const cash = /cash/i.test(account.name || '') && !/bank/i.test(account.name || '');
    const groupId = await findGroupId(cash ? ['Cash in Hand', 'Cash', 'Asset'] : ['Bank', 'Cash', 'Asset']);
    account.costCategory = null;
    if (groupId) account.chartOfGroupId = groupId;
    await account.save();
    repaired += 1;
  }
  return repaired;
}

async function backfillExpenseCategories() {
  const { Expense, ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const { expenseCostCategory } = require('./projectCostCategory');
  const { groupsById } = require('./expenseAccountScope');

  const [expenses, accounts, groups] = await Promise.all([
    Expense.findAll(),
    ChartOfAccount.findAll({
      include: [{ model: ChartOfGroup, as: 'chartOfGroup' }],
    }),
    ChartOfGroup.findAll(),
  ]);
  const byId = groupsById(groups);
  const accountByName = new Map();
  accounts.forEach((a) => {
    const key = norm(a.name);
    if (key && !accountByName.has(key)) accountByName.set(key, a);
  });

  let updated = 0;
  for (const expense of expenses) {
    if (normalizeCostCategory(expense.costCategory)) continue;
    const account = accountByName.get(norm(expense.drAccount)) || null;
    const category = expenseCostCategory(expense, {
      account,
      group: account?.chartOfGroup,
      groupsById: byId,
    });
    if (!category) continue;
    expense.costCategory = category;
    await expense.save();
    updated += 1;
  }
  return updated;
}

async function ensureProjectCostCategories() {
  await ensureCostCategoryColumns();
  const { parent } = await ensureCategoryGroups();
  const groupsByName = {};
  for (const category of PROJECT_COST_CATEGORIES) {
    groupsByName[category.key] = await findGroupByName(category.groupName);
  }
  const mappedAccounts = await mapObviousAccounts(groupsByName);
  const repairedPayments = await repairPaymentAccounts();
  const mappedExpenses = await backfillExpenseCategories();
  return { parentId: parent?.id || null, mappedAccounts, repairedPayments, mappedExpenses };
}

module.exports = {
  ensureCostCategoryColumns,
  ensureCategoryGroups,
  ensureProjectCostCategories,
};
