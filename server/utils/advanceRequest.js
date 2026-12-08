// Shared rules for an advance / loan request (admin HRM and the employee portal).
// The applies-from year must include the current year. The old dropdown only
// offered "next month's year" and the year after it, so in December a request
// for November of the same year could not be saved.
const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';

function dhakaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

function todayStr(date = new Date()) {
  const { year, month, day } = dhakaParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function nextMonth(date = new Date()) {
  const { year, month } = dhakaParts(date);
  if (month === 12) return { year: year + 1, month: 1 };
  return { year, month: month + 1 };
}

// The form lists currentYear-1 .. currentYear+2. The server accepts one extra
// year on each side so a clock sitting on New Year still saves.
function yearWindow(date = new Date()) {
  const { year } = dhakaParts(date);
  return { min: year - 2, max: year + 3, current: year };
}

function resolveTargetPeriod(targetMonth, targetYear, date = new Date()) {
  const blank = (v) => v === undefined || v === null || v === '';
  if (blank(targetMonth) || blank(targetYear)) return nextMonth(date);
  const tMonth = Number(targetMonth);
  const tYear = Number(targetYear);
  if (!Number.isInteger(tMonth) || tMonth < 1 || tMonth > 12) {
    return { error: 'Applies-from month must be between 1 and 12' };
  }
  const { min, max } = yearWindow(date);
  if (!Number.isInteger(tYear) || tYear < min || tYear > max) {
    return { error: `Applies-from year must be between ${min} and ${max}` };
  }
  return { month: tMonth, year: tYear };
}

// Date the advance was requested or given. Blank means today (Asia/Dhaka).
function resolveRequestDate(value, date = new Date()) {
  const today = todayStr(date);
  if (value === undefined || value === null || value === '') return today;
  const s = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) {
    return { error: 'Request date is not a valid date' };
  }
  if (s > today) return { error: 'Request date cannot be in the future' };
  const earliest = `${yearWindow(date).current - 5}-01-01`;
  if (s < earliest) return { error: 'Request date is too far in the past' };
  return s;
}

module.exports = {
  todayStr, nextMonth, yearWindow, resolveTargetPeriod, resolveRequestDate,
};
