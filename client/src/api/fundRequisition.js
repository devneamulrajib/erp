import api from './axios';

// params: from (user id), approveStatus, paymentState, projectId, dateFrom, dateTo
export async function getFundRequisitions(params = {}) {
  const res = await api.get('/fund-requisitions', { params });
  return res.data;
}

export async function getFundRequisition(id) {
  const res = await api.get(`/fund-requisitions/${id}`);
  return res.data;
}

export async function createFundRequisition(payload) {
  const res = await api.post('/fund-requisitions', payload);
  return res.data;
}

export async function updateFundRequisition(id, payload) {
  const res = await api.put(`/fund-requisitions/${id}`, payload);
  return res.data;
}

// payload: { approvedAmount, note }
export async function approveFundRequisition(id, payload) {
  const res = await api.post(`/fund-requisitions/${id}/approve`, payload);
  return res.data;
}

// payload: { reason }
export async function rejectFundRequisition(id, payload) {
  const res = await api.post(`/fund-requisitions/${id}/reject`, payload);
  return res.data;
}

// payload: { amount, method, date, reference, note, markDone }
export async function addFundRequisitionPayment(id, payload) {
  const res = await api.post(`/fund-requisitions/${id}/payments`, payload);
  return res.data;
}

// payload: { reason }
export async function cancelFundRequisition(id, payload) {
  const res = await api.post(`/fund-requisitions/${id}/cancel`, payload);
  return res.data;
}

export async function deleteFundRequisition(id) {
  const res = await api.delete(`/fund-requisitions/${id}`);
  return res.data;
}

// Attachments (bill / receipt photos, PDFs). files: File[]
export async function uploadFundRequisitionFiles(id, files) {
  const fd = new FormData();
  [...files].forEach((f) => fd.append('files', f));
  const res = await api.post(`/fund-requisitions/${id}/attachments`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function openFundRequisitionFile(id, file, { download = false } = {}) {
  const res = await api.get(`/fund-requisitions/${id}/attachments/${file.id}`, { responseType: 'blob' });
  const url = window.URL.createObjectURL(res.data);
  if (download) {
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', file.name || 'attachment');
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  } else {
    window.open(url, '_blank', 'noopener');
    setTimeout(() => window.URL.revokeObjectURL(url), 60000);
  }
}

export async function deleteFundRequisitionFile(id, fileId) {
  const res = await api.delete(`/fund-requisitions/${id}/attachments/${fileId}`);
  return res.data;
}
