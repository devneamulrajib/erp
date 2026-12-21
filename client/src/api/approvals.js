// client/src/api/approvals.js
import axios from './axios';

export const getApprovalRequests = async (params = {}) => {
  // Uses /approvals so axios baseURL (/api) produces /api/approvals correctly
  const res = await axios.get('/approvals', { params });
  return res.data;
};

export const submitApprovalAction = async (payload) => {
  const res = await axios.post('/approvals/action', payload);
  return res.data;
};

export const getAccountantMetrics = async () => {
  const res = await axios.get('/approvals/accountant-metrics');
  return res.data;
};

export const getApprovalSummary = async () => {
  const res = await axios.get('/approvals/summary');
  return res.data;
};

export const getTodaysApprovals = async (date) => {
  const res = await axios.get('/approvals/today', { params: { date } });
  return res.data;
};

export const submitBulkApprovalAction = async (payload) => {
  const res = await axios.post('/approvals/bulk-action', payload);
  return res.data;
};