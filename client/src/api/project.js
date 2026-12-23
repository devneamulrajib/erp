import api from './axios';

export const getProjects = () => api.get('/projects');
export const getProjectDeletePreview = (id) => api.get(`/projects/${id}/delete-preview`);
export const deleteProject = (id, { force } = {}) =>
  api.delete(`/projects/${id}`, { params: force ? { force: true } : {} });

export const getProjectsTrackingSummary = (params) => api.get('/projects/tracking/summary', { params });
export const getProjectOverview = (id, params) => api.get(`/projects/${id}/overview`, { params });
