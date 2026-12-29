// Office vs non-office expense account separation. Pure classification tests
// run without MySQL.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyAccounts,
  isSpentOnAccount,
  isOfficeAccount,
  collectOfficeNames,
  groupsById,
} = require('./expenseAccountScope');

const groups = [
  { id: 1, code: '100', name: 'Assets', section: 'Assets', underId: null },
  { id: 2, code: '110', name: 'Cash in Hand', section: 'Assets', underId: 1 },
  { id: 5, code: '500', name: 'Expense', section: 'Expense', underId: null },
  { id: 6, code: '510', name: 'Office Expenses', section: 'Expense', underId: 5 },
  { id: 7, code: '511', name: 'Office Rent Heads', section: 'Expense', underId: 6 },
  { id: 8, code: '520', name: 'Project Expenses', section: 'Expense', underId: 5 },
  { id: 11, code: '530', name: 'Indirect Expenses', section: 'Expense', underId: 5 },
  { id: 12, code: '531', name: 'Staff Welfare', section: 'Expense', underId: 11 },
  { id: 9, code: '200', name: 'Liability', section: 'Liability', underId: null },
  { id: 10, code: '210', name: 'Suppliers', section: 'Liability', underId: 9 },
];

const officeHeads = [
  {
    id: 21, code: '5101', name: 'News Paper Bill', contactType: 'Others', chartOfGroupId: 5,
    chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
  },
  {
    id: 22, code: '5102', name: 'Office Rent (1200 SFT)', contactType: 'Others', chartOfGroupId: 7,
    chartOfGroup: { id: 7, name: 'Office Rent Heads', section: 'Expense', underId: 6 },
  },
  {
    id: 23, code: '5103', name: 'Passport Size Picture', contactType: 'Others', chartOfGroupId: 6,
    chartOfGroup: { id: 6, name: 'Office Expenses', section: 'Expense', underId: 5 },
  },
  {
    id: 24, code: '5104', name: 'Service Charge (500 SFT)', contactType: 'Others', chartOfGroupId: 5,
    chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
  },
];

const projectFuel = {
  id: 31, code: '5201', name: 'Site Fuel', contactType: 'Others', chartOfGroupId: 8,
  chartOfGroup: { id: 8, name: 'Project Expenses', section: 'Expense', underId: 5 },
};
const companyTravel = {
  id: 32, code: '5202', name: 'Company Travel', contactType: 'Others', chartOfGroupId: 5,
  chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
};
const cash = {
  id: 1, code: '1101', name: 'Cash', contactType: 'Others', chartOfGroupId: 2,
  chartOfGroup: { id: 2, name: 'Cash in Hand', section: 'Assets', underId: 1 },
};
const supplier = {
  id: 88, code: 'SUP1234567', name: 'Mr. Zobaer', contactType: 'Supplier', chartOfGroupId: 10,
  chartOfGroup: { id: 10, name: 'Suppliers', section: 'Liability', underId: 9 },
};
const customerContact = {
  id: 77, code: 'CUS7654321', name: 'Mr. Zobaer', contactType: 'Customer', chartOfGroupId: 5,
  chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
};
const investorContact = {
  id: 78, code: 'INV1111111', name: 'Investor Contact', contactType: 'Investor', chartOfGroupId: 5,
  chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
};

const categories = [
  { id: 1, name: 'News Paper Bill', defaultDrAccount: 'News Paper Bill' },
  { id: 2, name: 'Office Rent (1200 SFT)', defaultDrAccount: null },
  { id: 3, name: 'Passport Size Picture', defaultDrAccount: 'Passport Size Picture' },
  { id: 4, name: 'Service Charge (500 SFT)', defaultDrAccount: null },
  { id: 5, name: 'Office Rent (500 SFT)', defaultDrAccount: 'Office Rent (500 SFT)' },
];

const accounts = [
  ...officeHeads,
  {
    id: 25, code: '5105', name: 'Office Rent (500 SFT)', contactType: 'Others', chartOfGroupId: 5,
    chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
  },
  projectFuel,
  companyTravel,
  cash,
  supplier,
  customerContact,
  investorContact,
];

describe('classifyAccounts', () => {
  it('keeps office heads, nested office groups, and contact rows out of Spent on', () => {
    const scope = classifyAccounts({
      accounts,
      groups,
      categories,
      officeExpenses: [{ drAccount: 'Service Charge (500 SFT)' }],
    });

    const spentNames = scope.spentOn.map((a) => a.name);
    assert.deepEqual(spentNames, ['Company Travel', 'Site Fuel']);
    assert.equal(scope.spentOn.some((a) => /office rent|news paper|passport|service charge/i.test(a.name)), false);
    assert.equal(scope.spentOn.some((a) => a.name === 'Mr. Zobaer'), false);
    assert.equal(scope.officeAccounts.some((a) => a.name === 'Mr. Zobaer'), false);
    assert.equal(scope.payFrom.some((a) => a.name === 'Mr. Zobaer'), true);
    assert.equal(scope.officeAccounts.some((a) => a.name === 'News Paper Bill'), true);
    assert.equal(scope.officeAccounts.some((a) => a.name === 'Office Rent (1200 SFT)'), true);
    assert.deepEqual(scope.expenseGroups.map((g) => g.name), ['Expense', 'Project Expenses']);
  });

  it('does not fall back to the full chart when every expense head is office', () => {
    const scope = classifyAccounts({
      accounts: [...officeHeads, cash, supplier],
      groups,
      categories,
      officeExpenses: [],
    });
    assert.deepEqual(scope.spentOn, []);
    assert.equal(scope.payFrom.some((a) => a.name === 'Cash'), true);
    assert.equal(scope.payFrom.some((a) => a.name === 'Mr. Zobaer'), true);
  });

  it('treats a budget-category default debit account as office even when names differ', () => {
    const renamed = {
      id: 41, code: '5199', name: 'HQ Stationery', contactType: 'Others', chartOfGroupId: 5,
      chartOfGroup: { id: 5, name: 'Expense', section: 'Expense', underId: null },
    };
    const scope = classifyAccounts({
      accounts: [renamed, projectFuel],
      groups,
      categories: [{ id: 9, name: 'Stationery', defaultDrAccount: 'HQ Stationery' }],
      officeExpenses: [],
    });
    assert.deepEqual(scope.spentOn.map((a) => a.name), ['Site Fuel']);
  });
});

describe('isOfficeAccount / isSpentOnAccount', () => {
  const byId = groupsById(groups);
  const officeNames = collectOfficeNames({ categories, officeExpenses: [] });

  it('flags a child group under Office Expenses even when the child name has no office word', () => {
    assert.equal(isOfficeAccount(officeHeads[1], officeNames, byId), true);
    assert.equal(isSpentOnAccount(officeHeads[1], officeNames, byId), false);
  });

  it('flags Indirect Expenses and nested administrative groups as office spending', () => {
    const stationery = {
      id: 51, code: '5301', name: 'Printer Toner', contactType: 'Others', chartOfGroupId: 12,
      chartOfGroup: { id: 12, name: 'Staff Welfare', section: 'Expense', underId: 11 },
    };
    assert.equal(isOfficeAccount(stationery, officeNames, byId), true);
    assert.equal(isSpentOnAccount(stationery, officeNames, byId), false);
  });

  it('allows a project expense head in a non-office Expense group', () => {
    assert.equal(isOfficeAccount(projectFuel, officeNames, byId), false);
    assert.equal(isSpentOnAccount(projectFuel, officeNames, byId), true);
  });

  it('rejects customer and investor contact rows even if they sit in Expense', () => {
    assert.equal(isSpentOnAccount(customerContact, officeNames, byId), false);
    assert.equal(isSpentOnAccount(investorContact, officeNames, byId), false);
  });

  it('does not treat a supplier as an office head when a budget category shares the name', () => {
    const names = collectOfficeNames({
      categories: [...categories, { id: 8, name: 'Mr. Zobaer' }],
      officeExpenses: [],
    });
    assert.equal(isOfficeAccount(supplier, names, byId), false);
  });
});
