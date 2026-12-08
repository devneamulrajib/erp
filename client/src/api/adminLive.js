// client/src/api/adminLive.js
// Admin Live Control Center (server/routes/adminLive.js) + the quick approve /
// reject calls of each module's own approval endpoint.
import api from './axios';

export const getLiveSnapshot = (date) => api.get('/admin-live/snapshot', { params: { date } }).then((r) => r.data);
export const getReportStatus = () => api.get('/admin-live/daily-report/status').then((r) => r.data);
export const getReportPreview = (date) => api.get('/admin-live/daily-report/preview', { params: { date } }).then((r) => r.data);
export const sendDailyReport = (date, channels) => api.post('/admin-live/daily-report/send', { date, channels }).then((r) => r.data);
export const downloadReportPdf = (date) => api.get('/admin-live/daily-report/pdf', { params: { date }, responseType: 'blob' }).then((r) => r.data);
export const getBackups = () => api.get('/admin-live/backups').then((r) => r.data);
export const startBackup = () => api.post('/admin-live/backups').then((r) => r.data);
export const downloadBackup = (name) => api.get(`/admin-live/backups/${encodeURIComponent(name)}/download`, { responseType: 'blob' }).then((r) => r.data);
export const sendTestPush = (urgent) => api.post('/admin-live/push-test', { urgent }).then((r) => r.data);

// Types the Approval Center endpoint handles directly.
const CENTER_TYPES = ['OfficeExpense', 'Expense', 'PaymentVoucher', 'ReceiptVoucher', 'JournalVoucher', 'ContraVoucher', 'MonthlyBudget', 'Sale'];

// What the live page can do inline for each request type.
export function quickActions(item) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return { approve: true, reject: true };
  if (t === 'FundRequisition') return { approve: true, reject: true, amount: true };
  if (t === 'LeaveRequest' || t === 'AttendanceCorrection') return { approve: true, reject: true };
  if (t === 'LunchCredit') return { approve: true, reject: true }; // missed lunch: pay cash / add to salary
  if (t === 'EmployeeAdvance') return { approve: false, reject: true }; // disbursing needs accounts: open HRM
  return { approve: false, reject: false }; // e.g. salary: paid from Payroll
}

// Same endpoints (and rules) as each module's own screen.
export async function approveItem(item, { note, amount } = {}) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return api.post('/approvals/action', { requestType: t, id: item.id, action: 'approved', remarks: note || undefined });
  if (t === 'FundRequisition') return api.post(`/fund-requisitions/${item.id}/approve`, { approvedAmount: Number(amount ?? item.amount), note: note || '' });
  if (t === 'LeaveRequest') return api.post(`/employee/leave-requests/${item.id}/approve`, { adminNote: note || '' });
  if (t === 'AttendanceCorrection') return api.patch(`/attendance-corrections/${item.id}/approve`, { adminNote: note || '' });
  // Missed lunch: paid the way the employee asked (cash now, or this month's salary)
  if (t === 'LunchCredit') return api.post('/lunch/credits/settle', { ids: [item.id], method: item.details?.method === 'Salary' ? 'Salary' : 'Cash', note: note || '' });
  throw new Error('Open this request in its own screen to approve it.');
}

export async function rejectItem(item, reason) {
  const t = item.requestType;
  if (CENTER_TYPES.includes(t)) return api.post('/approvals/action', { requestType: t, id: item.id, action: 'rejected', remarks: reason });
  if (t === 'FundRequisition') return api.post(`/fund-requisitions/${item.id}/reject`, { reason });
  if (t === 'LeaveRequest') return api.post(`/employee/leave-requests/${item.id}/reject`, { adminNote: reason });
  if (t === 'AttendanceCorrection') return api.patch(`/attendance-corrections/${item.id}/reject`, { adminNote: reason });
  if (t === 'LunchCredit') return api.post(`/lunch/credits/${item.id}/decline`, { note: reason });
  if (t === 'EmployeeAdvance') return api.post(`/employee/advances/${item.id}/reject`, { reason });
  throw new Error('Open this request in its own screen to reject it.');
}
