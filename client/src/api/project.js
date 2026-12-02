import api from './axios';

export const getProjects = () => api.get('/projects');
export const deleteProject = (id) => api.delete(`/projects/${id}`);

export const getProjectsTrackingSummary = (params) => api.get('/projects/tracking/summary', { params });
export const getProjectOverview = (id, params) => api.get(`/projects/${id}/overview`, { params });
