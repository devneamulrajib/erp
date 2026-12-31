export function cleanDisplayName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeAccountName(value) {
  return cleanDisplayName(value).toLowerCase();
}

export function findNamedRow(rows, name, excludeId) {
  const wanted = normalizeAccountName(name);
  if (!wanted) return null;
  return (rows || []).find((row) => (
    normalizeAccountName(row?.name) === wanted
    && String(row?.id) !== String(excludeId || '')
  )) || null;
}

export function departmentClashMessage(name) {
  return `A department named ${cleanDisplayName(name)} already exists`;
}

export function categoryClashMessage(name) {
  return `An expense category named ${cleanDisplayName(name)} already exists`;
}

export function accountTypeOf(section, name) {
  const text = `${section || ''} ${name || ''}`.toLowerCase();
  if (text.includes('asset')) return 'asset';
  if (text.includes('liabilit')) return 'liability';
  if (text.includes('equity') || text.includes('capital')) return 'equity';
  if (text.includes('income') || text.includes('revenue')) return 'income';
  if (text.includes('expense')) return 'expense';
  return '';
}

export function typeFromCode(code) {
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

export const TYPE_OPTIONS = [
  { value: 'asset', label: 'Asset', section: 'Assets' },
  { value: 'liability', label: 'Liability', section: 'Liability' },
  { value: 'equity', label: 'Equity', section: "Owner's Equity" },
  { value: 'income', label: 'Income', section: 'Income' },
  { value: 'expense', label: 'Expense', section: 'Expense' },
];

export function sectionForType(type) {
  return TYPE_OPTIONS.find((row) => row.value === type)?.section || '';
}

function ownGroupType(group) {
  return accountTypeOf(group?.section, '') || accountTypeOf('', group?.name);
}

function parentChain(group, byId) {
  const chain = [];
  const seen = new Set();
  let current = group;
  while (current && current.id != null && !seen.has(Number(current.id))) {
    seen.add(Number(current.id));
    chain.push(current);
    current = current.underId != null ? byId.get(Number(current.underId)) : null;
  }
  return chain;
}

function dominantType(types) {
  const counts = {};
  (types || []).forEach((type) => {
    if (!type) return;
    counts[type] = (counts[type] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

export function resolveGroupType(group, groups = [], accounts = [], officeNames = []) {
  if (group?.effectiveType) {
    return { type: group.effectiveType, inherited: !!group.typeInherited, source: group.typeSource || '' };
  }
  const byId = new Map((groups || []).map((row) => [Number(row.id), row]));
  const own = ownGroupType(group);
  if (own) return { type: own, inherited: false, source: 'own' };

  const chain = parentChain(group, byId);
  for (let i = 1; i < chain.length; i += 1) {
    const inherited = ownGroupType(chain[i]);
    if (inherited) return { type: inherited, inherited: true, source: 'parent' };
  }

  const ledgerTypes = (accounts || [])
    .filter((account) => Number(account.chartOfGroupId || account.chartOfGroup?.id) === Number(group?.id))
    .map((account) => accountTypeOf(account.accountType, '') || typeFromCode(account.code) || accountTypeOf('', account.name))
    .filter(Boolean);
  const dominant = dominantType(ledgerTypes);
  if (dominant) return { type: dominant, inherited: true, source: 'ledgers' };

  const office = new Set((officeNames || []).map((name) => normalizeAccountName(name)));
  const usedForOffice = (accounts || []).some((account) => (
    Number(account.chartOfGroupId || account.chartOfGroup?.id) === Number(group?.id)
    && office.has(normalizeAccountName(account.name))
  ));
  if (usedForOffice) return { type: 'expense', inherited: true, source: 'office' };
  const fromCode = typeFromCode(group?.code);
  if (fromCode) return { type: fromCode, inherited: true, source: 'code' };
  return { type: '', inherited: false, source: '' };
}

export function resolveLedgerType(account, groups = [], accounts = [], officeNames = []) {
  const own = accountTypeOf(account?.accountType, '') || typeFromCode(account?.code);
  if (own) return { type: own, inherited: false, source: 'own' };
  const group = account?.chartOfGroup
    || (groups || []).find((row) => Number(row.id) === Number(account?.chartOfGroupId));
  const groupType = resolveGroupType(group, groups, accounts, officeNames);
  if (groupType.type) return { type: groupType.type, inherited: true, source: 'group' };
  return { type: '', inherited: false, source: '' };
}

export const TYPE_BADGE = {
  asset: 'bg-sky-50 text-sky-800 border-sky-200',
  liability: 'bg-amber-50 text-amber-800 border-amber-200',
  equity: 'bg-violet-50 text-violet-800 border-violet-200',
  income: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  expense: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const TYPE_LABEL = {
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expense',
};
