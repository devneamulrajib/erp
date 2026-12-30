const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseProjectId } = require('./officeExpenseDepartment');

describe('office expense project id', () => {
  it('stores Head Office as null and keeps a real project id', () => {
    assert.equal(parseProjectId(''), null);
    assert.equal(parseProjectId('Head Office'), null);
    assert.equal(parseProjectId(null), null);
    assert.equal(parseProjectId('12'), 12);
    assert.equal(parseProjectId(7), 7);
    assert.equal(parseProjectId(undefined), undefined);
  });
});
