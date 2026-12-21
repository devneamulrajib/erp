import portalApi from './portalAxios';

export async function getPortalProperties() {
  const res = await portalApi.get('/properties');
  return res.data;
}
