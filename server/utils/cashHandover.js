// Hard-cash salary advance / loan custody: receipt, pending handover, handover.
// Accounting uses the shared double-entry helper. The UI never asks for Debit/Credit.
const { Op } = require('sequelize');
const {
  receiptLines, paymentLines, isBalanced, round2, upsertSourceVoucher,
} = require('./doubleEntry');

const HARD_CASH_MODES = ['Hard Cash', 'Cash'];
const CUSTODY_PENDING = 'Cash Received (Pending Handover)';
const CUSTODY_HANDED = 'Handed Over';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const isHardCashMode = (mode) => HARD_CASH_MODES.includes(String(mode || '').trim());

function normalizePaymentMode(mode) {
  const raw = String(mode || '').trim();
  if (/^hard\s*cash$/i.test(raw)) return 'Hard Cash';
  if (/^cash$/i.test(raw)) return 'Cash';
  if (/^bank$/i.test(raw)) return 'Bank';
  return raw;
}

function canRecordCashReceived(advance) {
  if (!advance) return { ok: false, message: 'Advance / loan not found' };
  if (['Rejected', 'Completed'].includes(advance.status)) {
    return { ok: false, message: 'This request is closed' };
  }
  if (advance.status === 'Disbursed' && advance.cashCustodyStatus !== CUSTODY_PENDING) {
    return { ok: false, message: 'This advance or loan is already disbursed' };
  }
  if (advance.cashCustodyStatus === CUSTODY_HANDED) {
    return { ok: false, message: 'Hard cash was already handed over' };
  }
  if (advance.cashCustodyStatus === CUSTODY_PENDING) {
    return { ok: false, message: 'Cash is already recorded and waiting for handover' };
  }
  return { ok: true };
}

function canConfirmHandover(advance) {
  if (!advance) return { ok: false, message: 'Advance / loan not found' };
  if (advance.cashCustodyStatus !== CUSTODY_PENDING) {
    return { ok: false, message: 'Record cash received before confirming handover' };
  }
  if (advance.status === 'Rejected') return { ok: false, message: 'This request was rejected' };
  return { ok: true };
}

function nextCustodyAfterReceipt() {
  return CUSTODY_PENDING;
}

function nextCustodyAfterHandover() {
  return CUSTODY_HANDED;
}

function receiptPostingSpec({ amount, cashCustodyAccountId, sourceAccountId, note }) {
  const lines = receiptLines({
    receivedFrom: sourceAccountId,
    receivedInto: cashCustodyAccountId,
    amount,
    note: note || 'Hard cash received for advance / loan',
  }).map((line) => ({
    accountId: line.account,
    debit: line.debit,
    credit: line.credit,
    note: line.note,
  }));
  return { amount: round2(amount), lines, balanced: isBalanced(lines.map((l) => ({ ...l, account: l.accountId }))) };
}

function handoverPostingSpec({ amount, staffAdvanceAccountId, cashCustodyAccountId, note }) {
  const lines = paymentLines({
    paidFor: staffAdvanceAccountId,
    paidFrom: cashCustodyAccountId,
    amount,
    note: note || 'Hard cash handed over to employee',
  }).map((line) => ({
    accountId: line.account,
    debit: line.debit,
    credit: line.credit,
    note: line.note,
  }));
  return { amount: round2(amount), lines, balanced: isBalanced(lines.map((l) => ({ ...l, account: l.accountId }))) };
}

async function resolveNamedAccount(name, hints, codePrefix) {
  const ChartOfAccount = require('../models/ChartOfAccount');
  const ChartOfGroup = require('../models/ChartOfGroup');
  const clean = String(name || '').trim();
  const found = await ChartOfAccount.findOne({ where: { name: clean } });
  if (found) return found;
  let groupId = null;
  for (const hint of hints) {
    const group = await ChartOfGroup.findOne({ where: { name: { [Op.like]: `%${hint}%` } } });
    if (group) { groupId = group.id; break; }
  }
  if (!groupId) {
    const any = await ChartOfGroup.findOne({ order: [['id', 'ASC']] });
    groupId = any ? any.id : null;
  }
  return ChartOfAccount.create({
    chartOfGroupId: groupId,
    code: `${codePrefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`,
    name: clean,
    contactType: 'Others',
  });
}

async function cashAccounts(paymentMode) {
  const OfficeAccountDefault = require('../models/OfficeAccountDefault');
  const defaults = await OfficeAccountDefault.findOne().catch(() => null);
  const sourceName = isHardCashMode(paymentMode)
    ? (defaults?.cashAccount || 'Cash in Hand')
    : (defaults?.bankAccount || 'Bank');
  const [custody, source, staffAdvance] = await Promise.all([
    resolveNamedAccount('Cash in Custody', ['Asset', 'Cash'], 'CIC'),
    resolveNamedAccount(sourceName, ['Asset', 'Cash', 'Bank'], 'CASH'),
    resolveNamedAccount('Staff Advance', ['Asset', 'Advance'], 'ADV'),
  ]);
  return { custody, source, staffAdvance };
}

async function postReceiptVoucher({ advance, amount, paymentMode, actorName, transaction }) {
  const accounts = await cashAccounts(paymentMode);
  const spec = receiptPostingSpec({
    amount,
    cashCustodyAccountId: accounts.custody.id,
    sourceAccountId: accounts.source.id,
    note: `Cash received for ${advance.type} ADV-${advance.id}`,
  });
  if (!spec.balanced) throw fail('Cash receipt journal is not balanced');
  return upsertSourceVoucher({
    sourceType: 'employee_advance_cash',
    sourceId: advance.id,
    sourceKey: 'receipt',
    type: 'Receipt',
    date: new Date(),
    amount: spec.amount,
    narration: spec.lines[0]?.note,
    paymentMethod: paymentMode,
    addedBy: actorName,
    status: 'approved',
    lines: spec.lines,
    transaction,
  });
}

async function postHandoverVoucher({ advance, amount, paymentMode, actorName, transaction }) {
  const accounts = await cashAccounts(paymentMode);
  const spec = handoverPostingSpec({
    amount,
    staffAdvanceAccountId: accounts.staffAdvance.id,
    cashCustodyAccountId: accounts.custody.id,
    note: `Cash handed over for ${advance.type} ADV-${advance.id}`,
  });
  if (!spec.balanced) throw fail('Cash handover journal is not balanced');
  return upsertSourceVoucher({
    sourceType: 'employee_advance_cash',
    sourceId: advance.id,
    sourceKey: 'handover',
    type: 'Payment',
    date: new Date(),
    amount: spec.amount,
    narration: spec.lines[0]?.note,
    paymentMethod: paymentMode,
    addedBy: actorName,
    status: 'approved',
    lines: spec.lines,
    transaction,
  });
}

function receiptNumberFor(advanceId, at = new Date()) {
  const stamp = at.toISOString().slice(0, 10).replace(/-/g, '');
  return `HCR-${stamp}-${String(advanceId).padStart(4, '0')}`;
}

async function recordCashReceived({
  advance, employee, amount, paymentMode, sourceNote, receiptNumber, actorName, transaction,
}) {
  const gate = canRecordCashReceived(advance);
  if (!gate.ok) throw fail(gate.message);
  const mode = normalizePaymentMode(paymentMode);
  if (!isHardCashMode(mode)) throw fail('Payment mode must be Hard Cash or Cash');
  const value = round2(amount == null || amount === '' ? advance.amount : amount);
  if (!(value > 0)) throw fail('Amount must be greater than 0');
  if (Math.abs(value - Number(advance.amount)) > 0.05) {
    throw fail('Cash received must match the advance / loan amount');
  }

  const now = new Date();
  const receiptNo = String(receiptNumber || '').trim() || receiptNumberFor(advance.id, now);
  const voucher = await postReceiptVoucher({
    advance, amount: value, paymentMode: mode, actorName, transaction,
  });

  advance.paymentMode = mode;
  advance.cashCustodyStatus = nextCustodyAfterReceipt();
  advance.cashReceivedAmount = value;
  advance.cashReceivedBy = actorName;
  advance.cashReceivedAt = now;
  advance.cashSourceNote = String(sourceNote || '').trim().slice(0, 250);
  advance.cashReceiptNumber = receiptNo;
  advance.cashReceiptVoucherId = voucher?.id || null;
  if (advance.status === 'Pending') advance.status = 'Approved';
  advance.approvedBy = advance.approvedBy || actorName;
  await advance.save({ transaction });

  const EmployeeAdvanceCashEvent = require('../models/EmployeeAdvanceCashEvent');
  const event = await EmployeeAdvanceCashEvent.create({
    employeeAdvanceId: advance.id,
    employeeId: advance.employeeId,
    stage: 'received',
    amount: value,
    paymentMode: mode,
    actorName,
    occurredAt: now,
    sourceNote: advance.cashSourceNote,
    receiptNumber: receiptNo,
    note: `Cash received for ${employee?.name || 'employee'}`,
    voucherId: voucher?.id || null,
  }, { transaction });

  return { advance, event, voucher };
}

async function confirmHandover({
  advance, employee, handedOverToEmployeeId, handoverNote, ackRef, ackConfirmed, actorName, transaction,
}) {
  const gate = canConfirmHandover(advance);
  if (!gate.ok) throw fail(gate.message);
  const toId = Number(handedOverToEmployeeId || advance.employeeId);
  if (toId !== Number(advance.employeeId)) {
    throw fail('Handover must be to the employee on this advance / loan');
  }

  const now = new Date();
  const amount = round2(advance.cashReceivedAmount || advance.amount);
  const voucher = await postHandoverVoucher({
    advance, amount, paymentMode: advance.paymentMode, actorName, transaction,
  });

  advance.cashCustodyStatus = nextCustodyAfterHandover();
  advance.handedOverBy = actorName;
  advance.handedOverAt = now;
  advance.handedOverToEmployeeId = toId;
  advance.handoverNote = String(handoverNote || '').trim().slice(0, 250);
  advance.handoverAckRef = String(ackRef || '').trim().slice(0, 120);
  advance.handoverAckConfirmed = !!ackConfirmed;
  advance.handoverVoucherId = voucher?.id || null;
  advance.status = 'Disbursed';
  advance.disbursementDate = now;
  advance.approvedBy = advance.approvedBy || actorName;
  await advance.save({ transaction });

  const EmployeeAdvanceCashEvent = require('../models/EmployeeAdvanceCashEvent');
  const event = await EmployeeAdvanceCashEvent.create({
    employeeAdvanceId: advance.id,
    employeeId: advance.employeeId,
    stage: 'handed_over',
    amount,
    paymentMode: advance.paymentMode,
    actorName,
    occurredAt: now,
    handedOverToEmployeeId: toId,
    ackRef: advance.handoverAckRef,
    ackConfirmed: advance.handoverAckConfirmed,
    note: advance.handoverNote || `Handed over to ${employee?.name || 'employee'}`,
    receiptNumber: advance.cashReceiptNumber,
    voucherId: voucher?.id || null,
  }, { transaction });

  return { advance, event, voucher };
}

function pendingHandoverWhere() {
  return { cashCustodyStatus: CUSTODY_PENDING };
}

module.exports = {
  HARD_CASH_MODES,
  CUSTODY_PENDING,
  CUSTODY_HANDED,
  isHardCashMode,
  normalizePaymentMode,
  canRecordCashReceived,
  canConfirmHandover,
  nextCustodyAfterReceipt,
  nextCustodyAfterHandover,
  receiptPostingSpec,
  handoverPostingSpec,
  receiptNumberFor,
  recordCashReceived,
  confirmHandover,
  pendingHandoverWhere,
  cashAccounts,
};
