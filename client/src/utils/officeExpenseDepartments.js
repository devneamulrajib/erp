// Maps Office Expense categories (BudgetCategory rows synced from ledgers)
// onto Department (Chart of Group) trees, including nested subgroups.

const norm = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export function groupIdOfAccount(account) {
  const id = account?.chartOfGroupId ?? account?.chartOfGroup?.id;
  return id == null || id === '' ? '' : String(id);
}

export function descendantGroupIds(groups, rootId) {
  const ids = new Set();
  if (rootId == null || rootId === '') return ids;
  ids.add(String(rootId));
  let added = true;
  while (added) {
    added = false;
    (groups || []).forEach((group) => {
      const id = group?.id == null ? '' : String(group.id);
      const parent = group?.underId == null || group?.underId === '' ? '' : String(group.underId);
      if (id && parent && ids.has(parent) && !ids.has(id)) {
        ids.add(id);
        added = true;
      }
    });
  }
  return ids;
}

export function findAccountForCategory(category, accounts) {
  if (!category) return null;
  const wanted = [category.defaultDrAccount, category.name].map(norm).filter(Boolean);
  if (!wanted.length) return null;
  const hits = (accounts || []).filter((account) => wanted.includes(norm(account?.name)));
  if (hits.length === 1) return hits[0];
  const ledger = hits.filter((account) => !['Customer', 'Supplier', 'Investor'].includes(String(account?.contactType || '')));
  return ledger[0] || hits[0] || null;
}

export function departmentIdForCategory(category, accounts) {
  return groupIdOfAccount(findAccountForCategory(category, accounts));
}

export function categoryBelongsToDepartment(category, departmentId, groups, accounts) {
  if (!departmentId) return true;
  const groupId = departmentIdForCategory(category, accounts);
  if (!groupId) return false;
  return descendantGroupIds(groups, departmentId).has(groupId);
}

export function departmentNameForExpense(expense, accounts, groups) {
  if (expense?.departmentName) return expense.departmentName;
  const account = findAccountForCategory(
    { name: expense?.budgetCategory?.name, defaultDrAccount: expense?.drAccount || expense?.budgetCategory?.defaultDrAccount },
    accounts,
  ) || (accounts || []).find((row) => norm(row.name) === norm(expense?.drAccount));
  const groupId = groupIdOfAccount(account);
  const group = (groups || []).find((row) => String(row.id) === groupId)
    || account?.chartOfGroup;
  return group?.name || '';
}
