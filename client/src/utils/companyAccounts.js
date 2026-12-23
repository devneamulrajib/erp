// Helpers for listed Bank / Cash in Hand accounts on payment forms.

export const formatAccountMoney = (amount) => `৳ ${Number(amount || 0).toLocaleString('en-IN')}`;

export function isCashAccount(account) {
  const type = String(account?.accountType || '').trim().toLowerCase();
  if (type === 'cash' || type === 'cash in hand') return true;
  if (type === 'bank' || type === 'mfs') return false;
  const label = String(account?.name || account?.bankName || '').toLowerCase();
  if (/(bkash|b-kash|nagad|rocket|upay|\bmfs\b|mobile)/.test(label)) return false;
  return /(cash|petty|in hand)/.test(label);
}

export function accountsForMethod(accounts, method) {
  const list = Array.isArray(accounts) ? accounts : [];
  const cash = String(method || '').trim().toLowerCase() === 'cash';
  if (cash) return list.filter(isCashAccount);
  return list.filter((account) => !isCashAccount(account));
}

export function defaultAccountId(accounts, method) {
  const list = accountsForMethod(accounts, method);
  return list[0] ? String(list[0].id) : '';
}

export function findAccount(accounts, id) {
  if (id == null || id === '') return null;
  return (accounts || []).find((account) => String(account.id) === String(id)) || null;
}

export function accountOptionLabel(account) {
  if (!account) return '';
  const balance = formatAccountMoney(account.currentBalance);
  if (isCashAccount(account)) {
    return `${account.name} · Cash in Hand · ${balance}`;
  }
  const parts = [account.name];
  if (account.bankName && account.bankName !== account.name) parts.push(account.bankName);
  if (account.accountNumber) parts.push(account.accountNumber);
  parts.push(balance);
  return parts.join(' · ');
}

export function payFromOptionLabel(account) {
  if (!account) return '';
  const balance = formatAccountMoney(account.currentBalance);
  if (isCashAccount(account)) {
    return `${account.name} — Available: ${balance}`;
  }
  const bank = account.bankName || account.name;
  const number = account.accountNumber ? ` (${account.accountNumber})` : '';
  return `${bank}${number} — Available: ${balance}`;
}

export function receiveOptionLabel(account) {
  if (!account) return '';
  const balance = formatAccountMoney(account.currentBalance);
  if (isCashAccount(account)) {
    return `${account.name} — Available: ${balance}`;
  }
  const parts = [account.name];
  if (account.bankName && account.bankName !== account.name) parts.push(account.bankName);
  if (account.accountNumber) parts.push(account.accountNumber);
  return `${parts.join(' · ')} — Available: ${balance}`;
}
