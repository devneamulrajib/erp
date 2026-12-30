import portalApi from './portalAxios';

export async function getSiteManagerDashboard() {
  const res = await portalApi.get('/site-manager/dashboard');
  return res.data;
}

export async function getSiteManagerOrders() {
  const res = await portalApi.get('/site-manager/orders');
  return res.data;
}

export async function getSiteManagerOrder(id) {
  const res = await portalApi.get(`/site-manager/orders/${id}`);
  return res.data;
}

export async function getSiteManagerReceipts() {
  const res = await portalApi.get('/site-manager/receipts');
  return res.data;
}

export async function getSiteManagerReceipt(id) {
  const res = await portalApi.get(`/site-manager/receipts/${id}`);
  return res.data;
}

export async function createSiteManagerReceipt(formData) {
  const res = await portalApi.post('/site-manager/receipts', formData);
  return res.data;
}
