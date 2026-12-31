const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveGroupType,
  resolveLedgerType,
  typeFromText,
  typeFromNameHint,
  validStoredType,
  reportSectionForAccount,
  findRestoreTarget,
  RESTORE_LEDGERS,
  RESTORE_GROUPS,
  KEEP_EXPENSE_LEDGERS,
} = require('./coaTypes');

const groups = [
  { id: 1, name: 'Assets', section: 'Assets', underId: null, code: '1000' },
  { id: 2, name: 'Administration cost', section: 'Liability', underId: null, code: '2008' },
  { id: 3, name: 'Entertainment', section: "Owner's Equity", underId: null, code: '3004' },
  { id: 4, name: 'New Assets Purchase', section: 'Expense', underId: null, code: '1400' },
  { id: 5, name: 'Miscellaneous', section: 'Miscellaneous', underId: null, code: 'MISC' },
  { id: 6, name: 'HRM', section: 'HRM', underId: null, code: 'HRM' },
  { id: 9, name: 'Project', section: 'Income', underId: null, code: '4010' },
];

function ledgerType(account, groupList = groups) {
  const group = groupList.find((row) => row.id === account.chartOfGroupId);
  return resolveLedgerType(account, resolveGroupType(group, { groups: groupList }), {
    groups: groupList,
    groupSection: group?.section,
  });
}

describe('COA type resolution after the office-expense overwrite', () => {
  it('treats a group name as not a stored type', () => {
    assert.equal(typeFromText('Administration cost'), '');
    assert.equal(validStoredType('Miscellaneous'), '');
    assert.equal(validStoredType('Liability'), 'liability');
    assert.equal(validStoredType('Expense'), 'expense');
  });

  it('never overrides a valid stored department type', () => {
    assert.equal(resolveGroupType(groups[1], { groups }).type, 'liability');
    assert.equal(resolveGroupType(groups[2], { groups }).type, 'equity');
    assert.equal(resolveGroupType(groups[6], { groups }).type, 'income');
    assert.equal(resolveGroupType(groups[0], { groups }).type, 'asset');
  });

  it('fills Miscellaneous from the Expense fallback when the stored section is a name', () => {
    const resolved = resolveGroupType(groups[4], { groups });
    assert.equal(resolved.type, 'expense');
    assert.equal(resolved.source, 'fallback');
  });

  it('keeps a valid stored ledger type even when the department differs', () => {
    const cash = { id: 42, name: 'Cash', chartOfGroupId: 2, accountType: 'Assets' };
    assert.equal(ledgerType(cash).type, 'asset');
    const rent = { id: 1, name: 'Office Rent', chartOfGroupId: 1, accountType: 'Expense' };
    assert.equal(ledgerType(rent).type, 'expense');
    const fees = { id: 65, name: 'Bank fees', chartOfGroupId: 1, accountType: 'Expense' };
    assert.equal(ledgerType(fees).type, 'expense');
  });

  it('uses name hints only when the stored ledger type is missing or invalid', () => {
    assert.equal(typeFromNameHint('Advance Salary'), 'asset');
    assert.equal(typeFromNameHint('City Bank'), 'asset');
    assert.equal(typeFromNameHint('Loan'), 'liability');
    assert.equal(typeFromNameHint('Flat Sales'), 'income');
    assert.equal(typeFromNameHint('Investor Capital'), 'equity');
    assert.equal(typeFromNameHint('Bank fees'), '');

    const loan = { id: 70, name: 'Loan', chartOfGroupId: 5, accountType: 'Loan' };
    const sales = { id: 71, name: 'Flat Sales', chartOfGroupId: 5, accountType: null };
    const advance = { id: 72, name: 'Advance Salary', chartOfGroupId: 5, accountType: '' };
    const investor = { id: 73, name: 'Karim Holdings', chartOfGroupId: 5, accountType: null, contactType: 'Investor' };
    assert.equal(ledgerType(loan).type, 'liability');
    assert.equal(ledgerType(sales).type, 'income');
    assert.equal(ledgerType(advance).type, 'asset');
    assert.equal(ledgerType(investor).type, 'liability');
  });

  it('fills blank ledgers Jakaria Hossain and Rajib ABC as Expense', () => {
    ['Jakaria Hossain', 'Rajib ABC'].forEach((name) => {
      const account = { name, chartOfGroupId: 6, accountType: null };
      assert.equal(ledgerType(account).type, 'expense', name);
    });
  });

  it('inherits a parent department type before the Expense fallback', () => {
    const nested = [
      ...groups,
      { id: 20, name: 'Site petty', section: 'Site petty', underId: 1 },
    ];
    const resolved = resolveGroupType(nested[nested.length - 1], { groups: nested });
    assert.equal(resolved.type, 'asset');
    assert.equal(resolved.source, 'parent');
  });

  it('matches restore rows by id and name together', () => {
    const rows = [
      { id: 42, name: 'Cash' },
      { id: 42, name: 'Other cash' },
      { id: 99, name: 'Cash' },
    ];
    assert.equal(findRestoreTarget(rows, { id: 42, name: 'Cash' }).name, 'Cash');
    assert.equal(findRestoreTarget([{ id: 42, name: 'Petty' }], { id: 42, name: 'Cash' }), null);
    assert.ok(RESTORE_LEDGERS.some((row) => row.id === 55 && row.name === 'City Bank' && row.type === 'asset'));
    assert.ok(RESTORE_LEDGERS.some((row) => row.id === 18 && row.name === 'Computer' && row.type === 'asset'));
    assert.ok(RESTORE_LEDGERS.some((row) => row.id === 44 && row.name === 'Project' && row.type === 'income'));
    assert.ok(RESTORE_LEDGERS.some((row) => row.id === 54 && row.name === 'test' && row.type === 'income'));
    assert.ok(RESTORE_GROUPS.some((row) => row.id === 4 && row.name === 'New Assets Purchase' && row.type === 'asset'));
    assert.ok(KEEP_EXPENSE_LEDGERS.some((row) => row.id === 65 && row.name === 'Bank fees'));
    assert.ok(KEEP_EXPENSE_LEDGERS.some((row) => row.id === 50 && row.name === 'Site Labor'));
  });

  it('classifies balance sheet and P&L sections from the restored ledger type', () => {
    assert.equal(reportSectionForAccount({
      name: 'Cash',
      accountType: 'Assets',
      chartOfGroup: { section: 'Expense', name: 'Operation Expenses' },
    }), 'Assets');
    assert.equal(reportSectionForAccount({
      name: 'Flat Sales',
      accountType: 'Income',
      chartOfGroup: { section: 'Expense', name: 'Project' },
    }), 'Income');
    assert.equal(reportSectionForAccount({
      name: 'Office Rent',
      accountType: 'Expense',
      chartOfGroup: { section: 'Assets', name: 'Assets' },
    }), 'Expense');
    assert.equal(reportSectionForAccount({
      name: 'City Bank',
      accountType: null,
      chartOfGroup: { section: 'Assets', name: 'Assets' },
    }), 'Assets');
  });
});
