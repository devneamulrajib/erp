// Builds the 7:00 PM Asia/Dhaka admin report: attendance, today's approvals,
// money received / handed over, and exception highlights.
const { Op } = require('sequelize');
const T = require('./dhakaTime');
const { hrsLabel } = require('./workingHours');
const { CUSTODY_PENDING } = require('./cashHandover');
const { loadSettings, whatsappShareUrl } = require('./appSettings');
const { bdNumber } = require('./moneyReceiptPdf');

const tk = (v) => `Tk ${bdNumber(v)}`;
const num = (v) => Number(v) || 0;
const HIGH_VALUE = Number(process.env.DAILY_REPORT_HIGH_VALUE || 50000);

function ageHours(from, now = new Date()) {
  if (!from) return 0;
  return (now.getTime() - new Date(from).getTime()) / 36e5;
}

function isSameDhakaDay(value, dateStr) {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10) === dateStr;
  return d.toLocaleDateString('en-CA', { timeZone: T.TIMEZONE }) === dateStr;
}

async function todaysApprovals(dateStr) {
  const { listApprovals } = require('../routes/approvals');
  const { extraApprovals } = require('./adminLive');
  const { start, end } = T.dayBounds(dateStr);
  const [all, extra] = await Promise.all([
    listApprovals({ status: 'all' }).catch(() => []),
    extraApprovals().catch(() => []),
  ]);
  const pending = [
    ...all.filter((i) => i.status === 'pending'),
    ...extra.filter((i) => i.requestType !== 'PaySlip'),
  ];
  const decided = all.filter((i) => {
    if (i.status !== 'approved' && i.status !== 'rejected') return false;
    return isSameDhakaDay(i.decidedAt || i.updatedAt || i.date, dateStr)
      || (i.decidedAt && new Date(i.decidedAt) >= start && new Date(i.decidedAt) < end);
  });

  // Employee advances decided today (Approved / Disbursed / Rejected).
  try {
    const { EmployeeAdvance, Employee } = require('../models/associations');
    const rows = await EmployeeAdvance.findAll({
      where: {
        status: { [Op.in]: ['Approved', 'Disbursed', 'Rejected', 'Completed'] },
        updatedAt: { [Op.gte]: start, [Op.lt]: end },
      },
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
    });
    rows.forEach((r) => {
      const status = r.status === 'Rejected' ? 'rejected' : 'approved';
      if (decided.some((d) => d.requestType === 'EmployeeAdvance' && d.id === r.id)) return;
      decided.push({
        id: r.id,
        requestType: 'EmployeeAdvance',
        typeLabel: r.type || 'Advance / Loan',
        reference: `ADV-${r.id}`,
        title: `${r.type || 'Advance'}: ${r.employee?.name || 'Employee'}`,
        category: 'HRM',
        amount: num(r.amount),
        requestedBy: r.employee?.name || 'Employee',
        approvedBy: r.approvedBy || 'Admin',
        date: r.updatedAt,
        decidedAt: r.updatedAt,
        status,
      });
    });
  } catch (err) {
    console.error('Daily report advances:', err.message);
  }

  const approved = decided.filter((i) => i.status === 'approved');
  const rejected = decided.filter((i) => i.status === 'rejected');
  return {
    pending,
    approved,
    rejected,
    decided,
    approvedCount: approved.length,
    rejectedCount: rejected.length,
    approvedAmount: approved.reduce((s, i) => s + num(i.amount), 0),
    pendingCount: pending.length,
    pendingAmount: pending.reduce((s, i) => s + num(i.amount), 0),
    overdue: pending.filter((i) => ageHours(i.createdAt || i.date) > 24),
  };
}

async function cashCustodyFor(dateStr) {
  const { start, end } = T.dayBounds(dateStr);
  const received = [];
  const handed = [];
  const pending = [];
  try {
    const EmployeeAdvanceCashEvent = require('../models/EmployeeAdvanceCashEvent');
    const { EmployeeAdvance, Employee } = require('../models/associations');
    const events = await EmployeeAdvanceCashEvent.findAll({
      where: { occurredAt: { [Op.gte]: start, [Op.lt]: end } },
      order: [['occurredAt', 'ASC']],
    });
    const ids = [...new Set(events.map((e) => e.employeeId))];
    const emps = ids.length ? await Employee.findAll({ where: { id: ids }, attributes: ['id', 'name', 'code'] }) : [];
    const name = Object.fromEntries(emps.map((e) => [e.id, e.name]));
    events.forEach((e) => {
      const row = {
        id: e.id,
        advanceId: e.employeeAdvanceId,
        employeeId: e.employeeId,
        employeeName: name[e.employeeId] || 'Employee',
        amount: num(e.amount),
        actorName: e.actorName,
        occurredAt: e.occurredAt,
        receiptNumber: e.receiptNumber,
        paymentMode: e.paymentMode,
      };
      if (e.stage === 'received') received.push(row);
      if (e.stage === 'handed_over') handed.push(row);
    });
    const held = await EmployeeAdvance.findAll({
      where: { cashCustodyStatus: CUSTODY_PENDING },
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
    });
    held.forEach((a) => pending.push({
      id: a.id,
      employeeName: a.employee?.name || 'Employee',
      amount: num(a.cashReceivedAmount || a.amount),
      receivedBy: a.cashReceivedBy,
      receivedAt: a.cashReceivedAt,
      type: a.type,
    }));
  } catch (err) {
    console.error('Daily report cash custody:', err.message);
  }
  return {
    received,
    handed,
    pending,
    receivedTotal: received.reduce((s, r) => s + r.amount, 0),
    handedTotal: handed.reduce((s, r) => s + r.amount, 0),
    pendingTotal: pending.reduce((s, r) => s + r.amount, 0),
  };
}

function buildExceptions({ attendance, approvals, cash, money }) {
  const flags = [];
  (cash.pending || []).forEach((p) => {
    flags.push({
      code: 'pending_handover',
      severity: 'high',
      text: `Cash for ${p.employeeName} (${tk(p.amount)}) is received but not yet handed over`,
    });
  });
  (attendance.rows || []).filter((r) => r.missingCheckout).forEach((r) => {
    flags.push({
      code: 'missing_checkout',
      severity: 'medium',
      text: `${r.name} is still checked in with no check-out (${hrsLabel(r.workedMinutes)} so far)`,
    });
  });
  (approvals.overdue || []).forEach((i) => {
    flags.push({
      code: 'overdue_approval',
      severity: 'medium',
      text: `${i.typeLabel || i.requestType} ${i.reference || i.title} has been waiting more than 24 hours`,
    });
  });
  (approvals.approved || []).filter((i) => num(i.amount) >= HIGH_VALUE).forEach((i) => {
    flags.push({
      code: 'high_approval',
      severity: 'high',
      text: `High-value approval today: ${i.title || i.reference} ${tk(i.amount)}`,
    });
  });
  if (num(money?.today?.out) >= HIGH_VALUE) {
    flags.push({
      code: 'high_outflow',
      severity: 'high',
      text: `Unusually high cash outflow today: ${tk(money.today.out)}`,
    });
  }
  return flags;
}

function formatWhatsAppText(report) {
  const a = report.attendance.summary;
  const lines = [];
  lines.push('*Trikon ERP — Daily Admin Report*');
  lines.push(`${T.fmtDateLong(report.date)} · 7:00 PM Asia/Dhaka`);
  lines.push('');
  lines.push('*1. Attendance & working hours*');
  lines.push(`Present ${a.present}/${a.totalEmployees} · Absent ${a.absent} · Late ${a.late} · Leave ${a.leave}`);
  lines.push(`Avg hours ${hrsLabel(a.avgWorkedMinutes)} · Total ${hrsLabel(a.totalWorkedMinutes)}`);
  (report.attendance.rows || []).forEach((r) => {
    const inn = T.fmtTime(r.checkInAt) || '—';
    const out = T.fmtTime(r.checkOutAt) || (r.missingCheckout ? 'Missing Check-out' : '—');
    const hours = r.workedMinutes ? hrsLabel(r.workedMinutes) : '—';
    lines.push(`- ${r.name}: ${r.reportStatus || r.status} · In ${inn} · Out ${out} · ${hours}${r.liveElapsed ? ' (live)' : ''}`);
  });
  lines.push('');
  lines.push('*2. Admin approvals today*');
  lines.push(`Approved ${report.approvals.approvedCount} (${tk(report.approvals.approvedAmount)}) · Rejected ${report.approvals.rejectedCount}`);
  (report.approvals.approved || []).slice(0, 25).forEach((i) => {
    lines.push(`- Approved · ${i.typeLabel || i.requestType} · ${i.title || i.reference} · ${tk(i.amount)} · ${i.approvedBy || i.requestedBy || ''} · ${T.fmtTime(i.decidedAt || i.date)}`);
  });
  (report.approvals.rejected || []).slice(0, 15).forEach((i) => {
    lines.push(`- Rejected · ${i.typeLabel || i.requestType} · ${i.title || i.reference} · ${tk(i.amount)}`);
  });
  if (!report.approvals.approvedCount && !report.approvals.rejectedCount) lines.push('- None decided today');
  lines.push('');
  lines.push('*3. Money received & handed over*');
  lines.push(`Hard cash received: ${tk(report.cash.receivedTotal)} (${report.cash.received.length})`);
  report.cash.received.forEach((r) => lines.push(`- Received ${r.employeeName}: ${tk(r.amount)} by ${r.actorName || 'Admin'}`));
  lines.push(`Hard cash handed over: ${tk(report.cash.handedTotal)} (${report.cash.handed.length})`);
  report.cash.handed.forEach((r) => lines.push(`- Handed over ${r.employeeName}: ${tk(r.amount)} by ${r.actorName || 'Admin'}`));
  if (report.cash.pending.length) {
    lines.push(`Pending handover still held: ${tk(report.cash.pendingTotal)}`);
    report.cash.pending.forEach((p) => lines.push(`- HOLDING ${p.employeeName}: ${tk(p.amount)}`));
  }
  lines.push(`Money in ${tk(report.money.today.in)} · Out ${tk(report.money.today.out)} · Net ${tk(report.money.today.net)}`);
  lines.push('');
  lines.push('*4. Exception & risk highlights*');
  if (!report.exceptions.length) lines.push('- No exceptions flagged');
  report.exceptions.forEach((f) => lines.push(`- ${f.text}`));
  return lines.join('\n');
}

function summaryLine(report) {
  const a = report.attendance.summary;
  return `Present ${a.present}/${a.totalEmployees}, late ${a.late}; approved ${report.approvals.approvedCount}; `
    + `cash in ${tk(report.money.today.in)}, out ${tk(report.money.today.out)}; `
    + `pending handover ${report.cash.pending.length}; exceptions ${report.exceptions.length}`;
}

async function buildDailyAdminReport(dateStr) {
  const { buildSnapshot } = require('./adminLive');
  const date = T.isDateStr(dateStr) ? dateStr : T.todayStr();
  const snapshot = await buildSnapshot(date, { withMoneyRows: false });
  const [approvals, cash, settings] = await Promise.all([
    todaysApprovals(date),
    cashCustodyFor(date),
    loadSettings().catch(() => ({ adminWhatsappNumber: '' })),
  ]);
  const attendance = {
    rows: (snapshot.attendance?.rows || []).map((r) => ({
      ...r,
      reportStatus: r.reportStatus || (r.status === 'Leave' ? 'On Leave' : r.late ? 'Late' : r.status === 'Absent' ? 'Absent' : 'Present'),
      missingCheckout: r.missingCheckout || (!!r.checkInAt && !r.checkOutAt),
      liveElapsed: !!r.checkInAt && !r.checkOutAt,
    })),
    summary: snapshot.attendance?.summary || {},
  };
  const report = {
    date,
    timezone: T.TIMEZONE,
    generatedAt: new Date(),
    attendance,
    approvals,
    cash,
    money: snapshot.money,
    expenses: snapshot.expenses,
  };
  report.exceptions = buildExceptions({
    attendance, approvals, cash, money: snapshot.money,
  });
  report.text = formatWhatsAppText(report);
  report.summaryLine = summaryLine(report);
  report.whatsappShareUrl = whatsappShareUrl(settings.adminWhatsappNumber, report.text);
  return report;
}

async function archiveDailyAdminReport(report, { trigger = 'manual', delivery = null } = {}) {
  const DailyAdminReport = require('../models/DailyAdminReport');
  const payload = {
    reportDate: report.date,
    formattedText: report.text,
    summaryLine: report.summaryLine,
    structuredJson: JSON.stringify({
      attendance: report.attendance,
      approvals: {
        approved: report.approvals.approved,
        rejected: report.approvals.rejected,
        approvedCount: report.approvals.approvedCount,
        approvedAmount: report.approvals.approvedAmount,
        rejectedCount: report.approvals.rejectedCount,
        pendingCount: report.approvals.pendingCount,
      },
      cash: report.cash,
      money: report.money,
      exceptions: report.exceptions,
    }),
    whatsappShareUrl: report.whatsappShareUrl,
    deliveryResult: delivery ? JSON.stringify(delivery) : null,
    generatedAt: new Date(),
    trigger,
  };
  const existing = await DailyAdminReport.findOne({ where: { reportDate: report.date } });
  if (existing) {
    await existing.update(payload);
    return existing;
  }
  return DailyAdminReport.create(payload);
}

async function generateAndDispatchDailyAdminReport({ date, trigger = 'manual', force = false } = {}) {
  const { claimJob, finishJob } = require('./jobLock');
  const { dispatchWhatsApp } = require('./whatsappGateway');
  const { notifyAdmin } = require('./notify');
  const runKey = T.isDateStr(date) ? date : T.todayStr();
  const settings = await loadSettings();
  if (!force && trigger === 'schedule' && settings.dailyReportEnabled === false) {
    return { skipped: 'Daily report is disabled in Settings' };
  }
  const lock = trigger === 'schedule' || trigger === 'cron' || trigger === 'catchup'
    ? await claimJob('daily-admin-report', runKey, trigger, { force })
    : { id: null };
  if (!lock) return { skipped: `already sent for ${runKey}` };
  try {
    const report = await buildDailyAdminReport(runKey);
    const delivery = await dispatchWhatsApp({ settings, text: report.text, report });
    const archived = await archiveDailyAdminReport(report, { trigger, delivery });
    await notifyAdmin(
      'DailyReport',
      `Daily admin report for ${runKey} is ready. ${report.summaryLine}`,
      'DailyAdminReport',
      archived.id,
    ).catch(() => {});
    const result = {
      date: runKey,
      archivedId: archived.id,
      summaryLine: report.summaryLine,
      whatsapp: delivery,
      shareUrl: report.whatsappShareUrl || delivery.shareUrl,
      text: report.text,
    };
    if (lock.id) await finishJob(lock, 'done', result);
    return result;
  } catch (err) {
    if (lock.id) await finishJob(lock, 'failed', { error: err.message });
    throw err;
  }
}

module.exports = {
  HIGH_VALUE,
  ageHours,
  isSameDhakaDay,
  todaysApprovals,
  cashCustodyFor,
  buildExceptions,
  formatWhatsAppText,
  summaryLine,
  buildDailyAdminReport,
  archiveDailyAdminReport,
  generateAndDispatchDailyAdminReport,
};
