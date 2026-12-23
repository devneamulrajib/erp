// Posts one cash movement into the existing accounting books.
//
//   Money out (land seller):  Dr Land (or the account the user picks)
//                             Cr Cash / bank
//     → Voucher type Payment + two VoucherEntry rows (day book, trial balance)
//     → PaymentVoucher tagged with the project name, no invoiceBill
//       (Project P&L counts this once, under other costs)
//
//   Money in (land sale):     Dr Cash / bank
//                             Cr Land sales (or the account the user picks)
//     → Voucher type Receipt + two VoucherEntry rows
//     → ReceiptVoucher with installment set to "land-sale:<id>"
//       so Project P&L does not add it again (the LandSale row is the revenue)
//
// Linking an existing voucher does not write a second ledger entry.
// If that voucher already backs an Expense, no PaymentVoucher is created either
// (the expense is already in the P&L).
const { Op } = require('sequelize');
const sequelize = require('../config/db');

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(num(v) * 100) / 100;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function todayPrefix() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

async function nextVoucherNo(Voucher, type) {
  const prefix = type === 'Receipt' ? 'RV' : 'PV';
  const fullPrefix = `${prefix}${todayPrefix()}`;
  const count = await Voucher.count({ where: { voucherNo: { [Op.like]: `${fullPrefix}%` } } });
  return `${fullPrefix}-${String(count + 1).padStart(4, '0')}`;
}

async function loadAccount(id) {
  const ChartOfAccount = require('../models/ChartOfAccount');
  if (!id) return null;
  return ChartOfAccount.findByPk(id);
}

async function postProjectCash({
  direction,
  amount,
  date,
  project,
  debitAccountId,
  creditAccountId,
  narration,
  reference,
  addedBy,
  installmentMarker,
  existingVoucherId,
  bankId,
  paymentMethod,
  ifCheque,
  chequeReceiptNo,
  chequeDate,
  contactId,
}) {
  const amountN = round2(amount);
  if (!(amountN > 0)) throw httpError(400, 'Amount must be greater than 0');
  if (!project?.id || !project?.name) throw httpError(400, 'Pick the project this payment belongs to');

  const debit = await loadAccount(debitAccountId);
  const credit = await loadAccount(creditAccountId);
  if (!debit || !credit) {
    throw httpError(400, 'Pick the two accounts. Debit is what the money is for, credit is where it leaves (or the other way round when money comes in).');
  }
  if (debit.id === credit.id) throw httpError(400, 'The two accounts have to be different');

  const Voucher = require('../models/Voucher');
  const VoucherEntry = require('../models/VoucherEntry');
  const PaymentVoucher = require('../models/PaymentVoucher');
  const ReceiptVoucher = require('../models/ReceiptVoucher');
  const Expense = require('../models/Expense');

  const when = date ? new Date(`${String(date).slice(0, 10)}T12:00:00+06:00`) : new Date();
  const type = direction === 'in' ? 'Receipt' : 'Payment';
  const who = addedBy || 'Admin';

  return sequelize.transaction(async (t) => {
    let voucher = null;
    if (existingVoucherId) {
      voucher = await Voucher.findByPk(existingVoucherId, { transaction: t });
      if (!voucher) throw httpError(404, 'That voucher was not found');
    } else {
      const { resolveVoucherContactId } = require('./voucherContact');
      voucher = await Voucher.create({
        voucherNo: await nextVoucherNo(Voucher, type),
        type,
        date: when,
        projectId: project.id,
        bankId: bankId || null,
        contactId: await resolveVoucherContactId(contactId, { transaction: t }),
        paymentMethod: paymentMethod || '',
        ifCheque: !!ifCheque,
        chequeReceiptNo: chequeReceiptNo || null,
        chequeDate: chequeDate || null,
        narration: narration || '',
        reference: reference || '',
        amount: amountN,
        titleOfWork: narration || '',
        addedBy: who,
        status: 'approved',
      }, { transaction: t });
      await VoucherEntry.bulkCreate([
        { accountId: debit.id, debit: amountN, credit: 0, voucherId: voucher.id, note: narration || '' },
        { accountId: credit.id, debit: 0, credit: amountN, voucherId: voucher.id, note: narration || '' },
      ], { transaction: t });
    }

    if (direction === 'out') {
      const expenseMirror = await Expense.findOne({
        where: { voucherId: voucher.id },
        transaction: t,
      });
      if (expenseMirror) {
        return { voucher, paymentVoucher: null, skippedPnl: true };
      }
      let payment = await PaymentVoucher.findOne({
        where: { voucherNo: voucher.voucherNo, project: project.name },
        transaction: t,
      });
      if (!payment) {
        payment = await PaymentVoucher.create({
          project: project.name,
          titleOfWork: narration || 'Land purchase',
          date: when,
          voucherNo: voucher.voucherNo,
          debitAccount: debit.name,
          creditAccount: credit.name,
          amount: amountN,
          comment: narration || '',
          item: 'Land purchase',
          addedBy: who,
          status: 'approved',
        }, { transaction: t });
      }
      return { voucher, paymentVoucher: payment, skippedPnl: false };
    }

    const receipt = await ReceiptVoucher.create({
      project: project.name,
      titleOfWork: narration || 'Land sale',
      date: when,
      voucherNo: voucher.voucherNo,
      debitAccount: debit.name,
      creditAccount: credit.name,
      amount: amountN,
      comment: narration || '',
      installment: installmentMarker || 'land-sale',
      paymentType: 'Land sale',
      addedBy: who,
      status: 'approved',
    }, { transaction: t });
    return { voucher, receiptVoucher: receipt, skippedPnl: false };
  });
}

function suggestAccounts(accounts) {
  const books = (accounts || []).filter((a) => !['Customer', 'Supplier', 'Investor'].includes(a.contactType));
  const named = (re, skip) => books.find((a) => re.test(a.name) && !(skip && skip.test(a.name)));
  const land = named(/\bland\b/i, /sale|income|revenue/i) || named(/land/i, /sale|income|revenue/i);
  const cash = named(/cash in hand/i) || named(/^cash$/i) || named(/\bcash\b/i);
  const sales = named(/land sale/i) || named(/flat sale/i) || named(/sales income/i) || named(/^sales$/i) || named(/\bsales\b/i);
  return {
    landDebitId: land ? land.id : null,
    cashId: cash ? cash.id : null,
    salesCreditId: sales ? sales.id : null,
  };
}

module.exports = { postProjectCash, suggestAccounts, httpError, round2, num };
