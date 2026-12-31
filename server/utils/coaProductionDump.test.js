const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveGroupType,
  resolveLedgerType,
  validStoredType,
  reportTypeForAccount,
  statementBalance,
} = require('./coaTypes');
const { rowMatches, GROUP_FIXES, LEDGER_FIXES } = require('./coaTypeFixV2');

// Exact production dump supplied for the live type check.
const groups = [
  { id: 1, code: '0001', name: 'Operation Expenses', underId: null, section: 'Expense' },
  { id: 2, code: '0002', name: 'Administration cost', underId: null, section: 'Liability' },
  { id: 3, code: '0003', name: 'Entertainment', underId: null, section: "Owner's Equity" },
  { id: 4, code: '0004', name: 'New Assets Purchase', underId: null, section: 'Assets' },
  { id: 5, code: '0005', name: 'Marketing and Branding', underId: null, section: 'Expense' },
  { id: 6, code: '0006', name: 'Transportation & Communication Cost', underId: null, section: 'Expense' },
  { id: 7, code: '0007', name: 'Miscellaneous', underId: null, section: 'Expense' },
  { id: 8, code: '0008', name: 'HRM', underId: null, section: 'Expense' },
  { id: 9, code: '0009', name: 'Project', underId: null, section: 'Income' },
  { id: 10, code: '500', name: 'Expense', underId: null, section: 'Expense' },
  { id: 11, code: '0501', name: 'Direct expenses', underId: 10, section: 'Expense' },
  { id: 12, code: '0502', name: 'Contractor & Services', underId: 11, section: 'Expense' },
  { id: 13, code: '0503', name: 'Labour', underId: 11, section: 'Expense' },
  { id: 14, code: '0504', name: 'Field Cash', underId: 11, section: 'Expense' },
  { id: 15, code: '0505', name: 'Other Project Expenses', underId: 11, section: 'Expense' },
  { id: 16, code: '0506', name: 'IT', underId: 1, section: 'Expense' },
];

const ledgers = [
  { id: 1, code: '1001', name: 'Office Rent (1200 SFT)', chartOfGroupId: 1, accountType: 'Expense' },
  { id: 11, code: '2001', name: 'Stationery', chartOfGroupId: 2, accountType: 'Expense' },
  { id: 12, code: '2002', name: 'SIM', chartOfGroupId: 2, accountType: 'Expense' },
  { id: 13, code: '2003', name: 'Cleaning Items', chartOfGroupId: 2, accountType: 'Expense' },
  { id: 14, code: '2004', name: 'Office  Maintenance', chartOfGroupId: 2, accountType: 'Expense' },
  { id: 15, code: '3001', name: 'Stuff  Food', chartOfGroupId: 3, accountType: 'Expense' },
  { id: 16, code: '3002', name: 'Guest Food', chartOfGroupId: 3, accountType: 'Expense' },
  { id: 17, code: '3003', name: 'Meeting Food', chartOfGroupId: 3, accountType: 'Expense' },
  { id: 18, code: '4001', name: 'Computer', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 19, code: '4002', name: 'Printer', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 20, code: '4003', name: 'Fan', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 21, code: '4004', name: 'AC', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 22, code: '4005', name: 'Freeze', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 23, code: '4006', name: 'Others', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 40, code: '8003', name: 'Advance Salary', chartOfGroupId: 8, accountType: 'Expense' },
  { id: 41, code: '8004', name: 'Loan', chartOfGroupId: 8, accountType: 'Expense' },
  { id: 42, code: '10001', name: 'Cash', chartOfGroupId: 1, accountType: 'Assets' },
  { id: 44, code: '9001', name: 'Project', chartOfGroupId: 9, accountType: 'Income' },
  { id: 46, code: 'INVR-MVZ66DSB50', name: 'Mr. Zobaer', chartOfGroupId: 1, accountType: 'Expense' },
  { id: 47, code: 'CSH-MVZ66DST67', name: 'Cash in Hand', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 48, code: 'SUP2710327', name: 'Rajib ABC', chartOfGroupId: null, accountType: 'Expense' },
  { id: 49, code: 'INVR-MXXD0LKW94', name: 'Karim Holdings', chartOfGroupId: 1, accountType: 'Expense' },
  { id: 51, code: 'CIC-MXXDIOJV49', name: 'Cash in Custody', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 52, code: 'ADV-MXXDIOJZ69', name: 'Staff Advance', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 53, code: 'FLT-MXXDL41991', name: 'Flat Sales', chartOfGroupId: 1, accountType: 'Expense' },
  { id: 54, code: '41992', name: 'test', chartOfGroupId: 1, accountType: 'Income' },
  { id: 55, code: 'BNK-MXZXSEP653', name: 'City Bank', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 56, code: 'BNK-MXZXSMF949', name: 'BRAC Bank', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 57, code: 'BNK-MXZXSRN784', name: 'DBBL', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 58, code: 'INVR-MY0015QB71', name: 'Rajib', chartOfGroupId: 1, accountType: 'Expense' },
  { id: 59, code: 'PUR-MY026AVU24', name: 'Material Purchase', chartOfGroupId: 4, accountType: 'Assets' },
  { id: 60, code: 'SUP1118876', name: 'Jakaria Hossain', chartOfGroupId: null, accountType: 'Expense' },
];

function displayed(account, groupList = groups) {
  const group = groupList.find((row) => Number(row.id) === Number(account.chartOfGroupId)) || null;
  const withGroup = { ...account, chartOfGroup: group };
  return resolveLedgerType(withGroup, resolveGroupType(group, { groups: groupList }), {
    groups: groupList,
    groupSection: group?.section,
  });
}

describe('production dump type display', () => {
  it('normalises stored type labels case-insensitively', () => {
    assert.equal(validStoredType('Assets'), 'asset');
    assert.equal(validStoredType('asset'), 'asset');
    assert.equal(validStoredType('ASSET'), 'asset');
    assert.equal(validStoredType('Liabilities'), 'liability');
    assert.equal(validStoredType("Owner's Equity"), 'equity');
    assert.equal(validStoredType('owners equity'), 'equity');
    assert.equal(validStoredType('Capital'), 'equity');
    assert.equal(validStoredType('Revenue'), 'income');
    assert.equal(validStoredType('Expenses'), 'expense');
  });

  it('shows the stored ledger type even when the department differs', () => {
    [
      'Cash', 'Cash in Hand', 'Cash in Custody', 'City Bank', 'BRAC Bank', 'DBBL',
      'Staff Advance', 'Material Purchase', 'Computer', 'Printer', 'Fan', 'AC', 'Freeze', 'Others',
    ].forEach((name) => {
      const account = ledgers.find((row) => row.name === name);
      const resolved = displayed(account);
      assert.equal(resolved.type, 'asset', name);
      assert.equal(resolved.inherited, false, name);
    });

    ['Stationery', 'SIM', 'Cleaning Items', 'Office  Maintenance', 'Stuff  Food', 'Guest Food', 'Meeting Food']
      .forEach((name) => {
        const account = ledgers.find((row) => row.name === name);
        const resolved = displayed(account);
        assert.equal(resolved.type, 'expense', name);
        assert.equal(resolved.inherited, false, name);
      });
  });

  it('shows Miscellaneous as Expense from its stored section', () => {
    const misc = groups.find((row) => row.name === 'Miscellaneous');
    const resolved = resolveGroupType(misc, { groups });
    assert.equal(resolved.type, 'expense');
    assert.equal(resolved.inherited, false);
  });

  it('matches v2 corrections by id, code, and trimmed name', () => {
    assert.equal(rowMatches(groups.find((row) => row.id === 2), GROUP_FIXES[0]), true);
    assert.equal(rowMatches({ id: 2, code: '0002', name: 'Other' }, GROUP_FIXES[0]), false);
    const sales = ledgers.find((row) => row.id === 53);
    assert.equal(rowMatches(sales, LEDGER_FIXES.find((row) => row.id === 53)), true);
    assert.equal(rowMatches({ ...sales, name: 'Flat Sales Extra' }, LEDGER_FIXES.find((row) => row.id === 53)), false);
  });

  it('displays the corrected production types after the v2 targets are applied', () => {
    const fixedGroups = groups.map((group) => {
      const fix = GROUP_FIXES.find((row) => rowMatches(group, row));
      return fix ? { ...group, section: fix.type === 'expense' ? 'Expense' : group.section } : group;
    });
    const fixedLedgers = ledgers.map((ledger) => {
      const fix = LEDGER_FIXES.find((row) => rowMatches(ledger, row));
      if (!fix) return ledger;
      const label = { income: 'Income', asset: 'Assets', liability: 'Liability' }[fix.type];
      return { ...ledger, accountType: label };
    });

    assert.equal(resolveGroupType(fixedGroups.find((row) => row.id === 2), { groups: fixedGroups }).type, 'expense');
    assert.equal(resolveGroupType(fixedGroups.find((row) => row.id === 3), { groups: fixedGroups }).type, 'expense');
    assert.equal(resolveGroupType(fixedGroups.find((row) => row.id === 4), { groups: fixedGroups }).type, 'asset');
    assert.equal(resolveGroupType(fixedGroups.find((row) => row.id === 9), { groups: fixedGroups }).type, 'income');

    const expect = {
      'Flat Sales': 'income',
      'Advance Salary': 'asset',
      Loan: 'asset',
      'Mr. Zobaer': 'liability',
      'Karim Holdings': 'liability',
      Rajib: 'liability',
      'Rajib ABC': 'liability',
      'Jakaria Hossain': 'liability',
      Cash: 'asset',
      Stationery: 'expense',
    };
    Object.entries(expect).forEach(([name, type]) => {
      const account = fixedLedgers.find((row) => row.name === name);
      assert.equal(displayed(account, fixedGroups).type, type, name);
    });
  });

  it('classifies statement rows from the ledger type and keeps credit balances positive', () => {
    const cash = { ...ledgers.find((row) => row.id === 42), chartOfGroup: groups[0], openingBalance: 0 };
    const sales = { id: 53, name: 'Flat Sales', accountType: 'Income', chartOfGroupId: 1, chartOfGroup: groups[0], openingBalance: 0 };
    assert.equal(reportTypeForAccount(cash, groups), 'asset');
    assert.equal(reportTypeForAccount(sales, groups), 'income');
    assert.equal(statementBalance(cash, 100, 0, groups), 100);
    assert.equal(statementBalance(sales, 0, 100, groups), 100);
  });
});
