// Resolves Asset / Liability / Equity / Income / Expense for chart groups
// and ledgers. Production groups often store section = group name
// ("Administration cost"), so the UI must inherit a real type.
const { ChartOfAccount, ChartOfGroup, BudgetCategory } = require('../models/associations');
const sequelize = require('../config/db');

const TYPE_KEYS = ['asset', 'liability', 'equity', 'income', 'expense'];
const SECTION_BY_TYPE = {
  asset: 'Assets',
  liability: 'Liability',
  equity: "Owner's Equity",
  income: 'Income',
  expense: 'Expense',
};

const cleanText = (v) => String(v ?? '').trim();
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

function canonicalSection(type) {
  return SECTION_BY_TYPE[type] || '';
}

function ownGroupType(group) {
  const row = asPlain(group) || {};
  return typeFromText(row.section) || typeFromText(row.name);
}

function ownLedgerType(account) {
  const row = asPlain(account) || {};
  return typeFromText(row.accountType) || typeFromCode(row.code);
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

function dominantType(types) {
  const counts = {};
  (types || []).forEach((type) => {
    if (!TYPE_KEYS.includes(type)) return;
    counts[type] = (counts[type] || 0) + 1;
  });
  let best = '';
  let bestCount = 0;
  TYPE_KEYS.forEach((type) => {
    if ((counts[type] || 0) > bestCount) {
      best = type;
      bestCount = counts[type];
    }
  });
  return best;
}

function officeHeadNames(categories) {
  const names = new Set();
  (categories || []).forEach((cat) => {
    const row = asPlain(cat) || {};
    [row.name, row.defaultDrAccount].forEach((value) => {
      const key = cleanText(value).replace(/\s+/g, ' ').toLowerCase();
      if (key) names.add(key);
    });
  });
  return names;
}

function groupUsedForOfficeExpense(group, accounts, officeNames) {
  const gid = Number(asPlain(group)?.id);
  return (accounts || []).some((account) => {
    const row = asPlain(account) || {};
    if (Number(row.chartOfGroupId) !== gid) return false;
    const key = cleanText(row.name).replace(/\s+/g, ' ').toLowerCase();
    return officeNames.has(key);
  });
}

function resolveGroupType(group, { groups, accounts, categories } = {}) {
  const byId = groupsById(groups);
  const row = asPlain(group) || {};
  const own = ownGroupType(row);
  if (own) return { type: own, inherited: false, source: 'own' };

  const chain = parentChain(row, byId);
  for (let i = 1; i < chain.length; i += 1) {
    const inherited = ownGroupType(chain[i]);
    if (inherited) return { type: inherited, inherited: true, source: 'parent' };
  }

  const ledgerTypes = (accounts || [])
    .filter((account) => Number(asPlain(account)?.chartOfGroupId) === Number(row.id))
    .map((account) => ownLedgerType(account) || typeFromText(asPlain(account)?.name))
    .filter(Boolean);
  const dominant = dominantType(ledgerTypes);
  if (dominant) return { type: dominant, inherited: true, source: 'ledgers' };

  const officeNames = officeHeadNames(categories);
  if (groupUsedForOfficeExpense(row, accounts, officeNames)) {
    return { type: 'expense', inherited: true, source: 'office' };
  }

  const fromCode = typeFromCode(row.code);
  if (fromCode) return { type: fromCode, inherited: true, source: 'code' };

  return { type: '', inherited: false, source: '' };
}

function resolveLedgerType(account, groupResolution) {
  const own = ownLedgerType(account);
  if (own) return { type: own, inherited: false, source: 'own' };
  if (groupResolution?.type) {
    return { type: groupResolution.type, inherited: true, source: 'group' };
  }
  return { type: '', inherited: false, source: '' };
}

function attachGroupTypes(groups, accounts, categories) {
  return (groups || []).map((group) => {
    const plain = asPlain(group) || {};
    const resolved = resolveGroupType(plain, { groups, accounts, categories });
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
    `SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable FROM information_schema.COLUMNS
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

function sectionNeedsFill(section) {
  return !typeFromText(section);
}

async function ensureCoaTypes() {
  await ensureAccountTypeColumn();
  const [groups, accounts, categories] = await Promise.all([
    ChartOfGroup.findAll(),
    ChartOfAccount.findAll(),
    BudgetCategory.findAll().catch(() => []),
  ]);

  let groupsUpdated = 0;
  for (const group of groups) {
    if (!sectionNeedsFill(group.section)) continue;
    const resolved = resolveGroupType(group, { groups, accounts, categories });
    const section = canonicalSection(resolved.type);
    if (!section) continue;
    group.section = section;
    // eslint-disable-next-line no-await-in-loop
    await group.save();
    groupsUpdated += 1;
  }

  const refreshedGroups = await ChartOfGroup.findAll();
  let ledgersUpdated = 0;
  for (const account of accounts) {
    if (typeFromText(account.accountType)) continue;
    const group = refreshedGroups.find((g) => Number(g.id) === Number(account.chartOfGroupId));
    const groupType = group
      ? resolveGroupType(group, { groups: refreshedGroups, accounts, categories })
      : { type: '' };
    const resolved = resolveLedgerType(account, groupType);
    const label = canonicalSection(resolved.type);
    if (!label) continue;
    account.accountType = label;
    // eslint-disable-next-line no-await-in-loop
    await account.save();
    ledgersUpdated += 1;
  }

  return { groupsUpdated, ledgersUpdated };
}

function normalizeIncomingType(value) {
  return typeFromText(value);
}

module.exports = {
  TYPE_KEYS,
  SECTION_BY_TYPE,
  typeFromText,
  typeFromCode,
  canonicalSection,
  ownGroupType,
  ownLedgerType,
  resolveGroupType,
  resolveLedgerType,
  attachGroupTypes,
  ensureAccountTypeColumn,
  ensureCoaTypes,
  normalizeIncomingType,
};
