// Validates the company Bank / Cash in Hand account chosen on an investor
// receipt or payout line. Cash must land in a Cash in Hand account; Bank and
// Cheque must land in a listed bank (or MFS) account.

const { inferAccountType } = require('./cashFlow');

function isInactive(account) {
  return String(account?.status || 'active').toLowerCase() === 'inactive';
}

function accountKind(account) {
  return inferAccountType(account);
}

function expectedKind(method) {
  return method === 'Cash' ? 'cash' : 'bank';
}

function validateCompanyAccount({ method, account, lineNo, purpose = 'receipt' }) {
  const n = lineNo || 1;
  const verb = purpose === 'payout' ? 'paid from' : 'received into';
  if (!account) {
    if (method === 'Cash') {
      return `Line ${n}: choose the Cash in Hand account this payment is ${verb}.`;
    }
    return `Line ${n}: choose the bank account this payment is ${verb}.`;
  }
  if (isInactive(account)) {
    return `Line ${n}: ${account.name} is inactive. Choose another account.`;
  }
  const kind = accountKind(account);
  if (method === 'Cash' && kind !== 'cash') {
    return `Line ${n}: cash payments must use a Cash in Hand account.`;
  }
  if (method !== 'Cash' && kind === 'cash') {
    return `Line ${n}: bank and cheque payments must use a listed bank account.`;
  }
  return '';
}

module.exports = {
  accountKind,
  expectedKind,
  isInactive,
  validateCompanyAccount,
};
