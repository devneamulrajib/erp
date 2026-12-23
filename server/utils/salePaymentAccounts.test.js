const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMethod } = require('./salePaymentAccounts');

describe('sale payment methods', () => {
  it('normalises Cash, Bank and Cheque', () => {
    assert.equal(normalizeMethod('Cash'), 'Cash');
    assert.equal(normalizeMethod('Bank'), 'Bank');
    assert.equal(normalizeMethod('Cheque'), 'Cheque');
    assert.equal(normalizeMethod('bank transfer'), 'Bank');
    assert.equal(normalizeMethod('', true), 'Cheque');
  });
});
