import api from './axios';

export const getDailyReportSettings = () => api.get('/settings/daily-report').then((r) => r.data);
export const saveDailyReportSettings = (payload) => api.put('/settings/daily-report', payload).then((r) => r.data);
export const previewDailyReport = (date) => api.get('/settings/daily-report/preview', { params: { date } }).then((r) => r.data);
export const sendDailyReportNow = (date) => api.post('/settings/daily-report/send', { date }).then((r) => r.data);
export const testWhatsAppDelivery = (payload) => api.post('/daily-admin-reports/test-whatsapp', payload || {}).then((r) => r.data);

export const listDailyAdminReports = () => api.get('/daily-admin-reports').then((r) => r.data);
export const getDailyAdminReport = (date) => api.get(`/daily-admin-reports/${date}`).then((r) => r.data);
export const generateDailyAdminReport = (date) => api.post('/daily-admin-reports/generate', { date }).then((r) => r.data);
export const resendDailyAdminReport = (date) => api.post(`/daily-admin-reports/${date}/resend`).then((r) => r.data);
