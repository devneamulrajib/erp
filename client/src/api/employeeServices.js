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
