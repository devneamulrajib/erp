const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { pickFlatSaleCustomer } = require('./flatSaleCustomer');

describe('flat sale customer name', () => {
  it('prefers the Customer row over a Chart of Account with the same id', () => {
    const customersById = new Map([[1, { id: 1, name: 'Rahim Uddin', mobile: '017' }]]);
    const accountsById = new Map([[1, { id: 1, name: 'Cash in Hand' }]]);
    const picked = pickFlatSaleCustomer({ customerId: 1 }, customersById, accountsById);
    assert.equal(picked.name, 'Rahim Uddin');
    assert.equal(picked.customer.name, 'Rahim Uddin');
  });

  it('falls back to Chart of Account when no Customer row exists', () => {
    const picked = pickFlatSaleCustomer(
      { customerId: 9 },
      new Map(),
      new Map([[9, { id: 9, name: 'Ledger Buyer' }]]),
    );
    assert.equal(picked.name, 'Ledger Buyer');
  });
});
