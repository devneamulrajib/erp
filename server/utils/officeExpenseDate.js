// Office expense dates are calendar days in Asia/Dhaka (UTC+6, no DST).
// Store them at noon UTC so the same day is read back on a UTC server
// and in Bangladesh.

function dhakaTodayYmd(now = new Date()) {
  const shifted = new Date(now.getTime() + (6 * 60 * 60 * 1000));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmd(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(String(value || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const d = Number(m[3]);
  const noon = new Date(Date.UTC(y, month - 1, d, 12, 0, 0));
  if (
    noon.getUTCFullYear() !== y
    || noon.getUTCMonth() !== month - 1
    || noon.getUTCDate() !== d
  ) {
    return null;
  }
  return { y, month, d, noon };
}

function normalizeExpenseDate(value) {
  const raw = value == null ? '' : String(value).trim();
  const parts = parseYmd(raw || dhakaTodayYmd());
  if (!parts) {
    const err = new Error('Expense date must be a valid YYYY-MM-DD day.');
    err.status = 400;
    throw err;
  }
  return parts.noon;
}

function formatDhakaDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

module.exports = {
  dhakaTodayYmd,
  normalizeExpenseDate,
  formatDhakaDate,
};
