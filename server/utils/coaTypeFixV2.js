// Production type corrections after the read-only dump at ed435b5.
// A row changes only when id, code, and trimmed name all match.
// Balances and voucher postings are not touched.
const { ChartOfAccount, ChartOfGroup } = require('../models/associations');
const { canonicalSection, ensureAccountTypeColumn } = require('./coaTypes');

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

const GROUP_FIXES = [
  { id: 2, code: '0002', name: 'Administration cost', type: 'expense' },
  { id: 3, code: '0003', name: 'Entertainment', type: 'expense' },
];

const LEDGER_FIXES = [
  { id: 53, code: 'FLT-MXXDL41991', name: 'Flat Sales', type: 'income' },
  { id: 40, code: '8003', name: 'Advance Salary', type: 'asset' },
  { id: 41, code: '8004', name: 'Loan', type: 'asset' },
  { id: 46, code: 'INVR-MVZ66DSB50', name: 'Mr. Zobaer', type: 'liability' },
  { id: 49, code: 'INVR-MXXD0LKW94', name: 'Karim Holdings', type: 'liability' },
  { id: 58, code: 'INVR-MY0015QB71', name: 'Rajib', type: 'liability' },
  { id: 48, code: 'SUP2710327', name: 'Rajib ABC', type: 'liability' },
  { id: 60, code: 'SUP1118876', name: 'Jakaria Hossain', type: 'liability' },
];

function rowMatches(row, target) {
  return Number(row?.id) === Number(target.id)
    && clean(row?.code) === clean(target.code)
    && clean(row?.name) === clean(target.name);
}

async function fixCoaTypesV2() {
  await ensureAccountTypeColumn();
  const stats = { groupsUpdated: 0, ledgersUpdated: 0, unchanged: 0, skipped: 0 };
  const groups = await ChartOfGroup.findAll();
  const accounts = await ChartOfAccount.findAll();

  for (const target of GROUP_FIXES) {
    const group = groups.find((row) => rowMatches(row, target));
    if (!group) {
      stats.skipped += 1;
      console.log(`[coa-fix-v2] skip department ${target.id} ${target.code} "${target.name}": id, code, and name did not all match`);
      continue;
    }
    const next = canonicalSection(target.type);
    if (clean(group.section) === next) {
      stats.unchanged += 1;
      console.log(`[coa-fix-v2] department ${group.id} "${group.name}" already ${next}`);
      continue;
    }
    const previous = group.section;
    group.section = next;
    // eslint-disable-next-line no-await-in-loop
    await group.save();
    stats.groupsUpdated += 1;
    console.log(`[coa-fix-v2] department ${group.id} "${group.name}": "${previous}" -> "${next}"`);
  }

  for (const target of LEDGER_FIXES) {
    const account = accounts.find((row) => rowMatches(row, target));
    if (!account) {
      stats.skipped += 1;
      console.log(`[coa-fix-v2] skip ledger ${target.id} ${target.code} "${target.name}": id, code, and name did not all match`);
      continue;
    }
    const next = canonicalSection(target.type);
    if (clean(account.accountType) === next) {
      stats.unchanged += 1;
      console.log(`[coa-fix-v2] ledger ${account.id} "${account.name}" already ${next}`);
      continue;
    }
    const previous = account.accountType;
    account.accountType = next;
    // eslint-disable-next-line no-await-in-loop
    await account.save();
    stats.ledgersUpdated += 1;
    console.log(`[coa-fix-v2] ledger ${account.id} "${account.name}": "${previous || ''}" -> "${next}"`);
  }

  return stats;
}

module.exports = {
  GROUP_FIXES,
  LEDGER_FIXES,
  rowMatches,
  fixCoaTypesV2,
};
