// Admin Live Control Center API (server/routes/adminLive.js) — same calls as
// client/src/api/adminLive.js on the web, so approvals follow the same rules.
import api from './axios';

export const getLiveSnapshot = (date) => api.get('/admin-live/snapshot', { params: { date } }).then((r) => r.data);
export const getReportPreview = (date) => api.get('/admin-live/daily-report/preview', { params: { date } }).then((r) => r.data);
export const sendDailyReport = (date) => api.post('/admin-live/daily-report/send', { date }).then((r) => r.data);
export const getBackups = () => api.get('/admin-live/backups').then((r) => r.data);
export const startBackup = () => api.post('/admin-live/backups').then((r) => r.data);
export const registerPushToken = (body) => api.post('/admin-live/push-token', body).then((r) => r.data);
export const unregisterPushToken = (token) => api.delete('/admin-live/push-token', { data: { token } }).then((r) => r.data);
export const sendTestPush = (urgent) => api.post('/admin-live/push-test', { urgent }).then((r) => r.data);
export const getStaffNotifications = () => api.get('/notifications').then((r) => r.data);
export const markStaffNotificationsRead = () => api.patch('/notifications/read-all').then((r) => r.data);

const CENTER_TYPES = ['OfficeExpense', 'Expense', 'PaymentVoucher', 'ReceiptVoucher', 'JournalVoucher', 'ContraVoucher', 'MonthlyBudget', 'Sale'];

export function quickActions(item) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return { approve: true, reject: true };
  if (t === 'FundRequisition') return { approve: true, reject: true, amount: true };
  if (t === 'LeaveRequest' || t === 'AttendanceCorrection') return { approve: true, reject: true };
  if (t === 'EmployeeAdvance') return { approve: false, reject: true };
  return { approve: false, reject: false };
}

export async function approveItem(item, { note, amount } = {}) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return api.post('/approvals/action', { requestType: t, id: item.id, action: 'approved', remarks: note || undefined });
  if (t === 'FundRequisition') return api.post(`/fund-requisitions/${item.id}/approve`, { approvedAmount: Number(amount ?? item.amount), note: note || '' });
  if (t === 'LeaveRequest') return api.post(`/employee/leave-requests/${item.id}/approve`, { adminNote: note || '' });
  if (t === 'AttendanceCorrection') return api.patch(`/attendance-corrections/${item.id}/approve`, { adminNote: note || '' });
  throw new Error('Open this request in the full ERP to approve it.');
}

export async function rejectItem(item, reason) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return api.post('/approvals/action', { requestType: t, id: item.id, action: 'rejected', remarks: reason });
  if (t === 'FundRequisition') return api.post(`/fund-requisitions/${item.id}/reject`, { reason });
  if (t === 'LeaveRequest') return api.post(`/employee/leave-requests/${item.id}/reject`, { adminNote: reason });
  if (t === 'AttendanceCorrection') return api.patch(`/attendance-corrections/${item.id}/reject`, { adminNote: reason });
  if (t === 'EmployeeAdvance') return api.post(`/employee/advances/${item.id}/reject`, { reason });
  throw new Error('Open this request in the full ERP to reject it.');
}
