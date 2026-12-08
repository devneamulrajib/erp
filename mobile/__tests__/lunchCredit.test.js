/* global jest, test, expect */
// Missed lunch claims in the admin app: approve = pay the way the employee asked.
import api from '../src/api/axios';
import { quickActions, approveItem, rejectItem } from '../src/api/adminLive';

jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) }));
jest.mock('expo-file-system', () => ({ File: function File() {}, Paths: { cache: '/tmp' } }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn() }));

const calls = [];
api.defaults.adapter = async (config) => {
  calls.push({ method: config.method, url: config.url, data: config.data ? JSON.parse(config.data) : null });
  return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
};

test('missed lunch claim can be approved / declined from the app', async () => {
  const item = { requestType: 'LunchCredit', id: 9, amount: 120, details: { method: 'Salary' } };
  expect(quickActions(item)).toEqual({ approve: true, reject: true });
  await approveItem(item, { note: '' });
  expect(calls[0].url).toBe('/lunch/credits/settle');
  expect(calls[0].data).toMatchObject({ ids: [9], method: 'Salary' });
  await approveItem({ ...item, details: { method: 'Cash' } });
  expect(calls[1].data.method).toBe('Cash');
  await rejectItem(item, 'already given');
  expect(calls[2].url).toBe('/lunch/credits/9/decline');
});
