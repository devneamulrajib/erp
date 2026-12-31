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

const VALID_TYPE_LABEL = /^(assets?|liabilit(?:y|ies)|income|expenses?|equity|owners?\s*equity|capital|revenue)$/i;

export function validStoredType(value) {
  const text = String(value || '').trim().replace(/['’]/g, '').replace(/\s+/g, ' ');
  if (!text || !VALID_TYPE_LABEL.test(text)) return '';
  return accountTypeOf(text, '');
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
  return validStoredType(group?.section);
}

// Used only when the stored type is missing or invalid.
export function typeFromNameHint(name) {
  const text = normalizeAccountName(name);
  if (!text) return '';
  if (/\b(loan|payable|payables|creditor|creditors|overdraft)\b/.test(text)) return 'liability';
  if (/\b(sales?|income|revenue)\b/.test(text)) return 'income';
  if (/\b(capital|investor|investors|equity)\b/.test(text)) return 'equity';
  if (/\bfees?\b/.test(text)) return '';
  if (/\b(cash|bank|banks|advance|advances|petty)\b/.test(text)) return 'asset';
  return '';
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

export function resolveGroupType(group, groups = []) {
  const byId = new Map((groups || []).map((row) => [Number(row.id), row]));
  const own = ownGroupType(group);
  if (own) return { type: own, inherited: false, source: 'own' };

  const chain = parentChain(group, byId);
  for (let i = 1; i < chain.length; i += 1) {
    const inherited = ownGroupType(chain[i]);
    if (inherited) return { type: inherited, inherited: true, source: 'parent' };
  }

  const hinted = typeFromNameHint(group?.name);
  if (hinted) return { type: hinted, inherited: true, source: 'name' };

  if (group?.effectiveType && ['asset', 'liability', 'equity', 'income', 'expense'].includes(group.effectiveType)
    && group.typeSource && group.typeSource !== 'office') {
    return { type: group.effectiveType, inherited: !!group.typeInherited, source: group.typeSource };
  }
  return { type: 'expense', inherited: true, source: 'fallback' };
}

export function resolveLedgerType(account, groups = []) {
  // A valid ledger accountType always wins over the department.
  const own = validStoredType(account?.accountType);
  if (own) return { type: own, inherited: false, source: 'own' };

  const group = account?.chartOfGroup
    || (groups || []).find((row) => Number(row.id) === Number(account?.chartOfGroupId));
  const groupStored = validStoredType(group?.section);
  if (groupStored) return { type: groupStored, inherited: true, source: 'group' };

  if (group) {
    const groupType = resolveGroupType(group, groups);
    if (groupType.source === 'parent' && groupType.type) {
      return { type: groupType.type, inherited: true, source: 'group' };
    }
  }

  if (account?.contactType === 'Customer') {
    return { type: 'asset', inherited: true, source: 'contact' };
  }
  if (account?.contactType === 'Supplier' || account?.contactType === 'Investor') {
    return { type: 'liability', inherited: true, source: 'contact' };
  }

  const hinted = typeFromNameHint(account?.name);
  if (hinted) return { type: hinted, inherited: true, source: 'name' };

  if (account?.effectiveType && ['asset', 'liability', 'equity', 'income', 'expense'].includes(account.effectiveType)) {
    return { type: account.effectiveType, inherited: !!account.typeInherited, source: 'api' };
  }
  return { type: 'expense', inherited: true, source: 'fallback' };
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
