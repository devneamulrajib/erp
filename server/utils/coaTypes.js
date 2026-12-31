// Resolves Asset / Liability / Equity / Income / Expense for chart groups
// and ledgers.
//
// A valid stored type is never overridden for display or by the boot backfill.
// A type is filled only when the stored value is missing or invalid:
//   1. parent group's valid stored type
//   2. name hints (cash/bank/advance, loan/payable, sales/income, capital/investor)
//   3. Expense
// Code prefixes are not used. Office-expense links do not change a type.
const { ChartOfAccount, ChartOfGroup, BankAccount } = require('../models/associations');
const sequelize = require('../config/db');

const TYPE_KEYS = ['asset', 'liability', 'equity', 'income', 'expense'];
const SECTION_BY_TYPE = {
  asset: 'Assets',
  liability: 'Liability',
  equity: "Owner's Equity",
  income: 'Income',
  expense: 'Expense',
};
const VALID_TYPE_LABEL = /^(assets?|liabilit(?:y|ies)|income|expenses?|equity|owners?\s*equity|capital|revenue)$/i;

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
  const text = cleanText(value).replace(/['’]/g, '').replace(/\s+/g, ' ');
  if (!text) return '';
  if (VALID_TYPE_LABEL.test(text)) return typeFromText(text);
  return '';
}

function canonicalSection(type) {
  return SECTION_BY_TYPE[type] || '';
}

// Name hints apply only when the stored type is missing or invalid.
// Liability and income words are checked before bank/cash so "Bank loan"
// and "Bank fees" are not forced to Asset by the word bank. Bank fees keeps
// a valid stored Expense type, and the restore migration writes Expense
// when that stored type is missing.
function typeFromNameHint(name) {
  const text = normName(name);
  if (!text) return '';
  if (/\b(loan|payable|payables|creditor|creditors|overdraft)\b/.test(text)) return 'liability';
  if (/\b(sales?|income|revenue)\b/.test(text)) return 'income';
  if (/\b(capital|investor|investors|equity)\b/.test(text)) return 'equity';
  if (/\bfees?\b/.test(text)) return '';
  if (/\b(cash|bank|banks|advance|advances|petty)\b/.test(text)) return 'asset';
  return '';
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

function storedGroupType(group) {
  const row = asPlain(group) || {};
  return validStoredType(row.section);
}

function resolveGroupType(group, { groups } = {}) {
  const byId = groupsById(groups);
  const row = asPlain(group) || {};

  const own = storedGroupType(row);
  if (own) return { type: own, inherited: false, source: 'own' };

  const chain = parentChain(row, byId);
  for (let i = 1; i < chain.length; i += 1) {
    const inherited = storedGroupType(chain[i]);
    if (inherited) return { type: inherited, inherited: true, source: 'parent' };
  }

  const hinted = typeFromNameHint(row.name);
  if (hinted) return { type: hinted, inherited: true, source: 'name' };

  return { type: 'expense', inherited: true, source: 'fallback' };
}

function resolveLedgerType(account, groupResolution, context = {}) {
  const row = asPlain(account) || {};
  const accountType = validStoredType(row.accountType);
  if (accountType) {
    return { type: accountType, inherited: false, source: 'own' };
  }

  const groupStored = validStoredType(context.groupSection);
  if (groupStored) {
    return { type: groupStored, inherited: true, source: 'group' };
  }

  const groups = context.groups || [];
  const group = row.chartOfGroup
    || groups.find((item) => Number(asPlain(item)?.id) === Number(row.chartOfGroupId));
  if (group) {
    const parentType = storedGroupType(group) || (() => {
      const resolved = resolveGroupType(group, { groups: groups.length ? groups : [group] });
      return resolved.source === 'parent' ? resolved.type : '';
    })();
    if (parentType) return { type: parentType, inherited: true, source: 'group' };
  } else if (groupResolution?.source === 'own' || groupResolution?.source === 'parent') {
    if (groupResolution.type) {
      return { type: groupResolution.type, inherited: true, source: 'group' };
    }
  }

  const contactType = String(row.contactType || '');
  if (contactType === 'Customer') return { type: 'asset', inherited: true, source: 'contact' };
  if (contactType === 'Supplier' || contactType === 'Investor') {
    return { type: 'liability', inherited: true, source: 'contact' };
  }

  const hinted = typeFromNameHint(row.name);
  if (hinted) return { type: hinted, inherited: true, source: 'name' };

  return { type: 'expense', inherited: true, source: 'fallback' };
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

// Balance sheet and P&L group by this label. A valid ledger type wins so a
// restored Cash or Bank ledger is not classified from a department name.
function reportSectionForAccount(account, groups = []) {
  const row = asPlain(account) || {};
  const group = row.chartOfGroup
    || (groups || []).find((item) => Number(asPlain(item)?.id) === Number(row.chartOfGroupId));
  const resolved = resolveLedgerType(row, group ? resolveGroupType(group, { groups }) : null, {
    groups,
    groupSection: group?.section,
  });
  return canonicalSection(resolved.type) || 'Expense';
}

function reportTypeForAccount(account, groups = []) {
  return validStoredType(reportSectionForAccount(account, groups)) || 'expense';
}

// Debit-positive ledger balance. Liability, equity, and income are shown
// credit-positive on the statements so Assets can equal Liabilities + Equity.
function statementBalance(account, debit, credit, groups = []) {
  const row = asPlain(account) || {};
  const raw = (Number(row.openingBalance) || 0) + (Number(debit) || 0) - (Number(credit) || 0);
  const type = reportTypeForAccount(row, groups);
  if (type === 'liability' || type === 'equity' || type === 'income') return -raw;
  return raw;
}

function defaultTypeForNewLedger({ contactType, cashOrBank } = {}) {
  if (cashOrBank) return 'Assets';
  if (contactType === 'Customer') return 'Assets';
  if (contactType === 'Supplier' || contactType === 'Investor') return 'Liability';
  return '';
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
  const [groups, accounts] = await Promise.all([
    ChartOfGroup.findAll(),
    ChartOfAccount.findAll(),
  ]);
  return { groups, accounts, categories: [], expenses: [] };
}

// Fills only missing or invalid types. A valid stored type is left unchanged.
async function ensureCoaTypes() {
  await ensureAccountTypeColumn();
  const context = await loadOfficeContext();
  const { groups, accounts } = context;

  let groupsUpdated = 0;
  for (const group of groups) {
    if (validStoredType(group.section)) continue;
    const resolved = resolveGroupType(group, { groups, accounts });
    const next = canonicalSection(resolved.type);
    if (!next) continue;
    const previous = group.section;
    group.section = next;
    // eslint-disable-next-line no-await-in-loop
    await group.save();
    groupsUpdated += 1;
    console.log(`[coa-types] department ${group.id} "${group.name}": "${previous}" -> "${next}" (${resolved.source})`);
  }

  const refreshedGroups = await ChartOfGroup.findAll();
  const refreshedAccounts = await ChartOfAccount.findAll();
  let ledgersUpdated = 0;
  for (const account of refreshedAccounts) {
    if (validStoredType(account.accountType)) continue;
    const group = refreshedGroups.find((g) => Number(g.id) === Number(account.chartOfGroupId));
    const groupType = group ? resolveGroupType(group, { groups: refreshedGroups }) : { type: '' };
    const resolved = resolveLedgerType(account, groupType, {
      groups: refreshedGroups,
      groupSection: group?.section,
    });
    const next = canonicalSection(resolved.type);
    if (!next) continue;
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

function namesMatch(actual, expected) {
  return normName(actual) === normName(expected);
}

// Production ids from the #47 overwrite. A row is restored only when both
// the id and the name match, so another database with different ids is left alone.
const RESTORE_LEDGERS = [
  { id: 42, name: 'Cash', type: 'asset' },
  { id: 47, name: 'Cash in Hand', type: 'asset' },
  { id: 51, name: 'Cash in Custody', type: 'asset' },
  { id: 55, name: 'City Bank', type: 'asset' },
  { id: 56, name: 'BRAC Bank', type: 'asset' },
  { id: 57, name: 'DBBL', type: 'asset' },
  { id: 52, name: 'Staff Advance', type: 'asset' },
  { id: 59, name: 'Material Purchase', type: 'asset' },
  { id: 18, name: 'Computer', type: 'asset' },
  { id: 19, name: 'Printer', type: 'asset' },
  { id: 20, name: 'Fan', type: 'asset' },
  { id: 21, name: 'AC', type: 'asset' },
  { id: 22, name: 'Freeze', type: 'asset' },
  { id: 23, name: 'Others', type: 'asset' },
  { id: 44, name: 'Project', type: 'income' },
  { id: 54, name: 'test', type: 'income' },
];

const RESTORE_GROUPS = [
  { id: 4, name: 'New Assets Purchase', type: 'asset' },
  { id: 9, name: 'Project', type: 'income' },
];

// Office spending that #47 set to Expense. Left as Expense.
const KEEP_EXPENSE_LEDGERS = [
  { id: 1, name: 'Office Rent' },
  { id: 2, name: 'Office Rent' },
  { id: 3, name: 'Service Charge' },
  { id: 4, name: 'Service Charge' },
  { id: 5, name: 'Electricity' },
  { id: 6, name: 'Internet' },
  { id: 7, name: 'Water' },
  { id: 8, name: 'Gas' },
  { id: 9, name: 'News Paper' },
  { id: 10, name: 'Dish' },
  { id: 11, name: 'Stationery' },
  { id: 12, name: 'SIM' },
  { id: 13, name: 'Cleaning Items' },
  { id: 14, name: 'Office Maintenance' },
  { id: 15, name: 'Stuff Food' },
  { id: 16, name: 'Guest Food' },
  { id: 17, name: 'Meeting Food' },
  { id: 45, name: 'Passport Size Picture' },
  { id: 50, name: 'Site Labor' },
  { id: 61, name: 'Building model' },
  { id: 62, name: 'lunch bill' },
  { id: 63, name: 'Repair' },
  { id: 64, name: 'Transportation' },
  { id: 65, name: 'Bank fees' },
  { id: 66, name: 'Map Print' },
];

function findRestoreTarget(rows, target) {
  return (rows || []).find((row) => Number(asPlain(row)?.id) === Number(target.id) && namesMatch(asPlain(row)?.name, target.name)) || null;
}

async function writeLedgerType(account, next, reason, stats) {
  const current = validStoredType(account.accountType);
  const wanted = validStoredType(next) || next;
  if (current === wanted && cleanText(account.accountType) === canonicalSection(wanted)) {
    stats.ledgersUnchanged += 1;
    return;
  }
  if (current === wanted) {
    // Canonical label may differ ("Asset" vs "Assets"); normalise without
    // changing the accounting type.
    const previous = account.accountType;
    account.accountType = canonicalSection(wanted);
    await account.save();
    stats.ledgersUpdated += 1;
    console.log(`[coa-restore] ledger ${account.id} "${account.name}": "${previous || ''}" -> "${account.accountType}" (${reason})`);
    return;
  }
  const previous = account.accountType;
  account.accountType = canonicalSection(wanted);
  await account.save();
  stats.ledgersUpdated += 1;
  console.log(`[coa-restore] ledger ${account.id} "${account.name}": "${previous || ''}" -> "${account.accountType}" (${reason})`);
}

async function writeGroupType(group, next, reason, stats) {
  const wanted = canonicalSection(validStoredType(next) || next);
  if (cleanText(group.section) === wanted) {
    stats.groupsUnchanged += 1;
    return;
  }
  const previous = group.section;
  group.section = wanted;
  await group.save();
  stats.groupsUpdated += 1;
  console.log(`[coa-restore] department ${group.id} "${group.name}": "${previous}" -> "${wanted}" (${reason})`);
}

// Restores types that #47 wrote as Expense. Safe to run more than once.
// Does not change balances, opening balances, or voucher postings.
async function restoreCoaTypes() {
  await ensureAccountTypeColumn();
  const stats = {
    groupsUpdated: 0,
    groupsUnchanged: 0,
    ledgersUpdated: 0,
    ledgersUnchanged: 0,
    skipped: 0,
  };

  const groups = await ChartOfGroup.findAll();
  const accounts = await ChartOfAccount.findAll();

  for (const target of RESTORE_GROUPS) {
    const group = findRestoreTarget(groups, target);
    if (!group) {
      const byId = groups.find((row) => Number(row.id) === Number(target.id));
      stats.skipped += 1;
      console.log(`[coa-restore] skip department ${target.id} "${target.name}": ${byId ? `name is "${byId.name}"` : 'not found'}`);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await writeGroupType(group, target.type, 'restore', stats);
  }

  for (const target of RESTORE_LEDGERS) {
    const account = findRestoreTarget(accounts, target);
    if (!account) {
      const byId = accounts.find((row) => Number(row.id) === Number(target.id));
      stats.skipped += 1;
      console.log(`[coa-restore] skip ledger ${target.id} "${target.name}": ${byId ? `name is "${byId.name}"` : 'not found'}`);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await writeLedgerType(account, target.type, 'restore', stats);
  }

  const keepIds = new Set();
  for (const target of KEEP_EXPENSE_LEDGERS) {
    const account = findRestoreTarget(accounts, target);
    if (!account) {
      stats.skipped += 1;
      console.log(`[coa-restore] skip keep-expense ledger ${target.id} "${target.name}": id and name did not both match`);
      continue;
    }
    keepIds.add(Number(account.id));
    if (validStoredType(account.accountType) === 'expense') {
      stats.ledgersUnchanged += 1;
      console.log(`[coa-restore] ledger ${account.id} "${account.name}" stays Expense`);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await writeLedgerType(account, 'expense', 'keep-expense', stats);
  }

  let bankRows = [];
  try {
    bankRows = await BankAccount.findAll({ attributes: ['id', 'name', 'chartOfAccountId', 'accountType'] });
  } catch (err) {
    console.log(`[coa-restore] bank/cash accounts could not be read: ${err.message}`);
  }
  const linkedIds = new Set();
  const bankNames = new Set();
  bankRows.forEach((row) => {
    if (row.chartOfAccountId) linkedIds.add(Number(row.chartOfAccountId));
    const key = normName(row.name);
    if (key) bankNames.add(key);
  });

  const latestAccounts = await ChartOfAccount.findAll();
  for (const account of latestAccounts) {
    const linked = linkedIds.has(Number(account.id)) || bankNames.has(normName(account.name));
    if (!linked) continue;
    if (keepIds.has(Number(account.id))) continue;
    // eslint-disable-next-line no-await-in-loop
    await writeLedgerType(account, 'asset', 'bank-cash-link', stats);
  }

  const missingGroups = await ChartOfGroup.findAll();
  for (const group of missingGroups) {
    if (!namesMatch(group.name, 'Miscellaneous')) continue;
    if (validStoredType(group.section)) {
      stats.groupsUnchanged += 1;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await writeGroupType(group, 'expense', 'missing-type', stats);
  }

  const missingLedgers = await ChartOfAccount.findAll();
  for (const account of missingLedgers) {
    if (!namesMatch(account.name, 'Jakaria Hossain') && !namesMatch(account.name, 'Rajib ABC')) continue;
    if (validStoredType(account.accountType)) {
      stats.ledgersUnchanged += 1;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    await writeLedgerType(account, 'expense', 'missing-type', stats);
  }

  return stats;
}

module.exports = {
  TYPE_KEYS,
  SECTION_BY_TYPE,
  RESTORE_LEDGERS,
  RESTORE_GROUPS,
  KEEP_EXPENSE_LEDGERS,
  typeFromText,
  typeFromCode,
  typeFromNameHint,
  validStoredType,
  canonicalSection,
  namesMatch,
  findRestoreTarget,
  resolveGroupType,
  resolveLedgerType,
  attachGroupTypes,
  reportSectionForAccount,
  reportTypeForAccount,
  statementBalance,
  defaultTypeForNewLedger,
  ensureAccountTypeColumn,
  ensureCoaTypes,
  restoreCoaTypes,
  normalizeIncomingType,
  loadOfficeContext,
};
