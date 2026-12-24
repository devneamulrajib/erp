// Project cost categories used by Expense Entry, Project P&L, Project 360,
// costing, and the closeout report. Material stays on POs / supplier bills.
//
//   contractor  Contractor & services
//   labour      Labour
//   site        Field cash
//   other       Other expenses
//
// Ledger groups under Expenses / Direct expenses carry `costCategory`.
// Accounts inherit it from their group unless they have their own value.
// Saved expenses store the resolved category so reports stay stable if a
// group is later renamed.

const PROJECT_COST_CATEGORIES = [
  {
    key: 'contractor',
    label: 'Contractor & services',
    groupName: 'Contractor & Services',
    hint: 'Contractor bills and contractor / service spending on this project',
  },
  {
    key: 'labour',
    label: 'Labour',
    groupName: 'Labour',
    hint: 'Labour bills and site labour spending on this project',
  },
  {
    key: 'site',
    label: 'Field cash',
    groupName: 'Field Cash',
    hint: 'Paid fund requisitions and field cash recorded on this project',
  },
  {
    key: 'other',
    label: 'Other expenses',
    groupName: 'Other Project Expenses',
    hint: 'Other expenses and payments recorded on this project',
  },
];

const CATEGORY_KEYS = new Set(PROJECT_COST_CATEGORIES.map((c) => c.key));
const CATEGORY_BY_KEY = Object.fromEntries(PROJECT_COST_CATEGORIES.map((c) => [c.key, c]));

const cleanText = (v) => String(v ?? '').trim();
const norm = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();

function isCostCategory(value) {
  return CATEGORY_KEYS.has(String(value || '').trim());
}

function normalizeCostCategory(value) {
  const key = String(value || '').trim().toLowerCase();
  if (CATEGORY_KEYS.has(key)) return key;
  if (key === 'contractor & services' || key === 'contractor and services') return 'contractor';
  if (key === 'field cash' || key === 'site cash') return 'site';
  if (key === 'other expenses' || key === 'other project expenses') return 'other';
  return '';
}

function categoryLabel(key) {
  return CATEGORY_BY_KEY[key]?.label || '';
}

function categoryGroupName(key) {
  return CATEGORY_BY_KEY[key]?.groupName || '';
}

// Obvious name matches used by the idempotent migration and as a fallback
// when an older expense has no stored category yet.
function inferCostCategoryFromName(name) {
  const n = norm(name);
  if (!n) return '';
  if (/\b(contractor|sub[- ]?contract|civil work|service work)\b/.test(n) && !/service charge/.test(n)) {
    return 'contractor';
  }
  if (/\b(labou?r|labou?rers?|workers?|mason|helper|site labou?r)\b/.test(n)) return 'labour';
  if (/\b(field cash|site cash|site fund|field expense|site expense)\b/.test(n)) return 'site';
  if (/\b(other project expenses?|other expenses?)\b/.test(n)) return 'other';
  return '';
}

function groupCostCategory(group, groupsById) {
  const seen = new Set();
  let current = group || null;
  while (current && current.id != null && !seen.has(Number(current.id))) {
    seen.add(Number(current.id));
    const stored = normalizeCostCategory(current.costCategory);
    if (stored) return stored;
    const fromName = inferCostCategoryFromName(current.name);
    if (fromName && PROJECT_COST_CATEGORIES.some((c) => norm(c.groupName) === norm(current.name))) {
      return fromName;
    }
    const parentId = current.underId;
    current = parentId != null && groupsById ? groupsById.get(Number(parentId)) || null : null;
  }
  return '';
}

function accountCostCategory(account, groupsById) {
  if (!account) return '';
  const stored = normalizeCostCategory(account.costCategory);
  if (stored) return stored;
  const group = account.chartOfGroup
    || (account.chartOfGroupId != null && groupsById ? groupsById.get(Number(account.chartOfGroupId)) : null);
  const fromGroup = groupCostCategory(group, groupsById);
  if (fromGroup) return fromGroup;
  return inferCostCategoryFromName(account.name);
}

function expenseCostCategory(expense, { account, group, groupsById } = {}) {
  const stored = normalizeCostCategory(expense?.costCategory);
  if (stored) return stored;
  const fromAccount = accountCostCategory(account, groupsById);
  if (fromAccount) return fromAccount;
  const fromGroup = groupCostCategory(group, groupsById);
  if (fromGroup) return fromGroup;
  const fromName = inferCostCategoryFromName(expense?.drAccount)
    || inferCostCategoryFromName(expense?.category);
  return fromName || 'other';
}

function bucketExpenseAmount(totals, category, amount) {
  const key = isCostCategory(category) ? category : 'other';
  totals[key] = (Number(totals[key]) || 0) + (Number(amount) || 0);
  return totals;
}

function emptyCostBuckets() {
  return { material: 0, contractor: 0, labour: 0, site: 0, other: 0 };
}

module.exports = {
  PROJECT_COST_CATEGORIES,
  CATEGORY_KEYS,
  isCostCategory,
  normalizeCostCategory,
  categoryLabel,
  categoryGroupName,
  inferCostCategoryFromName,
  groupCostCategory,
  accountCostCategory,
  expenseCostCategory,
  bucketExpenseAmount,
  emptyCostBuckets,
  norm,
};
