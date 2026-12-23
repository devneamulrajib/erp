// Builds balanced debit/credit lines from plain-language money movements.
// The UI never asks users to pick Debit vs Credit; posting still writes
// two equal ledger lines so Trial Balance, P&L and Balance Sheet stay exact.

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function fail(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function totals(lines) {
  return (lines || []).reduce(
    (acc, line) => ({
      debit: acc.debit + (Number(line.debit) || 0),
      credit: acc.credit + (Number(line.credit) || 0),
    }),
    { debit: 0, credit: 0 },
  );
}

function isBalanced(lines, tolerance = 0.01) {
  const { debit, credit } = totals(lines);
  return Math.abs(debit - credit) <= tolerance && debit > 0;
}

function requireAmount(amount) {
  const value = round2(amount);
  if (!(value > 0)) throw fail('Amount must be greater than 0');
  return value;
}

function requireAccounts(left, right, leftLabel, rightLabel) {
  if (left == null || left === '') throw fail(`${leftLabel} is required`);
  if (right == null || right === '') throw fail(`${rightLabel} is required`);
  if (String(left) === String(right)) throw fail(`${leftLabel} and ${rightLabel} must be different`);
}

// One debit line and one credit line for the same amount.
function pairLines({ debitAccount, creditAccount, amount, note = '' }) {
  const value = requireAmount(amount);
  requireAccounts(debitAccount, creditAccount, 'Debit account', 'Credit account');
  return [
    { account: debitAccount, debit: value, credit: 0, note },
    { account: creditAccount, debit: 0, credit: value, note },
  ];
}

function paymentLines({ paidFor, paidFrom, amount, note = '' }) {
  requireAccounts(paidFor, paidFrom, 'Paid For', 'Paid From');
  return pairLines({ debitAccount: paidFor, creditAccount: paidFrom, amount, note });
}

function receiptLines({ receivedFrom, receivedInto, amount, note = '' }) {
  requireAccounts(receivedFrom, receivedInto, 'Received From', 'Received Into');
  return pairLines({ debitAccount: receivedInto, creditAccount: receivedFrom, amount, note });
}

function transferLines({ from, to, amount, note = '' }) {
  requireAccounts(from, to, 'Transfer From', 'Transfer To');
  return pairLines({ debitAccount: to, creditAccount: from, amount, note });
}

function expenseLines({ spentOn, paidFrom, amount, note = '' }) {
  requireAccounts(spentOn, paidFrom, 'Spent On', 'Paid From');
  return pairLines({ debitAccount: spentOn, creditAccount: paidFrom, amount, note });
}

function depositLines({ ledgerAccount, counterAccount, amount, note = '' }) {
  requireAccounts(ledgerAccount, counterAccount, 'Cash / Bank', 'Received From');
  return pairLines({ debitAccount: ledgerAccount, creditAccount: counterAccount, amount, note });
}

function withdrawalLines({ ledgerAccount, counterAccount, amount, note = '' }) {
  requireAccounts(ledgerAccount, counterAccount, 'Cash / Bank', 'Paid To');
  return pairLines({ debitAccount: counterAccount, creditAccount: ledgerAccount, amount, note });
}

// Reports treat approved and legacy null-status vouchers as posted.
// Pending / rejected rows stay out of Trial Balance, P&L, cash books, etc.
function isPostedStatus(status) {
  if (status == null || status === '') return true;
  return String(status).toLowerCase() === 'approved';
}

function postedVoucherWhere(extra = {}) {
  const { Op } = require('sequelize');
  return {
    ...extra,
    [Op.and]: [
      ...(extra[Op.and] ? [].concat(extra[Op.and]) : []),
      {
        [Op.or]: [
          { status: 'approved' },
          { status: null },
        ],
      },
    ],
  };
}

function sourceRef({ sourceType, sourceId, sourceKey = 'main' }) {
  if (!sourceType || sourceId == null) throw fail('sourceType and sourceId are required');
  return {
    sourceType: String(sourceType),
    sourceId: Number(sourceId),
    sourceKey: String(sourceKey || 'main'),
  };
}

function voucherPrefix(type) {
  const map = {
    Journal: 'JV', Payment: 'PV', Receipt: 'RV', Contra: 'CV',
    Expense: 'EV', Purchase: 'PU', Sales: 'SV', 'Office Expense': 'OE',
  };
  return map[type] || 'JV';
}

async function nextVoucherNo(Voucher, type, transaction) {
  const { Op } = require('sequelize');
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const prefix = `${voucherPrefix(type)}${stamp}`;
  const last = await Voucher.findOne({
    where: { voucherNo: { [Op.like]: `${prefix}-%` } },
    order: [['voucherNo', 'DESC']],
    transaction,
  });
  const lastSeq = last ? parseInt(String(last.voucherNo).split('-').pop(), 10) || 0 : 0;
  return `${prefix}-${String(lastSeq + 1).padStart(4, '0')}`;
}

async function findSourceVoucher(Voucher, ref, transaction) {
  return Voucher.findOne({
    where: sourceRef(ref),
    transaction,
  });
}

async function destroyVoucher(Voucher, VoucherEntry, voucher, transaction) {
  if (!voucher) return;
  const VoucherApproval = require('../models/VoucherApproval');
  await VoucherEntry.destroy({ where: { voucherId: voucher.id }, transaction });
  await VoucherApproval.destroy({ where: { voucherId: voucher.id }, transaction }).catch(() => {});
  await Voucher.destroy({ where: { id: voucher.id }, transaction });
}

async function removeSourceVoucher(ref, transaction) {
  const Voucher = require('../models/Voucher');
  const VoucherEntry = require('../models/VoucherEntry');
  const voucher = await findSourceVoucher(Voucher, ref, transaction);
  await destroyVoucher(Voucher, VoucherEntry, voucher, transaction);
}

async function removeAllSourceVouchers(sourceType, sourceId, transaction) {
  const Voucher = require('../models/Voucher');
  const VoucherEntry = require('../models/VoucherEntry');
  const vouchers = await Voucher.findAll({
    where: { sourceType: String(sourceType), sourceId: Number(sourceId) },
    transaction,
  });
  for (const voucher of vouchers) {
    // eslint-disable-next-line no-await-in-loop
    await destroyVoucher(Voucher, VoucherEntry, voucher, transaction);
  }
}

// Create or replace the voucher for one operational source.
// status must be 'approved' for the row to land in financial reports.
async function upsertSourceVoucher(opts = {}) {
  const Voucher = require('../models/Voucher');
  const VoucherEntry = require('../models/VoucherEntry');
  const ref = sourceRef(opts);
  const amount = requireAmount(opts.amount);
  const lines = (opts.lines || pairLines({
    debitAccount: opts.debitAccountId,
    creditAccount: opts.creditAccountId,
    amount,
    note: opts.narration || '',
  })).map((line) => ({
    accountId: Number(line.accountId || line.account),
    debit: round2(line.debit),
    credit: round2(line.credit),
    note: String(line.note || opts.narration || '').slice(0, 250),
  }));

  if (lines.some((l) => !l.accountId)) throw fail('Every ledger line needs an account');
  if (!isBalanced(lines.map((l) => ({ ...l, account: l.accountId })))) {
    throw fail('Journal entry is not balanced');
  }

  const status = opts.status === 'approved' ? 'approved' : (opts.status || 'pending');
  if (status !== 'approved') {
    await removeSourceVoucher(ref, opts.transaction);
    return null;
  }

  let voucher = await findSourceVoucher(Voucher, ref, opts.transaction);
  if (!voucher && opts.existingVoucherId) {
    voucher = await Voucher.findByPk(opts.existingVoucherId, { transaction: opts.transaction });
  }

  const { resolvePartyContactId, resolveVoucherContactId } = require('./voucherContact');
  // Persist contactId only when it is a real parties.id. If a Chart of Account
  // id still arrives, map it by name or drop it so vouchers_ibfk_2 cannot fail.
  let contactId = await resolvePartyContactId(opts.contactId, { transaction: opts.transaction });
  if (!contactId && opts.contactId) {
    contactId = await resolveVoucherContactId(opts.contactId, { transaction: opts.transaction });
  }
  const fields = {
    type: opts.type || 'Journal',
    date: opts.date || new Date(),
    projectId: opts.projectId || null,
    contactId,
    bankId: opts.bankId || null,
    narration: opts.narration || '',
    reference: opts.reference || `${ref.sourceType}:${ref.sourceId}`,
    amount,
    paymentMethod: opts.paymentMethod || '',
    ifCheque: !!opts.ifCheque,
    chequeReceiptNo: opts.chequeReceiptNo || null,
    chequeDate: opts.chequeDate || null,
    titleOfWork: opts.titleOfWork || '',
    attachment: opts.attachment || '',
    status: 'approved',
    sourceType: ref.sourceType,
    sourceId: ref.sourceId,
    sourceKey: ref.sourceKey,
  };

  if (!voucher) {
    voucher = await Voucher.create({
      voucherNo: opts.voucherNo || await nextVoucherNo(Voucher, fields.type, opts.transaction),
      addedBy: opts.addedBy || 'Admin',
      ...fields,
    }, { transaction: opts.transaction });
  } else {
    Object.assign(voucher, fields, { editedBy: opts.addedBy || voucher.editedBy });
    await voucher.save({ transaction: opts.transaction });
  }

  await VoucherEntry.destroy({ where: { voucherId: voucher.id }, transaction: opts.transaction });
  await VoucherEntry.bulkCreate(
    lines.map((line) => ({ ...line, voucherId: voucher.id })),
    { transaction: opts.transaction },
  );
  return voucher;
}

module.exports = {
  round2,
  totals,
  isBalanced,
  pairLines,
  paymentLines,
  receiptLines,
  transferLines,
  expenseLines,
  depositLines,
  withdrawalLines,
  isPostedStatus,
  postedVoucherWhere,
  sourceRef,
  upsertSourceVoucher,
  removeSourceVoucher,
  removeAllSourceVouchers,
};
