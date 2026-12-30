// Office expense heads come from BudgetCategory. These tests cover which
// Chart of Accounts rows should become office heads, without MySQL.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { groupsById } = require('./expenseAccountScope');
const { isOfficeSpendingAccount } = require('./ensureOfficeExpenseHeads');

const groups = [
  { id: 1, code: '100', name: 'Assets', section: 'Assets', underId: null },
  { id: 2, code: '110', name: 'Cash in Hand', section: 'Assets', underId: 1 },
  { id: 3, code: '400', name: 'Income', section: 'Income', underId: null },
  { id: 4, code: '410', name: 'Sales', section: 'Income', underId: 3 },
  { id: 5, code: '500', name: 'Expense', section: 'Expense', underId: null },
  { id: 6, code: '510', name: 'Office Expenses', section: 'Expense', underId: 5 },
  { id: 7, code: '511', name: 'Utilities', section: 'Expense', underId: 6 },
  { id: 8, code: '520', name: 'Indirect Expenses', section: 'Expense', underId: 5 },
  { id: 9, code: '530', name: 'Administrative Expenses', section: 'Expense', underId: 5 },
  { id: 10, code: '540', name: 'Direct expenses', section: 'Expense', underId: 5 },
  { id: 11, code: '541', name: 'Contractor & Services', section: 'Expense', underId: 10, costCategory: 'contractor' },
  { id: 12, code: '542', name: 'Labour', section: 'Expense', underId: 10, costCategory: 'labour' },
  { id: 13, code: '543', name: 'Field Cash', section: 'Expense', underId: 10, costCategory: 'site' },
  { id: 14, code: '544', name: 'Other Project Expenses', section: 'Expense', underId: 10, costCategory: 'other' },
  { id: 15, code: '200', name: 'Liability', section: 'Liability', underId: null },
  { id: 16, code: '550', name: 'Project Expenses', section: 'Expense', underId: 5 },
  { id: 17, code: '560', name: 'Transportation & Communication Cost', section: 'Expense', underId: 5 },
  { id: 18, code: '561', name: 'Local Travel', section: 'Expense', underId: 17 },
  // Chart of Group Add stores section as the group name and leaves Under empty.
  { id: 19, code: '6000', name: 'Transportation & Communication Cost', section: 'Transportation & Communication Cost', underId: null },
];

const byId = groupsById(groups);

function account(partial) {
  const group = groups.find((g) => g.id === partial.chartOfGroupId);
  return {
    contactType: 'Others',
    chartOfGroup: group,
    ...partial,
  };
}

describe('isOfficeSpendingAccount', () => {
  it('includes expense ledgers under Office, Indirect, and Administrative groups', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 21, name: 'Electricity Bill', chartOfGroupId: 6,
    }), byId), true);
    assert.equal(isOfficeSpendingAccount(account({
      id: 22, name: 'Internet Bill', chartOfGroupId: 7,
    }), byId), true);
    assert.equal(isOfficeSpendingAccount(account({
      id: 23, name: 'Stationery', chartOfGroupId: 8,
    }), byId), true);
    assert.equal(isOfficeSpendingAccount(account({
      id: 24, name: 'Office Tea', chartOfGroupId: 9,
    }), byId), true);
  });

  it('includes expense ledgers under any Expense group, including Transportation', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 36, name: 'Convenyence', chartOfGroupId: 17,
    }), byId), true);
    assert.equal(isOfficeSpendingAccount(account({
      id: 37, name: 'CNG Fare', chartOfGroupId: 18,
    }), byId), true);
    assert.equal(isOfficeSpendingAccount(account({
      id: 38, name: 'Company Travel', chartOfGroupId: 5,
    }), byId), true);
  });

  it('includes a newly created office head that is not yet a budget category', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 99, name: 'Generator Fuel', chartOfGroupId: 6,
    }), byId), true);
  });

  it('excludes income, asset, liability, and contact rows', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 1, name: 'Cash', chartOfGroupId: 2,
    }), byId), false);
    assert.equal(isOfficeSpendingAccount(account({
      id: 2, name: 'Sales Income', chartOfGroupId: 4,
    }), byId), false);
    assert.equal(isOfficeSpendingAccount(account({
      id: 3, name: 'Mr. Zobaer', contactType: 'Supplier', chartOfGroupId: 15,
    }), byId), false);
  });

  it('excludes project cost category accounts used by Expense Entry', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 31, name: 'Site Labour', chartOfGroupId: 12,
    }), byId), false);
    assert.equal(isOfficeSpendingAccount(account({
      id: 32, name: 'Contractor Bill', chartOfGroupId: 11,
    }), byId), false);
    assert.equal(isOfficeSpendingAccount(account({
      id: 33, name: 'Field Advance', chartOfGroupId: 13,
    }), byId), false);
    assert.equal(isOfficeSpendingAccount(account({
      id: 34, name: 'Misc Project Cost', chartOfGroupId: 14,
    }), byId), false);
  });

  it('includes a generic project expense group that is not a project cost category', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 41, name: 'Site Fuel', chartOfGroupId: 16,
    }), byId), true);
  });

  it('includes Convenyence when the Transportation group has no parent and section equals its name', () => {
    assert.equal(isOfficeSpendingAccount(account({
      id: 36, code: '6003', name: 'Convenyence', chartOfGroupId: 19,
    }), byId), true);
  });

  it('includes a 6xxx ledger even when the group nature field is missing', () => {
    const orphan = {
      id: 36,
      code: '6003',
      name: 'Convenyence',
      contactType: 'Others',
      chartOfGroupId: 19,
      chartOfGroup: { id: 19, code: '0021', name: 'Transportation & Communication Cost', section: '', underId: null },
    };
    assert.equal(isOfficeSpendingAccount(orphan, byId), true);
  });
});
