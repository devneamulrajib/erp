import api from './axios';

export async function getSiteManagers(params = {}) {
  const res = await api.get('/site-managers', { params });
  return res.data;
}

export async function getSiteManagerLookups() {
  const res = await api.get('/site-managers/lookups');
  return res.data;
}

export async function createSiteManager(formData) {
  const res = await api.post('/site-managers', formData);
  return res.data;
}

export async function updateSiteManager(id, formData) {
  const res = await api.put(`/site-managers/${id}`, formData);
  return res.data;
}

export async function setSiteManagerStatus(id, status) {
  const res = await api.patch(`/site-managers/${id}/status`, { status });
  return res.data;
}
