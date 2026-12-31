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
