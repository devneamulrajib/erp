const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  pickCustomerGroup,
  customerWriteFields,
  explicitGroupId,
} = require('./customerChartGroup');

describe('customer chart of group defaults', () => {
  it('prefers Sundry Debtors over a generic Customers group', () => {
    const picked = pickCustomerGroup([
      { id: 1, name: 'Cash in Hand' },
      { id: 2, name: 'Customers' },
      { id: 3, name: 'Sundry Debtors' },
    ]);
    assert.equal(picked.id, 3);
  });

  it('matches Accounts Receivable and Trade Debtors', () => {
    assert.equal(pickCustomerGroup([{ id: 8, name: 'Accounts Receivable' }]).id, 8);
    assert.equal(pickCustomerGroup([{ id: 9, name: 'Trade Debtors' }]).id, 9);
  });

  it('returns null when no customer-like group exists', () => {
    assert.equal(pickCustomerGroup([{ id: 1, name: 'Cash in Hand' }]), null);
    assert.equal(pickCustomerGroup([]), null);
  });

  it('defaults omitted opening balance, credit limit, due date and buyer reference', () => {
    const fields = customerWriteFields({ name: ' Sajjad Hossain ', mobile: '01711000000' });
    assert.equal(fields.name, 'Sajjad Hossain');
    assert.equal(fields.mobile, '01711000000');
    assert.equal(fields.openingBalance, 0);
    assert.equal(fields.creditLimit, 0);
    assert.equal(fields.dueDate, null);
    assert.equal(fields.buyerReference, null);
    assert.equal(fields.email, null);
  });

  it('reads chartOfGroup, chartOfGroupId, or chartGroup from the payload', () => {
    assert.equal(explicitGroupId({ chartOfGroup: '12' }), 12);
    assert.equal(explicitGroupId({ chartOfGroupId: 7 }), 7);
    assert.equal(explicitGroupId({ chartGroup: 4 }), 4);
    assert.equal(explicitGroupId({}), null);
  });
});
