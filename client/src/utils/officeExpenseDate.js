// Office expense screens use the Asia/Dhaka calendar day, matching the server.
const DHAKA = 'Asia/Dhaka';

export function dhakaToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function dhakaDayKey(value) {
  if (!value) return '';
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function formatDhakaDate(value) {
  const key = dhakaDayKey(value);
  if (!key) return '—';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function dhakaMonthKey(value = new Date()) {
  const key = value instanceof Date ? dhakaDayKey(value.toISOString()) : dhakaDayKey(value);
  return key ? key.slice(0, 7) : '';
}

// Asia/Dhaka midnight as a UTC ISO string. Dhaka is UTC+6 with no DST.
export function dhakaMidnightIso(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day, -6, 0, 0)).toISOString();
}

export const DHAKA_TZ_OFFSET_MINUTES = -360;

export function isIgnorableLoadError(error) {
  if (!error) return true;
  if (error.code === 'ERR_CANCELED' || error.name === 'CanceledError' || error.name === 'AbortError') return true;
  if (error.response?.status === 401) return true;
  return false;
}
