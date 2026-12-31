// Resolves Asset / Liability / Equity / Income / Expense for chart groups
// and ledgers.
//
// #46 regressions came from three places:
//   1. chartofaccounts.accountType was filled from the ledger code prefix
//      (4xxx -> Income, 1xxx -> Asset) even when the ledger is an office expense.
//   2. resolveLedgerType trusted that new accountType before the group type.
//   3. Groups whose section is a name (Miscellaneous) stayed blank when the
//      code prefix was missing, and office-expense use was checked too late.
//
// Rules:
//   - A ledger or group used by Office expense is Expense.
//   - A valid stored type is kept. accountType must not override it with a default.
//   - Code prefixes are never used for display or backfill.
//   - Unresolved office-expense departments fall back to Expense.
const { ChartOfAccount, ChartOfGroup, BudgetCategory, OfficeExpense } = require('../models/associations');
const sequelize = require('../config/db');

const TYPE_KEYS = ['asset', 'liability', 'equity', 'income', 'expense'];
const SECTION_BY_TYPE = {
  asset: 'Assets',
  liability: 'Liability',
  equity: "Owner's Equity",
  income: 'Income',
  expense: 'Expense',
};
const VALID_TYPE_LABEL = /^(assets?|liabilit(?:y|ies)|income|expenses?|equity|owner'?s equity|capital|revenue)$/i;

const cleanText = (v) => String(v ?? '').trim();
const normName = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();
const asPlain = (row) => {
  if (!row) return row;
  return typeof row.get === 'function' ? row.get({ plain: true }) : row;
};

function typeFromText(value) {
  const text = cleanText(value).toLowerCase();
  if (!text) return '';
  if (text.includes('asset')) return 'asset';
  if (text.includes('liabilit')) return 'liability';
  if (text.includes('equity') || text.includes('capital')) return 'equity';
  if (text.includes('income') || text.includes('revenue')) return 'income';
  if (text.includes('expense')) return 'expense';
  return '';
}

// Kept for callers that still import it. Display and backfill must not use
// a code prefix when a stored valid type exists, and production codes often
// do not match the real type, so this is no longer used by resolvers.
function typeFromCode(code) {
  const raw = String(code || '').trim();
  if (!/^\d+$/.test(raw)) return '';
  const digits = raw.replace(/^0+/, '') || '0';
  if (digits.startsWith('1')) return 'asset';
  if (digits.startsWith('2')) return 'liability';
  if (digits.startsWith('3')) return 'equity';
  if (digits.startsWith('4')) return 'income';
  if (digits.startsWith('5') || digits.startsWith('6')) return 'expense';
  return '';
}

function validStoredType(value) {
  const text = cleanText(value);
  if (!text) return '';
  if (VALID_TYPE_LABEL.test(text)) return typeFromText(text);
  return '';
}

function canonicalSection(type) {
  return SECTION_BY_TYPE[type] || '';
}

function groupsById(groups) {
  const map = new Map();
  (groups || []).forEach((g) => {
    const row = asPlain(g);
    if (row?.id != null) map.set(Number(row.id), row);
  });
  return map;
}

function parentChain(group, byId) {
  const chain = [];
  const seen = new Set();
  let current = asPlain(group);
  while (current && current.id != null && !seen.has(Number(current.id))) {
    seen.add(Number(current.id));
    chain.push(current);
    current = current.underId != null ? byId.get(Number(current.underId)) || null : null;
  }
  return chain;
}

function officeHeadNames(categories, expenses) {
  const names = new Set();
  (categories || []).forEach((cat) => {
    const row = asPlain(cat) || {};
    [row.name, row.defaultDrAccount].forEach((value) => {
      const key = normName(value);
      if (key) names.add(key);
    });
  });
  (expenses || []).forEach((expense) => {
    const key = normName(asPlain(expense)?.drAccount);
    if (key) names.add(key);
  });
  return names;
}

function ledgerIsOfficeHead(account, officeNames) {
  return officeNames.has(normName(asPlain(account)?.name));
}

function groupUsedForOfficeExpense(group, { accounts, officeNames }) {
  const gid = Number(asPlain(group)?.id);
  return (accounts || []).some((account) => {
    const row = asPlain(account) || {};
    return Number(row.chartOfGroupId) === gid && ledgerIsOfficeHead(row, officeNames);
  });
}

function storedGroupType(group) {
  const row = asPlain(group) || {};
  return validStoredType(row.section);
}

function resolveGroupType(group, { groups, accounts, categories, expenses } = {}) {
  const byId = groupsById(groups);
  const row = asPlain(group) || {};
  const officeNames = officeHeadNames(categories, expenses);

  if (groupUsedForOfficeExpense(row, { accounts, officeNames })) {
    return { type: 'expense', inherited: storedGroupType(row) !== 'expense', source: 'office' };
  }

  const own = storedGroupType(row);
  if (own) return { type: own, inherited: false, source: 'own' };

  const chain = parentChain(row, byId);
  for (let i = 1; i < chain.length; i += 1) {
    if (groupUsedForOfficeExpense(chain[i], { accounts, officeNames })) {
      return { type: 'expense', inherited: true, source: 'office' };
    }
    const inherited = storedGroupType(chain[i]);
    if (inherited) return { type: inherited, inherited: true, source: 'parent' };
  }

  return { type: '', inherited: false, source: '' };
}

function resolveLedgerType(account, groupResolution, context = {}) {
  const row = asPlain(account) || {};
  const officeNames = officeHeadNames(context.categories, context.expenses);
  if (ledgerIsOfficeHead(row, officeNames) || groupResolution?.source === 'office') {
    return { type: 'expense', inherited: validStoredType(row.accountType) !== 'expense', source: 'office' };
  }

  const groupType = validStoredType(context.groupSection) || groupResolution?.type || '';
  const accountType = validStoredType(row.accountType);

  // A valid group type wins over a defaulted accountType from the #46 backfill.
  if (groupType) {
    return {
      type: groupType,
      inherited: true,
      source: 'group',
    };
  }
  if (accountType) {
    return { type: accountType, inherited: false, source: 'own' };
  }
  if (groupResolution?.type) {
    return { type: groupResolution.type, inherited: true, source: 'group' };
  }
  return { type: '', inherited: false, source: '' };
}

function attachGroupTypes(groups, accounts, categories, expenses) {
  return (groups || []).map((group) => {
    const plain = asPlain(group) || {};
    const resolved = resolveGroupType(plain, { groups, accounts, categories, expenses });
    return {
      ...plain,
      effectiveType: resolved.type,
      typeInherited: resolved.inherited,
      typeSource: resolved.source,
    };
  });
}

async function tableName(candidates) {
  const names = (Array.isArray(candidates) ? candidates : [candidates]).map((n) => String(n).toLowerCase());
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN (${names.map(() => '?').join(',')})`,
    { replacements: names },
  );
  return rows[0]?.name || null;
}

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] },
  );
  return rows[0] || null;
}

async function ensureAccountTypeColumn() {
  const table = await tableName(['chartofaccounts', 'chart_of_accounts']);
  if (!table) return { table: null, added: false };
  if (await columnInfo(table, 'accountType')) return { table, added: false };
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`accountType\` VARCHAR(32) NULL`);
  console.log(`[migration] added ${table}.accountType`);
  return { table, added: true };
}

async function loadOfficeContext() {
  const [groups, accounts, categories, expenses] = await Promise.all([
    ChartOfGroup.findAll(),
    ChartOfAccount.findAll(),
    BudgetCategory.findAll().catch(() => []),
    OfficeExpense.findAll({ attributes: ['drAccount'] }).catch(() => []),
  ]);
  return { groups, accounts, categories, expenses };
}

async function ensureCoaTypes() {
  await ensureAccountTypeColumn();
  const context = await loadOfficeContext();
  const { groups, accounts, categories, expenses } = context;

  let groupsUpdated = 0;
  for (const group of groups) {
    const resolved = resolveGroupType(group, { groups, accounts, categories, expenses });
    const next = canonicalSection(resolved.type);
    if (!next) continue;
    const currentValid = validStoredType(group.section);
    const needsFill = !currentValid;
    const officeCorrection = resolved.source === 'office' && currentValid !== 'expense';
    if (!needsFill && !officeCorrection) continue;
    const previous = group.section;
    group.section = next;
    // eslint-disable-next-line no-await-in-loop
    await group.save();
    groupsUpdated += 1;
    console.log(`[coa-types] department ${group.id} "${group.name}": "${previous}" -> "${next}" (${resolved.source})`);
  }

  const refreshed = await loadOfficeContext();
  let ledgersUpdated = 0;
  for (const account of refreshed.accounts) {
    const group = refreshed.groups.find((g) => Number(g.id) === Number(account.chartOfGroupId));
    const groupType = group
      ? resolveGroupType(group, refreshed)
      : { type: '' };
    const resolved = resolveLedgerType(account, groupType, {
      ...refreshed,
      groupSection: group?.section,
    });
    const next = canonicalSection(resolved.type);
    if (!next) continue;
    const currentValid = validStoredType(account.accountType);
    const needsFill = !currentValid;
    const officeCorrection = resolved.source === 'office' && currentValid !== 'expense';
    const contradictsGroup = currentValid && groupType.type && currentValid !== groupType.type && groupType.source !== 'office';
    if (!needsFill && !officeCorrection && !contradictsGroup) continue;
    // Do not replace a valid accountType with a weaker default when the group
    // itself has no valid stored type and the ledger is not an office head.
    if (currentValid && !officeCorrection && !groupType.type) continue;
    const previous = account.accountType;
    account.accountType = next;
    // eslint-disable-next-line no-await-in-loop
    await account.save();
    ledgersUpdated += 1;
    console.log(`[coa-types] ledger ${account.id} "${account.name}": "${previous || ''}" -> "${next}" (${resolved.source})`);
  }

  return { groupsUpdated, ledgersUpdated };
}

function normalizeIncomingType(value) {
  return validStoredType(value) || typeFromText(value);
}

module.exports = {
  TYPE_KEYS,
  SECTION_BY_TYPE,
  typeFromText,
  typeFromCode,
  validStoredType,
  canonicalSection,
  resolveGroupType,
  resolveLedgerType,
  attachGroupTypes,
  ensureAccountTypeColumn,
  ensureCoaTypes,
  normalizeIncomingType,
  loadOfficeContext,
};
