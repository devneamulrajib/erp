// Posts one Voucher (+ 2 VoucherEntry rows) per investor payment line, so the money
// shows in the Day Book, Trial Balance and Cash/Bank Book.
//   receipt (investor pays us): Dr cash/bank, Cr investor account
//   payout  (we pay investor) : Dr investor account, Cr cash/bank
const { Op } = require('sequelize');
const {
  Voucher, VoucherEntry, ChartOfAccount, ChartOfGroup, BankAccount,
} = require('../models/associations');
const InvestorPaymentLine = require('../models/InvestorPaymentLine');
const { inferAccountType } = require('./cashFlow');
const { wireLedger } = require('./bankCashLedger');

async function findGroupId(hints) {
  for (const h of hints) {
    const g = await ChartOfGroup.findOne({ where: { name: { [Op.like]: `%${h}%` } } });
    if (g) return g.id;
  }
  const any = await ChartOfGroup.findOne({ order: [['id', 'ASC']] });
  if (!any) throw new Error('No Chart of Account groups exist yet.');
  return any.id;
}

async function ensureAccount({ name, hints, codePrefix, contactType, extraWhere = {} }) {
  const found = await ChartOfAccount.findOne({ where: { name, ...extraWhere } });
  if (found) return found;
  return ChartOfAccount.create({
    chartOfGroupId: await findGroupId(hints),
    code: `${codePrefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`,
    name,
    contactType: contactType || 'Others',
    accountType: contactType === 'Investor' ? 'Liability' : undefined,
  });
}

async function investorAccount(investor) {
  if (investor.chartOfAccountId) {
    const acc = await ChartOfAccount.findByPk(investor.chartOfAccountId);
    if (acc) return acc;
  }
  const acc = await ensureAccount({
    name: investor.name,
    hints: ['Investor', 'Capital', 'Equity', 'Liabilit'],
    codePrefix: 'INVR',
    contactType: 'Investor',
    extraWhere: { contactType: 'Investor' },
  });
  await investor.update({ chartOfAccountId: acc.id });
  return acc;
}

async function companyAccount(line, bank) {
  if (bank) {
    await wireLedger(bank);
    if (bank.chartOfAccountId) {
      const linked = await ChartOfAccount.findByPk(bank.chartOfAccountId);
      if (linked) return linked;
    }
    const type = inferAccountType(bank);
    return ensureAccount({
      name: bank.name,
      hints: type === 'cash' ? ['Cash in Hand', 'Cash', 'Asset'] : ['Bank', 'Cash', 'Asset'],
      codePrefix: type === 'cash' ? 'CSH' : 'BNK',
    });
  }
  if (line.method === 'Cash') {
    return ensureAccount({ name: 'Cash in Hand', hints: ['Cash', 'Asset'], codePrefix: 'CSH' });
  }
  return ensureAccount({ name: 'Bank Account', hints: ['Bank', 'Cash', 'Asset'], codePrefix: 'BNK' });
}

async function nextVoucherNo(prefix) {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const full = `${prefix}${stamp}`;
  const last = await Voucher.findOne({
    where: { voucherNo: { [Op.like]: `${full}-%` } },
    order: [['voucherNo', 'DESC']],
    attributes: ['voucherNo'],
  });
  const match = String(last?.voucherNo || '').match(/-(\d+)$/);
  const next = (match ? Number(match[1]) : 0) + 1;
  return `${full}-${String(next).padStart(4, '0')}`;
}

/**
 * direction: 'receipt' | 'payout'
 * Reads the saved lines of the parent, posts a voucher for each, stores voucherId on the line.
 */
async function postParentLines({ direction, parentId, investor, date, code, investmentCode, createdBy, projectId }) {
  const parentType = direction === 'receipt' ? 'receipt' : 'payout';
  const lines = await InvestorPaymentLine.findAll({
    where: { parentType, parentId },
    order: [['id', 'ASC']],
  });
  if (!lines.length) return [];

  const invAcc = await investorAccount(investor);
  const cashBook = await BankAccount.findOne({
    where: { [Op.or]: [{ accountType: 'cash' }, { name: { [Op.like]: 'cash%' } }] },
    order: [['id', 'ASC']],
  });
  const ids = [];

  for (const line of lines) {
    if (line.voucherId) continue;

    const bank = line.bankAccountId ? await BankAccount.findByPk(line.bankAccountId) : null;
    const coAcc = await companyAccount(line, bank);
    const amount = Number(line.amount) || 0;
    const isReceipt = direction === 'receipt';
    const postedBankId = bank ? bank.id : line.method === 'Cash' && cashBook ? cashBook.id : null;

    const detail =
      line.method === 'Cheque'
        ? `Cheque${line.chequeNo ? ` #${line.chequeNo}` : ''}${line.bankName ? ` (${line.bankName})` : ''}`
        : line.method === 'Bank'
          ? `Bank transfer${line.referenceNo ? ` Ref ${line.referenceNo}` : ''}`
          : `Cash${line.referenceNo ? ` ${line.referenceNo}` : ''}`;

    const voucher = await Voucher.create({
      voucherNo: await nextVoucherNo(isReceipt ? 'RV' : 'PV'),
      type: isReceipt ? 'Receipt' : 'Payment',
      date,
      projectId: projectId || null,
      bankId: postedBankId,
      ifCheque: line.method === 'Cheque',
      chequeReceiptNo: line.method === 'Cheque' ? line.chequeNo : null,
      chequeDate: line.chequeDate || null,
      narration: `${isReceipt ? 'Investment received from' : 'Payout to'} ${investor.name} · ${investmentCode || ''} · ${code} · ${detail}`,
      reference: code,
      amount,
      paymentMethod: line.method,
      status: 'approved',
      addedBy: createdBy || 'Admin',
      sourceType: isReceipt ? 'investor-receipt' : 'investor-payout',
      sourceId: parentId,
      sourceKey: `line:${line.id}`,
    });

    await VoucherEntry.create({
      accountId: isReceipt ? coAcc.id : invAcc.id,
      debit: amount,
      credit: 0,
      note: detail.slice(0, 250),
      voucherId: voucher.id,
    });
    await VoucherEntry.create({
      accountId: isReceipt ? invAcc.id : coAcc.id,
      debit: 0,
      credit: amount,
      note: detail.slice(0, 250),
      voucherId: voucher.id,
    });

    await line.update({ voucherId: voucher.id });
    ids.push(voucher.id);
  }
  return ids;
}

module.exports = { postParentLines };
