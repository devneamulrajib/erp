// Listed Bank / Cash in Hand accounts with the same live balances shown on
// Accounting → Bank & Cash Accounts.
const { Op } = require('sequelize');
const {
  BankAccount, Voucher, VoucherEntry, ContraVoucher, ContraVoucherLine, Party,
} = require('../models/associations');
const { inferAccountType, typeLabel, buildCashFlow } = require('./cashFlow');
const { postedVoucherWhere } = require('./doubleEntry');

async function loadCashFlowSnapshot() {
  const accounts = await BankAccount.findAll({ order: [['name', 'ASC']] });
  const vouchers = await Voucher.findAll({
    where: postedVoucherWhere({ bankId: { [Op.ne]: null } }),
    include: [
      { model: VoucherEntry, as: 'entries' },
      { model: Party, as: 'contact', attributes: ['id', 'name'] },
    ],
    order: [['date', 'ASC'], ['id', 'ASC']],
  });

  let contraVouchers = [];
  try {
    contraVouchers = await ContraVoucher.findAll({
      include: [{ model: ContraVoucherLine }],
      order: [['date', 'ASC'], ['id', 'ASC']],
    });
    contraVouchers = contraVouchers.map((cv) => {
      const plain = cv.get({ plain: true });
      return { ...plain, lines: plain.ContraVoucherLines || [] };
    });
  } catch (err) {
    console.error('company bank cash-flow contra load skipped:', err.message);
  }

  return buildCashFlow({
    accounts,
    vouchers: vouchers.map((v) => v.get({ plain: true })),
    contraVouchers,
  });
}

async function listCompanyAccountsWithBalances() {
  const snapshot = await loadCashFlowSnapshot();
  return (snapshot.allAccounts || [])
    .filter((account) => String(account.status || 'active').toLowerCase() !== 'inactive')
    .map((account) => {
      const accountType = inferAccountType(account);
      return {
        id: account.id,
        name: account.name,
        accountType,
        typeLabel: typeLabel(accountType),
        bankName: account.bankName || '',
        accountHolder: account.accountHolder || '',
        accountNumber: account.accountNumber || '',
        branch: account.branch || '',
        status: account.status || 'active',
        currentBalance: Number(account.currentBalance) || 0,
      };
    });
}

module.exports = { listCompanyAccountsWithBalances, loadCashFlowSnapshot };
