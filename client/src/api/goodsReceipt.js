import api from './axios';

export async function getGoodsReceipts(params = {}) {
  const res = await api.get('/goods-receipts', { params });
  return res.data;
}

export async function getGoodsReceipt(id) {
  const res = await api.get(`/goods-receipts/${id}`);
  return res.data;
}

export async function getGoodsReceiptDiscrepancies() {
  const res = await api.get('/goods-receipts/discrepancies');
  return res.data;
}

export async function approveGoodsReceipt(id) {
  const res = await api.post(`/goods-receipts/${id}/approve`);
  return res.data;
}

export async function rejectGoodsReceipt(id, reason) {
  const res = await api.post(`/goods-receipts/${id}/reject`, { reason });
  return res.data;
}

export async function getPoReceiptSummary(id) {
  const res = await api.get(`/goods-receipts/po/${id}/summary`);
  return res.data;
}
