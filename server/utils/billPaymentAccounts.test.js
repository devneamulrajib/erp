const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMethod, bdt } = require('./billPaymentAccounts');
const { validateCompanyAccount } = require('./investorPaymentAccounts');

describe('bill payment method normalisation', () => {
  it('maps cheque flags and labels onto Cash, Bank or Cheque', () => {
    assert.equal(normalizeMethod('Cash', false), 'Cash');
    assert.equal(normalizeMethod('Bank', false), 'Bank');
    assert.equal(normalizeMethod('Cash', true), 'Cheque');
    assert.equal(normalizeMethod('Cheque', false), 'Cheque');
  });
});

describe('listed account rules for outgoing bill payments', () => {
  const cash = { id: 1, name: 'Main Cash in Hand', accountType: 'cash', status: 'active' };
  const bank = { id: 2, name: 'City Bank', accountType: 'bank', status: 'active' };

  it('requires a Cash in Hand account for cash payouts', () => {
    assert.match(
      validateCompanyAccount({ method: 'Cash', account: null, purpose: 'payout' }),
      /Cash in Hand/
    );
    assert.equal(validateCompanyAccount({ method: 'Cash', account: cash, purpose: 'payout' }), '');
    assert.match(
      validateCompanyAccount({ method: 'Cash', account: bank, purpose: 'payout' }),
      /Cash in Hand/
    );
  });

  it('requires a listed bank account for bank and cheque payouts', () => {
    assert.equal(validateCompanyAccount({ method: 'Bank', account: bank, purpose: 'payout' }), '');
    assert.equal(validateCompanyAccount({ method: 'Cheque', account: bank, purpose: 'payout' }), '');
    assert.match(
      validateCompanyAccount({ method: 'Cheque', account: cash, purpose: 'payout' }),
      /bank account/
    );
  });

  it('formats available-balance amounts for overdraft messages', () => {
    assert.equal(bdt(0), '৳0');
    assert.match(bdt(500000), /5,00,000/);
  });
});
