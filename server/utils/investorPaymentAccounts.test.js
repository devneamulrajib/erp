const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validateCompanyAccount } = require('./investorPaymentAccounts');

describe('investor payment company accounts', () => {
  const bank = { id: 1, name: 'City Bank', accountType: 'bank', status: 'active' };
  const cash = { id: 2, name: 'Main Cash', accountType: 'cash', status: 'active' };
  const inactive = { id: 3, name: 'Old Bank', accountType: 'bank', status: 'inactive' };

  it('requires a listed bank account for bank receipts', () => {
    assert.match(
      validateCompanyAccount({ method: 'Bank', account: null, lineNo: 1 }),
      /choose the bank account/,
    );
    assert.equal(validateCompanyAccount({ method: 'Bank', account: bank, lineNo: 1 }), '');
  });

  it('requires a Cash in Hand account for cash receipts', () => {
    assert.match(
      validateCompanyAccount({ method: 'Cash', account: bank, lineNo: 2 }),
      /Cash in Hand/,
    );
    assert.equal(validateCompanyAccount({ method: 'Cash', account: cash, lineNo: 2 }), '');
  });

  it('deposits cheques into a listed bank account', () => {
    assert.equal(validateCompanyAccount({ method: 'Cheque', account: bank, lineNo: 1 }), '');
    assert.match(
      validateCompanyAccount({ method: 'Cheque', account: cash, lineNo: 1 }),
      /listed bank account/,
    );
  });

  it('rejects inactive accounts', () => {
    assert.match(
      validateCompanyAccount({ method: 'Bank', account: inactive, lineNo: 1 }),
      /inactive/,
    );
  });
});
