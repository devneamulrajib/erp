import api from './axios';

export async function previewPaySlips(year, month, employeeId) {
  const res = await api.get('/payslip/preview', {
    params: { year, month, ...(employeeId ? { employeeId } : {}) },
  });
  return res.data;
}
export async function getYearGrid(year) {
  const res = await api.get('/payslip/year-grid', { params: { year } });
  return res.data;
}
export async function generatePaySlips(year, month, employeeIds) {
  const res = await api.post('/payslip/generate', {
    year, month, ...(employeeIds && employeeIds.length ? { employeeIds } : {}),
  });
  return res.data;
}
export async function getPaySlips(params) {
  const res = await api.get('/payslip', { params });
  return res.data;
}
export async function getPaySlip(id) {
  const res = await api.get(`/payslip/${id}`);
  return res.data;
}
export async function payPaySlip(id, data) {
  const res = await api.post(`/payslip/${id}/pay`, data);
  return res.data;
}
// Re-send the paid payslip PDF to the employee's email.
export async function emailPaySlip(id) {
  const res = await api.post(`/payslip/${id}/email`);
  return res.data;
}
export async function unpayPaySlip(id) {
  const res = await api.post(`/payslip/${id}/unpay`);
  return res.data;
}
export async function markSalariesPaid(items) {
  const res = await api.post('/payslip/mark-paid', { items });
  return res.data;
}
export async function unmarkSalaryPaid(id) {
  const res = await api.post(`/payslip/${id}/unmark`);
  return res.data;
}
export async function deletePaySlip(id) {
  const res = await api.delete(`/payslip/${id}`);
  return res.data;
}

export async function addSalaryDeduction(data) {
  const res = await api.post('/payslip/deductions', data);
  return res.data;
}
export async function getSalaryDeductions(params) {
  const res = await api.get('/payslip/deductions', { params });
  return res.data;
}
export async function deleteSalaryDeduction(id) {
  const res = await api.delete(`/payslip/deductions/${id}`);
  return res.data;
}

// Standing (recurring) deductions — e.g. a ৳1000 Food Allowance applied
// to every employee, every month, until deactivated.
export async function getStandingDeductions() {
  const res = await api.get('/payslip/standing-deductions');
  return res.data;
}
export async function createStandingDeduction(data) {
  const res = await api.post('/payslip/standing-deductions', data);
  return res.data;
}
export async function toggleStandingDeduction(id) {
  const res = await api.patch(`/payslip/standing-deductions/${id}/toggle`);
  return res.data;
}
export async function deleteStandingDeduction(id) {
  const res = await api.delete(`/payslip/standing-deductions/${id}`);
  return res.data;
}

function triggerDownload(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function downloadPaySlipPdf(slip) {
  const res = await api.get(`/payslip/${slip.id}/pdf`, { responseType: 'blob' });
  triggerDownload(res.data, `Payslip-${slip.employee?.code || slip.employeeId}-${slip.month}-${slip.year}.pdf`);
}

export async function downloadPayrollReportPdf(params) {
  const res = await api.get('/payslip/report/pdf', { params, responseType: 'blob' });
  triggerDownload(res.data, `Payroll-Report-${params.year || 'all'}-${params.month || 'all'}.pdf`);
}
// Employee dues (advance / loan installments, bills, lunch) — cleared when salary is paid.
export async function getDuesOverview() {
  const res = await api.get('/payslip/dues/overview');
  return res.data;
}
export async function getEmployeeDues(employeeId) {
  const res = await api.get('/payslip/dues', { params: { employeeId } });
  return res.data;
}
export async function addEmployeeDue(data) {
  const res = await api.post('/payslip/dues', data);
  return res.data;
}
export async function getPaySlipDues(id) {
  const res = await api.get(`/payslip/${id}/dues`);
  return res.data;
}

// Payslip PDF as a blob (used to open it in a new tab for printing).
export async function getPaySlipPdfBlob(id) {
  const res = await api.get(`/payslip/${id}/pdf`, { responseType: 'blob' });
  return res.data;
}
