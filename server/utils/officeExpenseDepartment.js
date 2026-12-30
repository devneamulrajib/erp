// Resolves the Department (Chart of Group) for a saved office expense from
// its debit ledger, then from the expense category name. Used by list/history
// so View all expenses can show Department without storing a new FK.
const { ChartOfAccount, ChartOfGroup } = require('../models/associations');

const cleanText = (v) => String(v ?? '').trim();
const norm = (v) => cleanText(v).replace(/\s+/g, ' ').toLowerCase();

function asPlain(row) {
  if (!row) return row;
  return typeof row.toJSON === 'function' ? row.toJSON() : (typeof row.get === 'function' ? row.get({ plain: true }) : row);
}

async function loadAccountIndex() {
  const accounts = await ChartOfAccount.findAll({
    include: [{
      model: ChartOfGroup,
      as: 'chartOfGroup',
      attributes: ['id', 'name', 'section', 'underId'],
    }],
  });
  const byName = new Map();
  accounts.forEach((account) => {
    const row = asPlain(account);
    const key = norm(row.name);
    if (!key) return;
    const existing = byName.get(key);
    if (!existing) byName.set(key, row);
  });
  return byName;
}

function departmentFromAccount(account) {
  const group = account?.chartOfGroup;
  if (!group?.id && !group?.name) return { departmentId: null, departmentName: '' };
  return {
    departmentId: group.id || account.chartOfGroupId || null,
    departmentName: group.name || '',
  };
}

function lookupAccount(byName, names) {
  for (const name of names) {
    const hit = byName.get(norm(name));
    if (hit) return hit;
  }
  return null;
}

async function attachOfficeExpenseMeta(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return list;
  const byName = await loadAccountIndex();
  return list.map((row) => {
    const plain = asPlain(row) || {};
    const account = lookupAccount(byName, [
      plain.drAccount,
      plain.budgetCategory?.defaultDrAccount,
      plain.budgetCategory?.name,
    ]);
    const dept = departmentFromAccount(account);
    const projectName = plain.project?.name || (plain.projectId ? '' : 'Head Office');
    return {
      ...plain,
      departmentId: dept.departmentId,
      departmentName: dept.departmentName || '',
      projectName: projectName || 'Head Office',
    };
  });
}

async function serializeOfficeExpensePayload(payload) {
  if (Array.isArray(payload)) return attachOfficeExpenseMeta(payload);
  if (payload && Array.isArray(payload.rows)) {
    return { ...payload, rows: await attachOfficeExpenseMeta(payload.rows) };
  }
  if (payload && payload.id) {
    const [one] = await attachOfficeExpenseMeta([payload]);
    return one;
  }
  return payload;
}

function parseProjectId(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === 'null' || value === 'Head Office') return null;
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : null;
}

module.exports = {
  attachOfficeExpenseMeta,
  serializeOfficeExpensePayload,
  parseProjectId,
};
