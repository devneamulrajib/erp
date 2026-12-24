// Project cost category mapping and expense aggregation. Pure tests run
// without MySQL.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  inferCostCategoryFromName,
  expenseCostCategory,
  bucketExpenseAmount,
  emptyCostBuckets,
  normalizeCostCategory,
} = require('./projectCostCategory');
const { classifyAccounts, isSpentOnAccount, groupsById } = require('./expenseAccountScope');

describe('inferCostCategoryFromName', () => {
  it('maps Site Labor and similar labour heads to labour', () => {
    assert.equal(inferCostCategoryFromName('Site Labor'), 'labour');
    assert.equal(inferCostCategoryFromName('Site Labour'), 'labour');
    assert.equal(inferCostCategoryFromName('Mason labour'), 'labour');
  });

  it('maps contractor, field cash and other project heads', () => {
    assert.equal(inferCostCategoryFromName('Contractor wages support'), 'contractor');
    assert.equal(inferCostCategoryFromName('Field cash'), 'site');
    assert.equal(inferCostCategoryFromName('Other Project Expenses'), 'other');
  });

  it('does not treat Service Charge as a contractor head', () => {
    assert.equal(inferCostCategoryFromName('Service Charge (1200 SFT)'), '');
  });
});

describe('expenseCostCategory', () => {
  const groups = [
    { id: 5, name: 'Expense', section: 'Expense', underId: null },
    { id: 20, name: 'Labour', section: 'Expense', underId: 5, costCategory: 'labour' },
    { id: 21, name: 'Operation Expenses', section: 'Expense', underId: 5 },
  ];
  const byId = groupsById(groups);

  it('prefers the stored expense category', () => {
    assert.equal(expenseCostCategory({ costCategory: 'site', drAccount: 'Site Labor' }), 'site');
  });

  it('uses the account group when the expense has no stored category', () => {
    const account = {
      name: 'Site Labor',
      chartOfGroupId: 20,
      chartOfGroup: groups[1],
    };
    assert.equal(expenseCostCategory({ drAccount: 'Site Labor' }, { account, groupsById: byId }), 'labour');
  });

  it('falls back to other when nothing matches', () => {
    assert.equal(expenseCostCategory({ drAccount: 'Company Travel' }), 'other');
  });
});

describe('category aggregation', () => {
  it('adds expense amounts into the matching project cost buckets', () => {
    const totals = emptyCostBuckets();
    const rows = [
      { amount: 1000, category: expenseCostCategory({ costCategory: 'labour', drAccount: 'Site Labor' }) },
      { amount: 400, category: expenseCostCategory({ costCategory: 'contractor', drAccount: 'Piling crew' }) },
      { amount: 250, category: expenseCostCategory({ costCategory: 'site', drAccount: 'Field cash' }) },
      { amount: 80, category: expenseCostCategory({ drAccount: 'Company Travel' }) },
    ];
    rows.forEach((r) => bucketExpenseAmount(totals, r.category, r.amount));
    assert.equal(totals.labour, 1000);
    assert.equal(totals.contractor, 400);
    assert.equal(totals.site, 250);
    assert.equal(totals.other, 80);
    assert.equal(totals.material, 0);
    assert.equal(normalizeCostCategory('Field cash'), 'site');
  });
});

describe('Spent on lists expense accounts only', () => {
  const groups = [
    { id: 1, code: '100', name: 'Assets', section: 'Assets', underId: null },
    { id: 3, code: '300', name: 'Income', section: 'Income', underId: null },
    { id: 4, code: '310', name: 'Sales', section: 'Income', underId: 3 },
    { id: 5, code: '500', name: 'Expense', section: 'Expense', underId: null },
    { id: 8, code: '520', name: 'Labour', section: 'Expense', underId: 5, costCategory: 'labour' },
    { id: 9, code: '530', name: 'Operation Expenses', section: 'Expense', underId: 5 },
  ];
  const accounts = [
    {
      id: 1, code: '3101', name: 'Flat Sales', contactType: 'Others', chartOfGroupId: 4,
      chartOfGroup: { id: 4, name: 'Sales', section: 'Income', underId: 3 },
    },
    {
      id: 2, code: '3102', name: 'Service Charge (1200 SFT)', contactType: 'Others', chartOfGroupId: 4,
      chartOfGroup: { id: 4, name: 'Sales', section: 'Income', underId: 3 },
    },
    {
      id: 3, code: '5201', name: 'Site Labor', contactType: 'Others', chartOfGroupId: 8, costCategory: 'labour',
      chartOfGroup: { id: 8, name: 'Labour', section: 'Expense', underId: 5, costCategory: 'labour' },
    },
    {
      id: 4, code: '5301', name: 'Company Travel', contactType: 'Others', chartOfGroupId: 9,
      chartOfGroup: { id: 9, name: 'Operation Expenses', section: 'Expense', underId: 5 },
    },
  ];

  it('keeps income heads such as Flat Sales and Service Charge out of Spent on', () => {
    const scope = classifyAccounts({ accounts, groups, categories: [], officeExpenses: [] });
    assert.deepEqual(scope.spentOn.map((a) => a.name), ['Company Travel', 'Site Labor']);
    assert.equal(scope.spentOn.some((a) => a.name === 'Flat Sales'), false);
    assert.equal(scope.spentOn.some((a) => /service charge/i.test(a.name)), false);
    assert.equal(scope.expenseGroups.some((g) => g.name === 'Labour' && g.costCategory === 'labour'), true);
    assert.equal(scope.expenseGroups.some((g) => g.name === 'Operation Expenses'), true);
  });

  it('rejects an income account even if asked directly', () => {
    const byId = groupsById(groups);
    assert.equal(isSpentOnAccount(accounts[0], new Set(), byId), false);
    assert.equal(isSpentOnAccount(accounts[2], new Set(), byId), true);
  });
});
