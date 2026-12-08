// server/utils/dhakaTime.js
// Day / month boundaries in the office time zone (Asia/Dhaka, UTC+6, no DST).
// DATE columns are stored in UTC, so "today" in Dhaka is 18:00 UTC of the day
// before until 17:59:59 UTC today.
const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';
const OFFSET = process.env.APP_TZ_OFFSET || '+06:00';

const isDateStr = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });

// "HH:MM" (24h) right now in the office time zone.
const nowHHMM = () => new Date().toLocaleTimeString('en-GB', {
  timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false,
});

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// [start, end) of one office day as real Date objects.
function dayBounds(dateStr) {
  const start = new Date(`${dateStr}T00:00:00${OFFSET}`);
  const end = new Date(`${addDays(dateStr, 1)}T00:00:00${OFFSET}`);
  return { start, end };
}

// From the 1st of the month of dateStr to the end of dateStr.
function monthToDateBounds(dateStr) {
  const first = `${dateStr.slice(0, 7)}-01`;
  return { start: new Date(`${first}T00:00:00${OFFSET}`), end: dayBounds(dateStr).end, first };
}

// "10:05 AM" style time in the office zone.
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-US', {
  timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: true,
}) : '');

const fmtDateLong = (dateStr) => new Date(`${dateStr}T12:00:00Z`).toLocaleDateString('en-GB', {
  weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
});

// Minutes after local midnight for a Date, in the office zone.
function minutesOfDay(d) {
  const [h, m] = new Date(d).toLocaleTimeString('en-GB', {
    timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false,
  }).split(':').map(Number);
  return (h % 24) * 60 + m;
}

const hhmmToMinutes = (s, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
};

module.exports = {
  TIMEZONE, OFFSET, isDateStr, todayStr, nowHHMM, addDays, dayBounds, monthToDateBounds,
  fmtTime, fmtDateLong, minutesOfDay, hhmmToMinutes,
};
