const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeAccountName,
  findNameClash,
  departmentClashMessage,
  categoryClashMessage,
} = require('./accountName');
const {
  cleanMethod,
  cleanMfsProvider,
  paymentStatusFor,
  formatPaymentLabel,
} = require('./officeExpensePayment');

describe('account name uniqueness', () => {
  it('treats case, trim, and extra spaces as the same name', () => {
    assert.equal(normalizeAccountName('  Office   Tea '), 'office tea');
    const rows = [{ id: 1, name: 'Office Tea' }, { id: 2, name: 'Fuel' }];
    assert.equal(findNameClash(rows, 'office  tea').id, 1);
    assert.equal(findNameClash(rows, 'Office Tea', 1), null);
    assert.equal(departmentClashMessage('Admin'), 'A department named Admin already exists');
    assert.equal(categoryClashMessage('Fuel'), 'An expense category named Fuel already exists');
  });
});

describe('office expense payment methods', () => {
  it('accepts MFS and Pay later and marks Pay later as due', () => {
    assert.equal(cleanMethod('MFS'), 'MFS');
    assert.equal(cleanMethod('pay later'), 'Pay later');
    assert.equal(cleanMfsProvider('bkash'), 'bKash');
    assert.equal(cleanMfsProvider('Nagad'), 'Nagad');
    assert.equal(paymentStatusFor('Pay later'), 'due');
    assert.equal(paymentStatusFor('Cash'), 'paid');
    assert.equal(formatPaymentLabel({ paymentMethod: 'MFS', mfsProvider: 'bKash' }), 'MFS · bKash');
  });
});
