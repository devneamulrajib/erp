import api from './axios';

export const getProjects = () => api.get('/projects');
export const getProjectDeletePreview = (id) => api.get(`/projects/${id}/delete-preview`);
export const deleteProject = (id, { force } = {}) =>
  api.delete(`/projects/${id}`, { params: force ? { force: true } : {} });

export const getProjectsTrackingSummary = (params) => api.get('/projects/tracking/summary', { params });
export const getProjectOverview = (id, params) => api.get(`/projects/${id}/overview`, { params });
export const getProjectSettlement = (id) => api.get(`/projects/${id}/settlement`);
export const saveProjectProfitShare = (id, data) => api.put(`/projects/${id}/settlement/profit-share`, data);
export const payProjectInvestor = (id, data) => api.post(`/projects/${id}/settlement/pay`, data);
export const closeProject = (id) => api.post(`/projects/${id}/close`);
export const getProjectMilestones = (id) => api.get(`/projects/${id}/milestones`);
export const markProjectWorkFinished = (id, data) => api.post(`/projects/${id}/work-finished`, data);
export const reopenProjectWork = (id) => api.post(`/projects/${id}/work-reopen`);
export const markProjectSellingFinished = (id, data) => api.post(`/projects/${id}/selling-finished`, data);
export const reopenProjectSelling = (id) => api.post(`/projects/${id}/selling-reopen`);
export const downloadProjectCloseoutReport = (id, format, params) =>
  api.get(`/projects/${id}/closeout-report.${format}`, { params, responseType: 'blob' });
