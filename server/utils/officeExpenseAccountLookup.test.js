// Unit tests for office-expense Chart of Accounts lookup.
// These stub Sequelize models so they can run without MySQL.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  ChartOfAccount,
  OfficeExpense,
  VoucherEntry,
} = require('../models/associations');
const {
  chooseAccount,
  chartLookup,
  resolveAccountIds,
} = require('./officeExpensePosting');

const expenseMaintenance = {
  id: 11,
  code: '5101',
  name: 'Maintenance',
  contactType: 'Others',
  chartOfGroup: { id: 5, name: 'Office Expenses', section: 'Expense' },
};
const supplierMaintenance = {
  id: 88,
  code: 'SUP1234567',
  name: 'Maintenance',
  contactType: 'Supplier',
  chartOfGroup: { id: 9, name: 'Suppliers', section: 'Liability' },
};
const customerMaintenance = {
  id: 77,
  code: 'CUS7654321',
  name: 'Maintenance',
  contactType: 'Customer',
  chartOfGroup: { id: 8, name: 'Customers', section: 'Assets' },
};
const assetMaintenance = {
  id: 12,
  code: '1501',
  name: 'Maintenance',
  contactType: 'Others',
  chartOfGroup: { id: 2, name: 'Fixed Assets', section: 'Assets' },
};
const cash = {
  id: 1,
  code: '1101',
  name: 'Cash',
  contactType: 'Others',
  chartOfGroup: { id: 1, name: 'Cash in Hand', section: 'Assets' },
};
const cashDuplicate = {
  id: 2,
  code: '1102',
  name: 'Cash',
  contactType: 'Others',
  chartOfGroup: { id: 1, name: 'Cash in Hand', section: 'Assets' },
};

const originals = {
  chartFindAll: ChartOfAccount.findAll,
  expenseFindAll: OfficeExpense.findAll,
  entryFindAll: VoucherEntry.findAll,
};

function stubChart(accounts) {
  ChartOfAccount.findAll = async (query = {}) => {
    const exact = query.where?.name;
    if (exact) return accounts.filter((a) => a.name === exact);
    return accounts;
  };
}

beforeEach(() => {
  stubChart([expenseMaintenance, cash]);
  OfficeExpense.findAll = async () => [];
  VoucherEntry.findAll = async () => [];
});

afterEach(() => {
  ChartOfAccount.findAll = originals.chartFindAll;
  OfficeExpense.findAll = originals.expenseFindAll;
  VoucherEntry.findAll = originals.entryFindAll;
});

describe('chooseAccount', () => {
  it('keeps a unique match even when it is a contact row', () => {
    const picked = chooseAccount([supplierMaintenance], { side: 'debit' });
    assert.equal(picked.account.id, 88);
  });

  it('posts a debit named Maintenance to the expense ledger, not a supplier or customer', () => {
    const picked = chooseAccount(
      [expenseMaintenance, supplierMaintenance, customerMaintenance],
      { side: 'debit' }
    );
    assert.equal(picked.account.id, 11);
  });

  it('narrows two ledger heads by Expense vs Assets for a debit', () => {
    const picked = chooseAccount([expenseMaintenance, assetMaintenance], { side: 'debit' });
    assert.equal(picked.account.id, 11);
  });

  it('narrows a credit to Assets/Liability payment accounts', () => {
    const bankish = {
      id: 3,
      code: '1201',
      name: 'City Bank',
      contactType: 'Others',
      chartOfGroup: { id: 3, name: 'Bank', section: 'Assets' },
    };
    const incomeClash = {
      id: 4,
      code: '4101',
      name: 'City Bank',
      contactType: 'Others',
      chartOfGroup: { id: 4, name: 'Other Income', section: 'Income' },
    };
    const picked = chooseAccount([bankish, incomeClash], { side: 'credit' });
    assert.equal(picked.account.id, 3);
  });

  it('uses the account previously posted for the same budget category', () => {
    const picked = chooseAccount([expenseMaintenance, assetMaintenance], {
      side: 'debit',
      preferredIds: [12],
    });
    // Section already prefers Expense, so history is not needed here.
    assert.equal(picked.account.id, 11);

    const office = { ...expenseMaintenance, id: 21, code: '5102' };
    const repairs = { ...expenseMaintenance, id: 22, code: '5103' };
    const byHistory = chooseAccount([office, repairs], {
      side: 'debit',
      preferredIds: [22],
    });
    assert.equal(byHistory.account.id, 22);
  });

  it('refuses two remaining expense heads with the same name', () => {
    const office = { ...expenseMaintenance, id: 21, code: '5102' };
    const repairs = { ...expenseMaintenance, id: 22, code: '5103' };
    const picked = chooseAccount([office, repairs], { side: 'debit' });
    assert.equal(picked.account, null);
    assert.equal(picked.remaining.length, 2);
  });
});

describe('chartLookup', () => {
  it('returns the stored name for a unique case-insensitive match', () => {
    assert.equal(chartLookup([expenseMaintenance, cash], '  maintenance  '), 'Maintenance');
  });

  it('fills Maintenance from the expense ledger when a supplier shares the name', () => {
    assert.equal(
      chartLookup([expenseMaintenance, supplierMaintenance], 'Maintenance', { side: 'debit' }),
      'Maintenance'
    );
  });

  it('returns empty when two expense heads still share the name', () => {
    const repairs = { ...expenseMaintenance, id: 22, code: '5103' };
    assert.equal(chartLookup([expenseMaintenance, repairs], 'Maintenance', { side: 'debit' }), '');
  });
});

describe('resolveAccountIds', () => {
  it('keeps single-match posting for unique debit and credit names', async () => {
    const ids = await resolveAccountIds('Maintenance', 'Cash');
    assert.deepEqual(ids, { drId: 11, crId: 1 });
  });

  it('approves OEXP-style Maintenance debit when a supplier has the same name', async () => {
    stubChart([expenseMaintenance, supplierMaintenance, cash]);
    const ids = await resolveAccountIds('Maintenance', 'Cash', null, { budgetCategoryId: 4 });
    assert.deepEqual(ids, { drId: 11, crId: 1 });
  });

  it('uses earlier postings when two expense heads are still named Maintenance', async () => {
    const repairs = { ...expenseMaintenance, id: 22, code: '5103' };
    stubChart([expenseMaintenance, repairs, cash]);
    OfficeExpense.findAll = async () => [{ voucherId: 90 }];
    VoucherEntry.findAll = async (query = {}) => {
      if (query.where?.debit) return [{ accountId: 22 }];
      return [{ accountId: 1 }];
    };
    const ids = await resolveAccountIds('Maintenance', 'Cash', null, { budgetCategoryId: 4 });
    assert.deepEqual(ids, { drId: 22, crId: 1 });
  });

  it('lists conflicting codes, groups and types when Maintenance is still ambiguous', async () => {
    const repairs = { ...expenseMaintenance, id: 22, code: '5103' };
    stubChart([expenseMaintenance, repairs, cash]);
    await assert.rejects(
      () => resolveAccountIds('Maintenance', 'Cash', null, { budgetCategoryId: 4 }),
      (err) => {
        assert.equal(err.status, 400);
        assert.match(err.message, /More than one account is named "Maintenance"/);
        assert.match(err.message, /5101 Maintenance \(Expense \/ Office Expenses \/ Others\)/);
        assert.match(err.message, /5103 Maintenance \(Expense \/ Office Expenses \/ Others\)/);
        assert.match(err.message, /Rename one so the entry posts to the right account/);
        return true;
      }
    );
  });

  it('still refuses two Cash payment accounts with no history to separate them', async () => {
    stubChart([expenseMaintenance, cash, cashDuplicate]);
    await assert.rejects(
      () => resolveAccountIds('Maintenance', 'Cash'),
      (err) => {
        assert.match(err.message, /More than one account is named "Cash"/);
        assert.match(err.message, /1101 Cash \(Assets \/ Cash in Hand \/ Others\)/);
        assert.match(err.message, /1102 Cash \(Assets \/ Cash in Hand \/ Others\)/);
        return true;
      }
    );
  });

  it('matches a unique name that differs only by case or extra spaces', async () => {
    stubChart([{ ...expenseMaintenance, name: 'Office  Maintenance' }, cash]);
    const ids = await resolveAccountIds('office maintenance', 'Cash');
    assert.equal(ids.drId, 11);
  });
});
