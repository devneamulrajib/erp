const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveGroupType,
  resolveLedgerType,
  typeFromText,
} = require('./coaTypes');

const groups = [
  { id: 1, name: 'Expense', section: 'Expense', underId: null, code: '5000' },
  { id: 2, name: 'Administration cost', section: 'Administration cost', underId: 1, code: '6100' },
  { id: 3, name: 'Entertainment', section: 'Entertainment', underId: null, code: '6200' },
  { id: 4, name: 'Project', section: 'Project', underId: null, code: 'P1' },
  { id: 5, name: 'Staff', section: 'Staff', underId: null, code: 'S1' },
];

describe('COA type resolution', () => {
  it('reads a known type from section or name', () => {
    assert.equal(typeFromText('Assets'), 'asset');
    assert.equal(typeFromText('Administration cost'), '');
  });

  it('inherits type from the parent chain', () => {
    const resolved = resolveGroupType(groups[1], { groups, accounts: [], categories: [] });
    assert.equal(resolved.type, 'expense');
    assert.equal(resolved.inherited, true);
    assert.equal(resolved.source, 'parent');
  });

  it('falls back to the dominant ledger type', () => {
    const accounts = [
      { id: 11, name: 'Snacks', chartOfGroupId: 3, accountType: 'Expense' },
      { id: 12, name: 'Gifts', chartOfGroupId: 3, code: '6201' },
    ];
    const resolved = resolveGroupType(groups[2], { groups, accounts, categories: [] });
    assert.equal(resolved.type, 'expense');
    assert.equal(resolved.source, 'ledgers');
  });

  it('defaults office-expense groups to Expense when nothing else is known', () => {
    const accounts = [{ id: 21, name: 'Site model', chartOfGroupId: 4 }];
    const categories = [{ name: 'Site model', defaultDrAccount: 'Site model' }];
    const resolved = resolveGroupType(groups[3], { groups, accounts, categories });
    assert.equal(resolved.type, 'expense');
    assert.equal(resolved.source, 'office');
  });

  it('lets a ledger inherit its group effective type', () => {
    const groupType = resolveGroupType(groups[4], {
      groups,
      accounts: [{ id: 31, name: 'Jakaria Hossain', chartOfGroupId: 5 }],
      categories: [{ name: 'Jakaria Hossain', defaultDrAccount: 'Jakaria Hossain' }],
    });
    const ledger = resolveLedgerType({ name: 'Jakaria Hossain', chartOfGroupId: 5 }, groupType);
    assert.equal(ledger.type, 'expense');
    assert.equal(ledger.inherited, true);
  });
});
