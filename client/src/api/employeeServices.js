import api from './axios';

/* ---------- Office supply requests (HRM > Office Supplies) ---------- */
export async function getOfficeSupplyRequests(params) {
  const res = await api.get('/office-supplies', { params });
  return res.data;
}

// status: Approved | Rejected | Delivered
export async function updateOfficeSupplyStatus(id, status, adminNote = '') {
  const res = await api.patch(`/office-supplies/${id}/status`, { status, adminNote });
  return res.data;
}

export function officeSupplyPdfName(id) {
  return `Office-Supply-OS-${String(id).padStart(4, '0')}.pdf`;
}

export async function getOfficeSupplyPdfBlob(id) {
  const res = await api.get(`/office-supplies/${id}/pdf`, { responseType: 'blob' });
  return res.data;
}

export async function downloadOfficeSupplyPdf(id) {
  const blob = await getOfficeSupplyPdfBlob(id);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', officeSupplyPdfName(id));
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/* ---------- Lunch (HRM > Lunch Menu) ---------- */
export async function getLunchWeek(from, days = 7) {
  const res = await api.get('/lunch/week', { params: { from, days } });
  return res.data;
}

export async function saveLunchMenu(date, { items, note, noLunch }) {
  const res = await api.put(`/lunch/menus/${date}`, { items, note, noLunch });
  return res.data;
}

export async function clearLunchMenu(date) {
  const res = await api.delete(`/lunch/menus/${date}`);
  return res.data;
}

export async function getLunchSettings() {
  const res = await api.get('/lunch/settings');
  return res.data;
}

export async function saveLunchSettings(payload) {
  const res = await api.put('/lunch/settings', payload);
  return res.data;
}

export async function getLunchHeadcount(date) {
  const res = await api.get('/lunch/headcount', { params: { date } });
  return res.data;
}

/* ---------- Lunch: weekly menu (Saturday … Friday) ---------- */
export async function getWeeklyLunchMenu() {
  const res = await api.get('/lunch/weekly');
  return res.data;
}

export async function saveWeeklyLunchMenu(dayOfWeek, { items, note, noLunch }) {
  const res = await api.put(`/lunch/weekly/${dayOfWeek}`, { items, note, noLunch });
  return res.data;
}

/* ---------- Lunch: missed lunch credits ---------- */
export async function getLunchCredits(params) {
  const res = await api.get('/lunch/credits', { params });
  return res.data;
}

// { date, employeeIds, reason, amount }
export async function issueLunchCredits(payload) {
  const res = await api.post('/lunch/credits', payload);
  return res.data;
}

// { ids, method: 'Cash' | 'Salary', year, month, note }
export async function settleLunchCredits(payload) {
  const res = await api.post('/lunch/credits/settle', payload);
  return res.data;
}

export async function declineLunchCredit(id, note = '') {
  const res = await api.post(`/lunch/credits/${id}/decline`, { note });
  return res.data;
}

export async function cancelLunchCredit(id) {
  const res = await api.delete(`/lunch/credits/${id}`);
  return res.data;
}

/* ---------- Lunch: admin Yes / No for one employee on one day ---------- */
export async function setLunchAttendanceAdmin(date, employeeId, attending) {
  const res = await api.put('/lunch/attendance', { date, employeeId, attending });
  return res.data;
}

/* ---------- Lunch bill (monthly lunch charge allocation) ---------- */
export async function getLunchBill(year, month) {
  const res = await api.get('/lunch/bill', { params: { year, month } });
  return res.data;
}

// items: [{ employeeId, amount }]
export async function allocateLunchBill(year, month, items) {
  const res = await api.post('/lunch/bill/allocate', { year, month, items });
  return res.data;
}

export async function excludeLunchBill(year, month, employeeIds) {
  const res = await api.post('/lunch/bill/exclude', { year, month, employeeIds });
  return res.data;
}

export async function resetLunchBill(year, month, employeeIds) {
  const res = await api.post('/lunch/bill/reset', { year, month, employeeIds });
  return res.data;
}

export async function addMissedLunchToSalary(year, month, employeeIds) {
  const res = await api.post('/lunch/bill/missed', { year, month, employeeIds });
  return res.data;
}
