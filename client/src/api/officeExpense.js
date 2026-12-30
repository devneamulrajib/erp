// client/src/api/officeExpense.js
import api from './axios';

const noCache = {
  headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
};

export async function getOfficeExpenses(params = {}, config = {}) {
  const res = await api.get('/office-expenses', {
    params: { ...params, _: Date.now() },
    headers: noCache.headers,
    signal: config.signal,
  });
  return res.data;
}

export async function getOfficeExpense(id) {
  const res = await api.get(`/office-expenses/${id}`);
  return res.data;
}

export async function getNextOfficeExpenseCode() {
  const res = await api.get('/office-expenses/next-code');
  return res.data.code;
}

// params: { budgetCategory, date, excludeId? }
// Returns { hasBudget, categoryName, year, month, allocated, spent, remaining, budgetStatus }
export async function getOfficeExpenseBudgetStatus(params = {}) {
  const res = await api.get('/office-expenses/budget-status', { params });
  return res.data;
}

// params: { date } (YYYY-MM-DD, defaults to today on the server)
// Returns { today: { total, count }, month: { total }, pending: { total, count }, autoApproveAdmin }
export async function getOfficeExpenseSummary(params = {}, config = {}) {
  const res = await api.get('/office-expenses/summary', {
    params: { ...params, _: Date.now() },
    headers: noCache.headers,
    signal: config.signal,
  });
  return res.data;
}

export async function createOfficeExpense({ attachmentFile, ...fields }) {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v ?? ''));
  if (attachmentFile) fd.append('attachment', attachmentFile);
  const res = await api.post('/office-expenses', fd);
  return res.data;
}

export async function updateOfficeExpense(id, { attachmentFile, ...fields }) {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v ?? ''));
  if (attachmentFile) fd.append('attachment', attachmentFile);
  const res = await api.put(`/office-expenses/${id}`, fd);
  return res.data;
}

export async function updateOfficeExpenseStatus(id, status) {
  const res = await api.patch(`/office-expenses/${id}/status`, { status });
  return res.data;
}

export async function deleteOfficeExpense(id) {
  const res = await api.delete(`/office-expenses/${id}`);
  return res.data;
}

export async function getOfficeExpenseReport(year) {
  const res = await api.get('/office-expenses/report', { params: { year } });
  return res.data;
}