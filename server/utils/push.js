// server/utils/push.js
//
// Expo push notifications for the Trikon ERP app (no extra npm package: plain
// fetch to Expo's push API). Admin/superadmin devices get a loud, high-priority
// push for anything that needs approval; urgent ones use the "urgent" Android
// channel (alarm-style: max importance, long vibration, bypasses Do Not Disturb
// where the phone allows it). The channels themselves are created by the app.
const { Op } = require('sequelize');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const isExpoToken = (t) => /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(String(t || ''));

async function postChunk(messages) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  return Array.isArray(json.data) ? json.data : [];
}

// messages: [{ to, title, body, data, ... }]. Returns { sent, failed }.
async function sendExpoPush(messages) {
  const { PushToken } = require('../models/associations');
  const valid = messages.filter((m) => isExpoToken(m.to));
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      const tickets = await postChunk(chunk);
      const dead = [];
      tickets.forEach((t, idx) => {
        if (t.status === 'ok') sent += 1;
        else {
          failed += 1;
          if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[idx].to);
        }
      });
      if (dead.length) await PushToken.update({ active: false }, { where: { token: dead } }).catch(() => {});
    } catch (err) {
      failed += chunk.length;
      console.error('Expo push failed:', err.message);
    }
  }
  return { sent, failed };
}

async function adminTokens() {
  const { User, PushToken } = require('../models/associations');
  const admins = await User.findAll({
    where: { role: { [Op.in]: ['superadmin', 'admin'] }, isActive: { [Op.not]: false } },
    attributes: ['id'],
  });
  if (!admins.length) return [];
  const rows = await PushToken.findAll({ where: { userId: admins.map((a) => a.id), active: true }, attributes: ['token'] });
  return [...new Set(rows.map((r) => r.token))];
}

const TITLES = {
  FundRequisitionRequest: 'Fund requisition needs approval',
  OfficeExpenseRequest: 'Office expense needs approval',
  ExpenseRequest: 'Expense needs approval',
  JournalVoucherRequest: 'Journal voucher needs approval',
  ContraVoucherRequest: 'Contra voucher needs approval',
  PaymentVoucherRequest: 'Payment voucher needs approval',
  BudgetRequest: 'Budget request needs approval',
  EmployeeLeaveRequest: 'Leave request',
  EmployeeAdvanceRequest: 'Advance / loan request',
  AttendanceCorrectionRequest: 'Attendance correction request',
  DailyReport: 'Daily report',
  LandPaymentDue: 'Land payment due',
};
const isApprovalType = (type) => /Request$/.test(String(type || '')) || String(type || '').includes('Requisition');

// Push to every admin/superadmin device. Never throws.
async function pushToAdmins({ type, title, body, data = {}, urgent = false }) {
  try {
    if (process.env.PUSH_ENABLED === 'false') return { sent: 0, failed: 0, skipped: 'disabled' };
    const tokens = await adminTokens();
    if (!tokens.length) return { sent: 0, failed: 0, skipped: 'no admin devices registered' };
    const alarm = urgent || process.env.PUSH_ALARM_ALL === 'true';
    const channelId = alarm ? 'urgent' : (isApprovalType(type) ? 'approvals' : 'updates');
    const messages = tokens.map((to) => ({
      to,
      title: title || TITLES[type] || 'Trikon ERP',
      body: String(body || '').slice(0, 900),
      data: { ...data, type, screen: isApprovalType(type) ? 'AdminApprovals' : 'AdminLive' },
      sound: 'default',
      priority: 'high',
      channelId,
      ttl: 24 * 3600,
      ...(alarm ? { interruptionLevel: 'time-sensitive' } : {}),
    }));
    return await sendExpoPush(messages);
  } catch (err) {
    console.error('pushToAdmins failed:', err.message);
    return { sent: 0, failed: 0, error: err.message };
  }
}

module.exports = { sendExpoPush, pushToAdmins, isExpoToken, adminTokens };
