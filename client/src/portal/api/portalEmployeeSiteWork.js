import portalApi from './portalAxios';

export async function getSiteWorkLookups() {
  const res = await portalApi.get('/employee/site-work/projects');
  return res.data;
}

export async function getEmployeeMaterialRequisitions() {
  const res = await portalApi.get('/employee/site-work/material-requisitions');
  return res.data;
}
export async function createEmployeeMaterialRequisition(payload) {
  const res = await portalApi.post('/employee/site-work/material-requisitions', payload);
  return res.data;
}

export async function getEmployeeServiceRequisitions() {
  const res = await portalApi.get('/employee/site-work/service-requisitions');
  return res.data;
}
export async function createEmployeeServiceRequisition(payload) {
  const res = await portalApi.post('/employee/site-work/service-requisitions', payload);
  return res.data;
}

export async function getEmployeeFundRequisitions() {
  const res = await portalApi.get('/employee/site-work/fund-requisitions');
  return res.data;
}
export async function createEmployeeFundRequisition(payload) {
  const res = await portalApi.post('/employee/site-work/fund-requisitions', payload);
  return res.data;
}

export async function getEmployeeSiteExpenses() {
  const res = await portalApi.get('/employee/site-work/site-expenses');
  return res.data;
}
export async function createEmployeeSiteExpense(payload) {
  const res = await portalApi.post('/employee/site-work/site-expenses', payload);
  return res.data;
}
