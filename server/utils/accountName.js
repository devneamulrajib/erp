// Shared name rules for Department (chart group) and Chart of Accounts
// ledgers. Comparison ignores case, trims, and collapses inner spaces.
// Existing duplicate rows are left alone; only create / rename is blocked.

const cleanDisplayName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

const normalizeAccountName = (value) => cleanDisplayName(value).toLowerCase();

function findNameClash(rows, name, excludeId) {
  const wanted = normalizeAccountName(name);
  if (!wanted) return null;
  return (rows || []).find((row) => (
    normalizeAccountName(row?.name) === wanted
    && String(row?.id) !== String(excludeId || '')
  )) || null;
}

function departmentClashMessage(name) {
  return `A department named ${cleanDisplayName(name)} already exists`;
}

function categoryClashMessage(name) {
  return `An expense category named ${cleanDisplayName(name)} already exists`;
}

function accountClashMessage(name) {
  return `An account named ${cleanDisplayName(name)} already exists`;
}

module.exports = {
  cleanDisplayName,
  normalizeAccountName,
  findNameClash,
  departmentClashMessage,
  categoryClashMessage,
  accountClashMessage,
};
