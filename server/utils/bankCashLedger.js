// Creates or reuses the Chart of Accounts head for a Bank / Cash in Hand
// account so receipts, payments and transfers keep posting automatically.
const { Op } = require('sequelize');
const { inferAccountType } = require('./cashFlow');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};

const ChartOfAccount = load('ChartOfAccount');
const ChartOfGroup = load('ChartOfGroup');

function isAssetGroup(group) {
  const section = String(group?.section || '').toLowerCase();
  const name = String(group?.name || '').toLowerCase();
  if (/expense|income|liabilit/.test(section) || /expense|income|liabilit/.test(name)) return false;
  return true;
}

async function findGroupId(hints) {
  if (!ChartOfGroup) return null;
  const groups = await ChartOfGroup.findAll({ order: [['id', 'ASC']] });
  for (const hint of hints) {
    const needle = String(hint || '').toLowerCase();
    const group = groups.find((g) => isAssetGroup(g) && String(g.name || '').toLowerCase().includes(needle));
    if (group) return group.id;
  }
  const asset = groups.find((g) => /asset/i.test(g.section || '') || /asset/i.test(g.name || ''));
  if (asset) return asset.id;
  const any = groups.find(isAssetGroup) || groups[0];
  return any ? any.id : null;
}

async function ensureLedgerAccount(bankAccount, { transaction } = {}) {
  if (!ChartOfAccount || !bankAccount) return null;
  const name = String(bankAccount.name || '').trim();
  if (!name) return null;

  if (bankAccount.chartOfAccountId) {
    const linked = await ChartOfAccount.findByPk(bankAccount.chartOfAccountId, { transaction });
    if (linked) return linked;
  }

  const existing = await ChartOfAccount.findOne({ where: { name }, transaction });
  if (existing) return existing;

  const type = inferAccountType(bankAccount);
  const hints = type === 'cash' ? ['Cash in Hand', 'Cash', 'Asset'] : ['Bank', 'Cash', 'Asset'];
  const codePrefix = type === 'cash' ? 'CSH' : 'BNK';
  return ChartOfAccount.create({
    chartOfGroupId: await findGroupId(hints),
    code: `${codePrefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`,
    name,
    openingBalance: Number(bankAccount.balance) || 0,
    contactType: 'Others',
    accountType: 'Assets',
  }, { transaction });
}

async function wireLedger(bankAccount, { transaction } = {}) {
  const ledger = await ensureLedgerAccount(bankAccount, { transaction });
  if (!ledger) return bankAccount;
  const opening = Number(bankAccount.balance) || 0;
  if (Number(ledger.openingBalance) !== opening && !(Number(ledger.openingBalance) > 0 && opening === 0)) {
    ledger.openingBalance = opening;
    await ledger.save({ transaction });
  }
  if (Number(bankAccount.chartOfAccountId) !== Number(ledger.id)) {
    bankAccount.chartOfAccountId = ledger.id;
    await bankAccount.save({ transaction });
  }
  return bankAccount;
}

module.exports = { ensureLedgerAccount, wireLedger, findGroupId };
