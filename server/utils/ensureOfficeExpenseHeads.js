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
  nextAccountCode,
} = require('./expenseAccountScope');
const { groupCostCategory, normalizeCostCategory } = require('./projectCostCategory');

const NATURE_KEYS = [
  'section', 'nature', 'type', 'accountType', 'account_type',
  'groupType', 'group_type', 'chartOfSection', 'chart_of_section',
];
const PARENT_KEYS = ['underId', 'under_id', 'under', 'parentId', 'parent_id', 'chartOfGroupId'];
const GROUP_FK_KEYS = ['chartOfGroupId', 'chart_of_group_id', 'chartGroupId', 'chart_group_id', 'groupId', 'group_id'];
const KNOWN_SECTIONS = /^(assets?|liabilit(?:y|ies)|income|expenses?|equity|capital|revenue)$/i;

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

function firstValue(row, keys) {
  if (!row) return null;
  for (const key of keys) {
    if (row[key] != null && row[key] !== '') return row[key];
  }
  return null;
}

function parentIdOf(row) {
  const raw = firstValue(row, PARENT_KEYS.filter((k) => k !== 'chartOfGroupId'));
  if (raw == null || raw === '') return null;
  const id = Number(raw);
  return Number.isFinite(id) ? id : null;
}

function groupIdOf(account) {
  const raw = firstValue(account, GROUP_FK_KEYS);
  if (raw == null || raw === '') return account?.chartOfGroup?.id ?? null;
  const id = Number(raw);
  return Number.isFinite(id) ? id : null;
}

function natureText(row) {
  const raw = firstValue(row, NATURE_KEYS);
  return raw == null ? '' : String(raw).trim();
}

function natureKind(text) {
  const n = norm(text);
  if (!n) return '';
  if (n.includes('expense') || n === 'indirect' || n.includes('indirect expense') || n.includes('direct expense')) {
    return 'expense';
  }
  if (n.includes('income') || n.includes('revenue')) return 'income';
  if (n.includes('asset')) return 'asset';
  if (n.includes('liabilit')) return 'liability';
  if (n.includes('equity') || n.includes('capital')) return 'equity';
  return '';
}

function numericCode(code) {
  const raw = String(code || '').trim();
  if (!/^\d+$/.test(raw)) return '';
  return raw.replace(/^0+/, '') || '0';
}

function expenseCode(code) {
  const digits = numericCode(code);
  return digits.startsWith('5') || digits.startsWith('6');
}

function codeFamily(code) {
  const digits = numericCode(code);
  return digits ? digits[0] : '';
}

function normalizeGroup(group) {
  const row = { ...(asPlain(group) || {}) };
  const parent = parentIdOf(row);
  row.underId = parent;
  if (!row.section) row.section = natureText(row);
  return row;
}

function groupChain(account, byId) {
  const chain = [];
  const seen = new Set();
  const row = asPlain(account) || {};
  let current = asPlain(row.chartOfGroup) || null;
  if (!current) {
    const gid = groupIdOf(row);
    if (gid != null) current = byId.get(Number(gid)) || null;
  } else if (current.id == null && groupIdOf(row) != null) {
    current = byId.get(Number(groupIdOf(row))) || current;
  }
  if (current) current = normalizeGroup(current);
  while (current && current.id != null && !seen.has(Number(current.id))) {
    seen.add(Number(current.id));
    chain.push(current);
    const pid = parentIdOf(current);
    current = pid != null ? normalizeGroup(byId.get(Number(pid)) || {}) : null;
    if (current && current.id == null) current = null;
  }
  return chain;
}

function groupLooksExpense(group, byId) {
  const chain = group?.id != null
    ? groupChain({ chartOfGroup: normalizeGroup(group), chartOfGroupId: group.id }, byId)
    : [];
  for (const g of chain) {
    const nature = natureText(g);
    const kind = natureKind(nature);
    if (kind === 'expense') return true;
    if (kind && kind !== 'expense') return false;
    if (/^expenses?$/i.test(g.name || '')) return true;
    if (expenseCode(g.code)) return true;
    // Chart of Group Add stores section as the group name when Under is empty.
    const nonExpenseCode = /^[1-4]/.test(codeFamily(g.code));
    // Chart of Group Add stores section as the group name when Under is empty.
    if (!nonExpenseCode && nature && norm(nature) === norm(g.name) && !KNOWN_SECTIONS.test(nature)) {
      return true;
    }
  }
  return false;
}

function accountLooksExpense(account, byId) {
  const row = asPlain(account) || {};
  const ownKind = natureKind(natureText(row));
  if (ownKind === 'expense') return true;
  if (ownKind && ownKind !== 'expense') return false;
  if (groupLooksExpense(row.chartOfGroup || { id: groupIdOf(row) }, byId)) return true;
  const chain = groupChain(row, byId);
  if (chain.some((g) => groupLooksExpense(g, byId) || /^expenses?$/i.test(g.name || '') || natureKind(natureText(g)) === 'expense')) {
    return true;
  }
  return expenseCode(row.code);
}

function accountLooksNonExpense(account, byId) {
  const row = asPlain(account) || {};
  const ownKind = natureKind(natureText(row));
  if (ownKind && ownKind !== 'expense') return ownKind;
  const chain = groupChain(row, byId);
  for (const g of chain) {
    const kind = natureKind(natureText(g));
    if (kind && kind !== 'expense') return kind;
    if (/^(assets?|liabilit(?:y|ies)|income|equity)$/i.test(g.name || '')) return norm(g.name);
  }
  const family = codeFamily(row.code);
  if (family === '1') return 'asset';
  if (family === '2') return 'liability';
  if (family === '3') return 'equity';
  if (family === '4') return 'income';
  return '';
}

function isProjectCostAccount(account, byId) {
  const row = asPlain(account) || {};
  if (normalizeCostCategory(row.costCategory)) return true;
  const group = asPlain(row.chartOfGroup)
    || (groupIdOf(row) != null ? byId.get(Number(groupIdOf(row))) : null);
  return !!groupCostCategory(group, byId);
}

function isProjectCostGroup(group, byId) {
  return !!groupCostCategory(normalizeGroup(group), byId);
}

function classifyOfficeHead(account, byId) {
  const row = asPlain(account) || {};
  const label = `${row.id || '?'} ${row.code || ''} ${row.name || ''}`.trim();
  if (!row?.name) return { ok: false, reason: 'missing name', label };
  if (isContactAccount(row)) return { ok: false, reason: 'contact account', label };
  if (isPaymentAccount(row)) return { ok: false, reason: 'payment / cash / bank account', label };
  const nonExpense = accountLooksNonExpense(row, byId);
  if (nonExpense) return { ok: false, reason: `${nonExpense} account`, label };
  if (isProjectCostAccount(row, byId)) return { ok: false, reason: 'project cost account', label };
  if (!accountLooksExpense(row, byId)) {
    const group = row.chartOfGroup || byId.get(Number(groupIdOf(row))) || {};
    return {
      ok: false,
      reason: `not detected as expense (group "${group.name || ''}", section "${natureText(group)}", code ${row.code || ''})`,
      label,
    };
  }
  return { ok: true, reason: 'expense ledger', label };
}

function isOfficeSpendingAccount(account, byId) {
  return classifyOfficeHead(account, byId).ok;
}

function isOfficeHeadGroup(group, byId) {
  const row = normalizeGroup(group);
  if (!row?.id) return false;
  if (isProjectCostGroup(row, byId)) return false;
  const kind = natureKind(natureText(row));
  if (kind && kind !== 'expense') return false;
  if (groupLooksExpense(row, byId)) return true;
  if (expenseCode(row.code)) return true;
  const nature = natureText(row);
  const nonExpenseCode = /^[1-4]/.test(codeFamily(row.code));
  // User-created roots keep section = group name and often have no parent.
  if (!nonExpenseCode && nature && norm(nature) === norm(row.name) && !KNOWN_SECTIONS.test(nature)) {
    return true;
  }
  return false;
}

function findCategoryByName(categories, name) {
  const wanted = norm(name);
  if (!wanted) return null;
  return (categories || []).find((c) => norm(c.name) === wanted) || null;
}

async function loadChartRows() {
  const groupTable = await tableName(['chart_of_groups', 'chartofgroups']);
  const accountTable = await tableName(['chartofaccounts', 'chart_of_accounts']);
  if (!groupTable || !accountTable) {
    const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
    const [accounts, groups] = await Promise.all([
      ChartOfAccount.findAll({
        include: [{
          model: ChartOfGroup,
          as: 'chartOfGroup',
        }],
      }),
      ChartOfGroup.findAll(),
    ]);
    const plainGroups = groups.map(normalizeGroup);
    return { accounts, groups: plainGroups, byId: groupsById(plainGroups) };
  }

  const [groupRows] = await sequelize.query(`SELECT * FROM \`${groupTable}\``);
  const [accountRows] = await sequelize.query(`SELECT * FROM \`${accountTable}\``);
  const groups = groupRows.map(normalizeGroup);
  const byId = groupsById(groups);
  const accounts = accountRows.map((row) => {
    const gid = groupIdOf(row);
    return {
      ...row,
      chartOfGroupId: gid,
      chartOfGroup: gid != null ? byId.get(Number(gid)) || null : null,
    };
  });
  return { accounts, groups, byId };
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
  if (!isOfficeHeadGroup(parent, byId) && !/^expenses?$/i.test(parent.name || '')) {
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

function printOfficeHeadDiagnostics(report) {
  const considered = report?.considered || [];
  const skipped = report?.skipped || [];
  console.log(`[office-heads] considered ${considered.length}, skipped ${skipped.length}`);
  considered.forEach((row) => {
    console.log(`[office-heads] considered ${row.label} — ${row.reason}`);
  });
  skipped.forEach((row) => {
    console.log(`[office-heads] skipped ${row.label} — ${row.reason}`);
  });
}

async function ensureOfficeExpenseHeads({ diagnose = false } = {}) {
  if (inflight) return inflight;
  inflight = (async () => {
    await ensureDefaultDrAccountColumn();
    const BudgetCategory = require('../models/BudgetCategory');
    const { accounts, byId } = await loadChartRows();
    const categories = await BudgetCategory.findAll();
    let created = 0;
    let linked = 0;
    const considered = [];
    const skipped = [];
    for (const account of accounts) {
      const verdict = classifyOfficeHead(account, byId);
      if (!verdict.ok) {
        skipped.push(verdict);
        continue;
      }
      considered.push(verdict);
      const result = await linkOrCreateCategory(account, categories);
      if (result.created) created += 1;
      else linked += 1;
    }
    const result = {
      created, linked, total: categories.length, considered, skipped,
    };
    if (diagnose) printOfficeHeadDiagnostics(result);
    return result;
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
  classifyOfficeHead,
  printOfficeHeadDiagnostics,
  ensureDefaultDrAccountColumn,
  ensureOfficeExpenseGroup,
  ensureOfficeExpenseHeads,
  syncOfficeHeadForAccount,
  createOfficeExpenseHead,
  createOfficeExpenseGroup,
  listOfficeHeadGroups,
};
