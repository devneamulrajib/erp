const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveGroupType,
  resolveLedgerType,
  typeFromText,
  validStoredType,
} = require('./coaTypes');

const groups = [
  { id: 1, name: 'Assets', section: 'Assets', underId: null, code: '1000' },
  { id: 2, name: 'Administration cost', section: 'Liability', underId: null, code: '2008' },
  { id: 3, name: 'Entertainment', section: "Owner's Equity", underId: null, code: '3004' },
  { id: 4, name: 'Project', section: 'Income', underId: null, code: '4010' },
  { id: 5, name: 'Miscellaneous', section: 'Miscellaneous', underId: null, code: 'MISC' },
  { id: 6, name: 'HRM', section: 'HRM', underId: null, code: 'HRM' },
  { id: 7, name: 'Office rent', section: 'Assets', underId: 1, code: '1109' },
];

const categories = [
  { name: 'Map Print', defaultDrAccount: 'Map Print' },
  { name: 'Bank fees', defaultDrAccount: 'Bank fees' },
  { name: 'Transportation', defaultDrAccount: 'Transportation' },
  { name: 'Repair', defaultDrAccount: 'Repair' },
  { name: 'lunch bill', defaultDrAccount: 'lunch bill' },
  { name: 'Building model', defaultDrAccount: 'Building model' },
  { name: 'Electricity Bill', defaultDrAccount: 'Electricity Bill' },
  { name: 'Stationery', defaultDrAccount: 'Stationery' },
  { name: 'Guest Food', defaultDrAccount: 'Guest Food' },
  { name: 'Jakaria Hossain', defaultDrAccount: 'Jakaria Hossain' },
  { name: 'Miscellaneous expense', defaultDrAccount: 'Miscellaneous expense' },
];

const accounts = [
  { id: 11, name: 'Map Print', chartOfGroupId: 4, code: '4101', accountType: 'Income' },
  { id: 12, name: 'Bank fees', chartOfGroupId: 2, code: '4202', accountType: 'Income' },
  { id: 13, name: 'Transportation', chartOfGroupId: 2, code: '4303', accountType: 'Income' },
  { id: 14, name: 'Repair', chartOfGroupId: 2, code: '4404', accountType: 'Income' },
  { id: 15, name: 'lunch bill', chartOfGroupId: 3, code: '4505', accountType: 'Income' },
  { id: 16, name: 'Building model', chartOfGroupId: 4, code: '4606', accountType: 'Income' },
  { id: 17, name: 'Electricity Bill', chartOfGroupId: 7, code: '1005', accountType: 'Assets' },
  { id: 18, name: 'Stationery', chartOfGroupId: 2, code: '2001', accountType: 'Liability' },
  { id: 19, name: 'Guest Food', chartOfGroupId: 3, code: '3002', accountType: "Owner's Equity" },
  { id: 20, name: 'Jakaria Hossain', chartOfGroupId: 6, code: 'JH1', accountType: null },
  { id: 21, name: 'Rajib ABC', chartOfGroupId: 6, code: 'RA1', accountType: null },
  { id: 22, name: 'Miscellaneous expense', chartOfGroupId: 5, code: 'MX1', accountType: null },
  { id: 23, name: 'Cash', chartOfGroupId: 1, code: '1001', accountType: 'Assets' },
];

const ctx = { groups, accounts, categories, expenses: [] };

describe('COA type resolution after production mismatch', () => {
  it('treats a group name as not a stored type', () => {
    assert.equal(typeFromText('Administration cost'), '');
    assert.equal(validStoredType('Miscellaneous'), '');
    assert.equal(validStoredType('Liability'), 'liability');
  });

  it('shows Expense for office-expense departments even when section was stored wrongly', () => {
    assert.equal(resolveGroupType(groups[1], ctx).type, 'expense');
    assert.equal(resolveGroupType(groups[2], ctx).type, 'expense');
    assert.equal(resolveGroupType(groups[3], ctx).type, 'expense');
    assert.equal(resolveGroupType(groups[4], ctx).type, 'expense');
    assert.equal(resolveGroupType(groups[5], ctx).type, 'expense');
  });

  it('does not turn office-expense ledgers into Income, Asset, Liability, or Equity from code or accountType', () => {
    [
      'Map Print', 'Bank fees', 'Transportation', 'Repair', 'lunch bill', 'Building model',
      'Electricity Bill', 'Stationery', 'Guest Food',
    ].forEach((name) => {
      const account = accounts.find((row) => row.name === name);
      const group = groups.find((row) => row.id === account.chartOfGroupId);
      const groupType = resolveGroupType(group, ctx);
      const ledger = resolveLedgerType(account, groupType, { ...ctx, groupSection: group.section });
      assert.equal(ledger.type, 'expense', name);
    });
  });

  it('fills blank office ledgers such as Jakaria Hossain and Rajib ABC as Expense', () => {
    ['Jakaria Hossain', 'Rajib ABC'].forEach((name) => {
      const account = accounts.find((row) => row.name === name);
      const group = groups.find((row) => row.id === account.chartOfGroupId);
      const ledger = resolveLedgerType(account, resolveGroupType(group, ctx), { ...ctx, groupSection: group.section });
      assert.equal(ledger.type, 'expense', name);
    });
  });

  it('keeps a valid stored Asset type for a non-office cash ledger', () => {
    const cash = accounts.find((row) => row.name === 'Cash');
    const group = groups[0];
    const ledger = resolveLedgerType(cash, resolveGroupType(group, ctx), { ...ctx, groupSection: group.section });
    assert.equal(ledger.type, 'asset');
  });

  it('does not let a code prefix override a valid stored group type', () => {
    const group = { id: 80, name: 'Petty cash', section: 'Assets', underId: null, code: '4999' };
    const resolved = resolveGroupType(group, { groups: [group], accounts: [], categories: [] });
    assert.equal(resolved.type, 'asset');
  });
});
