// Separates Office-section spending from project / site / company Expense Entry.
// Office heads belong on Daily Expense Entry and must never be listed or posted
// through the general Expense endpoints.

const CONTACT_TYPES = new Set(['Customer', 'Supplier', 'Investor']);
const CONTACT_CODE = /^(CUS|SUP|INV)\d+/i;
const CONTACT_GROUPS = new Set([
  'customer', 'customers', 'supplier', 'suppliers', 'investor', 'investors', 'contact', 'contacts',
]);
// Office spending groups: Office Expenses, Indirect Expenses, Administrative
// Expenses, and any sub-group under those names.
const OFFICE_RE = /office|indirect|administrative/i;

const cleanText = (v) => String(v ?? '').trim();
const norm = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();

const asPlain = (row) => {
  if (!row) return row;
  return typeof row.get === 'function' ? row.get({ plain: true }) : row;
};

function groupsById(groups) {
  const map = new Map();
  (groups || []).forEach((g) => {
    const row = asPlain(g);
    if (row?.id != null) map.set(Number(row.id), row);
  });
  return map;
}

function groupChain(account, byId) {
  const chain = [];
  const seen = new Set();
  let current = asPlain(account?.chartOfGroup) || null;
  if (!current && account?.chartOfGroupId != null) current = byId.get(Number(account.chartOfGroupId)) || null;
  while (current && current.id != null && !seen.has(Number(current.id))) {
    seen.add(Number(current.id));
    chain.push(current);
    const parentId = current.underId;
    current = parentId != null ? byId.get(Number(parentId)) || null : null;
  }
  return chain;
}

function isContactAccount(account) {
  const row = asPlain(account) || {};
  if (CONTACT_TYPES.has(String(row.contactType || ''))) return true;
  if (CONTACT_CODE.test(String(row.code || ''))) return true;
  return CONTACT_GROUPS.has(norm(row.chartOfGroup?.name));
}

function isPaymentAccount(account) {
  const name = String(account?.name || '');
  if (/bkash|b-kash|nagad|rocket/i.test(name)) return true;
  if (account?.contactType === 'Supplier') return true;
  if (/accounts payable|sundry creditors?|payable/i.test(name)) return true;
  if (/cash/i.test(name) && !/bank/i.test(name)) return true;
  if (/bank/i.test(name)) return true;
  return false;
}

function collectOfficeNames({ categories = [], officeExpenses = [] } = {}) {
  const names = new Set();
  categories.forEach((c) => {
    const row = asPlain(c) || {};
    if (row.name) names.add(norm(row.name));
    if (row.defaultDrAccount) names.add(norm(row.defaultDrAccount));
  });
  officeExpenses.forEach((e) => {
    const row = asPlain(e) || {};
    if (row.drAccount) names.add(norm(row.drAccount));
  });
  return names;
}

function isOfficeGroup(group, byId) {
  const start = asPlain(group);
  if (!start) return false;
  const chain = groupChain({ chartOfGroup: start, chartOfGroupId: start.id }, byId);
  return chain.some((g) => OFFICE_RE.test(g.name || '') || OFFICE_RE.test(g.section || ''));
}

function isOfficeAccount(account, officeNames, byId) {
  const row = asPlain(account) || {};
  // Contact rows (customers, suppliers, investors) are never office expense heads,
  // even if a budget category happens to share the same name.
  if (isContactAccount(row)) return false;
  if (officeNames.has(norm(row.name))) return true;
  return groupChain(row, byId).some((g) => OFFICE_RE.test(g.name || '') || OFFICE_RE.test(g.section || ''));
}

function isExpenseSection(account, byId) {
  const chain = groupChain(asPlain(account) || {}, byId);
  if (!chain.length) {
    const section = norm(account?.chartOfGroup?.section);
    const group = norm(account?.chartOfGroup?.name);
    return section === 'expense' || section.includes('expense') || group === 'expense' || group === 'expenses';
  }
  return chain.some((g) => {
    const section = norm(g.section);
    const name = norm(g.name);
    return section === 'expense' || section.includes('expense') || name === 'expense' || name === 'expenses';
  });
}

function isIncomeSection(account, byId) {
  const chain = groupChain(asPlain(account) || {}, byId);
  const hits = chain.length
    ? chain
    : [asPlain(account?.chartOfGroup) || {}];
  return hits.some((g) => {
    const section = norm(g.section);
    const name = norm(g.name);
    return section === 'income' || section.includes('income') || section.includes('revenue')
      || name === 'income' || name === 'incomes' || name.includes('income') || name === 'revenue';
  });
}

function isSpentOnAccount(account, officeNames, byId) {
  const row = asPlain(account);
  if (!row?.name) return false;
  if (isContactAccount(row)) return false;
  if (isPaymentAccount(row)) return false;
  if (isOfficeAccount(row, officeNames, byId)) return false;
  if (isIncomeSection(row, byId)) return false;
  return isExpenseSection(row, byId);
}

function isPayFromAccount(account, officeNames, byId) {
  const row = asPlain(account);
  if (!row?.name) return false;
  if (isOfficeAccount(row, officeNames, byId)) return false;
  if (row.contactType === 'Customer' || row.contactType === 'Investor') return false;
  return isPaymentAccount(row) || row.contactType === 'Supplier';
}

function serializeAccount(account) {
  const row = asPlain(account) || {};
  const group = asPlain(row.chartOfGroup) || null;
  const { accountCostCategory } = require('./projectCostCategory');
  return {
    id: row.id,
    code: row.code || '',
    name: row.name,
    contactType: row.contactType || 'Others',
    chartOfGroupId: row.chartOfGroupId || group?.id || null,
    costCategory: row.costCategory || group?.costCategory || accountCostCategory(row) || null,
    chartOfGroup: group
      ? {
        id: group.id,
        name: group.name,
        section: group.section,
        underId: group.underId ?? null,
        costCategory: group.costCategory || null,
      }
      : null,
  };
}

function serializeGroup(group) {
  const row = asPlain(group) || {};
  return {
    id: row.id,
    code: row.code || '',
    name: row.name,
    section: row.section || '',
    underId: row.underId ?? null,
    costCategory: row.costCategory || null,
  };
}

function classifyAccounts({ accounts = [], groups = [], categories = [], officeExpenses = [] } = {}) {
  const byId = groupsById(groups);
  const officeNames = collectOfficeNames({ categories, officeExpenses });
  const plainAccounts = accounts.map(asPlain).filter(Boolean);

  const spentOn = plainAccounts
    .filter((a) => isSpentOnAccount(a, officeNames, byId))
    .map(serializeAccount)
    .sort((a, b) => a.name.localeCompare(b.name));

  const payFrom = plainAccounts
    .filter((a) => isPayFromAccount(a, officeNames, byId))
    .map(serializeAccount)
    .sort((a, b) => a.name.localeCompare(b.name));

  const officeAccounts = plainAccounts
    .filter((a) => isOfficeAccount(a, officeNames, byId))
    .map(serializeAccount)
    .sort((a, b) => a.name.localeCompare(b.name));

  const { PROJECT_COST_CATEGORIES } = require('./projectCostCategory');
  const categoryOrder = Object.fromEntries(PROJECT_COST_CATEGORIES.map((c, i) => [c.key, i]));

  const expenseGroups = (groups || [])
    .map(asPlain)
    .filter((g) => g?.id && isExpenseSection({ chartOfGroup: g, chartOfGroupId: g.id }, byId) && !isOfficeGroup(g, byId))
    .map(serializeGroup)
    .sort((a, b) => {
      const ai = a.costCategory != null && categoryOrder[a.costCategory] != null ? categoryOrder[a.costCategory] : 50;
      const bi = b.costCategory != null && categoryOrder[b.costCategory] != null ? categoryOrder[b.costCategory] : 50;
      if (ai !== bi) return ai - bi;
      return a.name.localeCompare(b.name);
    });

  return {
    spentOn,
    payFrom,
    officeAccounts,
    expenseGroups,
    projectCostCategories: PROJECT_COST_CATEGORIES,
    officeNames: [...officeNames],
  };
}

function officeDebitMessage(name) {
  return `"${name}" belongs to the Office section. Record office costs in Daily Expense Entry.`;
}

async function loadScopeRows() {
  const {
    ChartOfAccount, ChartOfGroup, BudgetCategory, OfficeExpense,
  } = require('../models/associations');

  const [accounts, groups, categories, officeExpenses] = await Promise.all([
    ChartOfAccount.findAll({
      include: [{
        model: ChartOfGroup,
        as: 'chartOfGroup',
        attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
      }],
    }),
    ChartOfGroup.findAll({ attributes: ['id', 'code', 'name', 'section', 'underId', 'costCategory'] }),
    BudgetCategory.findAll({ attributes: ['id', 'name', 'defaultDrAccount'] }),
    OfficeExpense.findAll({ attributes: ['drAccount'] }),
  ]);

  return { accounts, groups, categories, officeExpenses };
}

async function loadExpenseAccountScope() {
  try {
    const { ensureProjectCostCategories } = require('./ensureProjectCostCategories');
    await ensureProjectCostCategories();
  } catch (err) {
    console.error('Project cost categories could not be ensured:', err.message);
  }
  return classifyAccounts(await loadScopeRows());
}

async function findAccountByName(name) {
  const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const wanted = norm(name);
  if (!wanted) return null;
  const rows = await ChartOfAccount.findAll({
    include: [{
      model: ChartOfGroup,
      as: 'chartOfGroup',
      attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
    }],
  });
  const hits = rows.filter((a) => norm(a.name) === wanted);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const ledger = hits.filter((a) => !isContactAccount(a));
    if (ledger.length === 1) return ledger[0];
  }
  return hits[0] || null;
}

async function assertNonOfficeCredit(crAccount) {
  const name = cleanText(crAccount);
  if (!name) {
    const err = new Error('Debit account, Credit account and Amount are required');
    err.status = 400;
    throw err;
  }
  const scope = await loadExpenseAccountScope();
  const account = await findAccountByName(name);
  if (!account) {
    const err = new Error('Credit account not found in Chart of Accounts — please re-select from the dropdown');
    err.status = 400;
    throw err;
  }
  const rows = await loadScopeRows();
  const byId = groupsById(rows.groups);
  const officeNames = new Set(scope.officeNames);
  if (isOfficeAccount(account, officeNames, byId)) {
    const err = new Error(officeDebitMessage(account.name));
    err.status = 400;
    throw err;
  }
  return account;
}

async function assertNonOfficeDebit(drAccount) {
  const name = cleanText(drAccount);
  if (!name) {
    const err = new Error('Debit account, Credit account and Amount are required');
    err.status = 400;
    throw err;
  }
  const scope = await loadExpenseAccountScope();
  const account = await findAccountByName(name);
  if (!account) {
    const err = new Error('Debit account not found in Chart of Accounts — please re-select from the dropdown');
    err.status = 400;
    throw err;
  }
  const byId = groupsById((await loadScopeRows()).groups);
  const officeNames = new Set(scope.officeNames);
  if (isOfficeAccount(account, officeNames, byId) || isContactAccount(account) || !isSpentOnAccount(account, officeNames, byId)) {
    const err = new Error(
      isOfficeAccount(account, officeNames, byId)
        ? officeDebitMessage(account.name)
        : `"${account.name}" is not a project, site, or company expense account.`
    );
    err.status = 400;
    throw err;
  }
  return account;
}

async function nextAccountCode() {
  const { ChartOfAccount } = require('../models/associations');
  const rows = await ChartOfAccount.findAll({ attributes: ['code'] });
  const numeric = rows
    .filter((r) => !/^(CUS|SUP|INV)/i.test(String(r.code || '')))
    .map((r) => parseInt(String(r.code || '').replace(/\D/g, ''), 10))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 100000);
  let next = (numeric.length ? Math.max(...numeric) : 5100) + 1;
  const used = new Set(rows.map((r) => String(r.code)));
  while (used.has(String(next))) next += 1;
  return String(next);
}

async function ensureExpenseRoot() {
  const ChartOfGroup = require('../models/ChartOfGroup');
  let root = await ChartOfGroup.findOne({ where: { name: 'Expense' } });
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

async function ensureGeneralExpenseGroup() {
  const ChartOfGroup = require('../models/ChartOfGroup');
  const scope = await loadExpenseAccountScope();
  const existing = scope.expenseGroups.find((g) => /general expenses/i.test(g.name))
    || scope.expenseGroups.find((g) => !/^expense$/i.test(g.name))
    || scope.expenseGroups[0];
  if (existing) return existing;

  const root = await ensureExpenseRoot();
  let group = await ChartOfGroup.findOne({ where: { name: 'General Expenses' } });
  if (!group) {
    const groups = await ChartOfGroup.findAll({ attributes: ['code'] });
    const numeric = groups
      .map((g) => parseInt(g.code, 10))
      .filter((n) => Number.isFinite(n));
    let code = String((numeric.length ? Math.max(...numeric) : 500) + 1).padStart(4, '0');
    const used = new Set(groups.map((g) => String(g.code)));
    while (used.has(code)) code = String(Number(code) + 1).padStart(4, '0');
    group = await ChartOfGroup.create({
      code,
      name: 'General Expenses',
      underId: root.id,
      section: root.section || 'Expense',
    });
  }
  return serializeGroup(group);
}

async function createNonOfficeExpenseAccount({ name, chartOfGroupId }) {
  const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
  const cleanName = cleanText(name).replace(/\s+/g, ' ');
  if (!cleanName) {
    const err = new Error('Account name is required');
    err.status = 400;
    throw err;
  }

  const clashRows = await ChartOfAccount.findAll({ attributes: ['id', 'name', 'code'] });
  const clash = clashRows.find((r) => norm(r.name) === norm(cleanName));
  if (clash) {
    const err = new Error(`An account named "${clash.name}" already exists.`);
    err.status = 409;
    throw err;
  }

  let group = null;
  if (chartOfGroupId) {
    group = await ChartOfGroup.findByPk(chartOfGroupId);
    if (!group) {
      const err = new Error('Choose a project, site, or company expense group.');
      err.status = 400;
      throw err;
    }
  } else {
    const ensured = await ensureGeneralExpenseGroup();
    group = await ChartOfGroup.findByPk(ensured.id);
  }

  const groups = await ChartOfGroup.findAll({ attributes: ['id', 'code', 'name', 'section', 'underId', 'costCategory'] });
  const byId = groupsById(groups);
  if (isOfficeGroup(group, byId) || !isExpenseSection({ chartOfGroup: group, chartOfGroupId: group.id }, byId)) {
    const err = new Error('New expense accounts must sit in a non-office Expense group.');
    err.status = 400;
    throw err;
  }

  const created = await ChartOfAccount.create({
    chartOfGroupId: group.id,
    code: await nextAccountCode(),
    name: cleanName,
    openingBalance: 0,
    isDefault: false,
    contactType: 'Others',
    costCategory: group.costCategory || null,
  });

  const populated = await ChartOfAccount.findByPk(created.id, {
    include: [{
      model: ChartOfGroup,
      as: 'chartOfGroup',
      attributes: ['id', 'name', 'section', 'underId', 'costCategory'],
    }],
  });
  return serializeAccount(populated);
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

async function createNonOfficeExpenseGroup({ name, costCategory }) {
  const { ChartOfGroup } = require('../models/associations');
  const { normalizeCostCategory } = require('./projectCostCategory');
  const { ensureCategoryGroups } = require('./ensureProjectCostCategories');
  const cleanName = cleanText(name).replace(/\s+/g, ' ');
  if (!cleanName) {
    const err = new Error('Group name is required');
    err.status = 400;
    throw err;
  }
  const category = normalizeCostCategory(costCategory);
  if (!category) {
    const err = new Error('Choose which project cost category this group rolls up to.');
    err.status = 400;
    throw err;
  }

  const clash = (await ChartOfGroup.findAll()).find((g) => norm(g.name) === norm(cleanName));
  if (clash) {
    const err = new Error(`A group named "${clash.name}" already exists.`);
    err.status = 409;
    throw err;
  }

  const { parent, root } = await ensureCategoryGroups();
  const group = await ChartOfGroup.create({
    code: await nextGroupCode(),
    name: cleanName,
    underId: parent?.id || root?.id,
    section: parent?.section || root?.section || 'Expense',
    costCategory: category,
  });
  return serializeGroup(group);
}

module.exports = {
  norm,
  groupsById,
  isContactAccount,
  isPaymentAccount,
  collectOfficeNames,
  isOfficeGroup,
  isOfficeAccount,
  isExpenseSection,
  isIncomeSection,
  isSpentOnAccount,
  isPayFromAccount,
  classifyAccounts,
  loadExpenseAccountScope,
  assertNonOfficeDebit,
  assertNonOfficeCredit,
  createNonOfficeExpenseAccount,
  createNonOfficeExpenseGroup,
  nextAccountCode,
  officeDebitMessage,
};
