import api from './axios';

export async function getOfficePortalRequests(params) {
  const res = await api.get('/portal-requests', { params });
  return res.data;
}

export async function updateOfficePortalRequest(id, payload) {
  const res = await api.patch(`/portal-requests/${id}`, payload);
  return res.data;
}
