// client/src/components/dashboard/periodUtils.js
// Date maths for the admin dashboard period picker (Daily / Weekly / Monthly /
// Custom). All dates are plain local calendar days; they are sent to the API
// as YYYY-MM-DD strings, never through toISOString (that shifts the day in
// Bangladesh time). Weeks run Saturday to Friday.

export const PERIOD_MODES = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
  { key: 'custom', label: 'Custom' },
];

const pad = (v) => String(v).padStart(2, '0');

export const toYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fromYmd(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export const startOfToday = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Saturday = 0 ... Friday = 6
const startOfWeek = (d) => addDays(d, -((d.getDay() + 1) % 7));

const sameDay = (a, b) => toYmd(a) === toYmd(b);

const fmt = (d, opts) => d.toLocaleDateString('en-GB', opts);

// Resolve a mode + anchor day (+ custom from/to) into a concrete range.
export function getPeriod(mode, anchor, custom) {
  const today = startOfToday();
  let from;
  let to;
  if (mode === 'day') {
    from = anchor;
    to = anchor;
  } else if (mode === 'week') {
    from = startOfWeek(anchor);
    to = addDays(from, 6);
  } else if (mode === 'custom' && custom?.from && custom?.to) {
    from = fromYmd(custom.from);
    to = fromYmd(custom.to);
  } else {
    from = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    to = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  }
  const days = Math.round((to - from) / 86400000) + 1;
  const isCurrent = mode !== 'custom' && from <= today && today <= to;
  const sameYear = from.getFullYear() === to.getFullYear();
  const dm = { day: 'numeric', month: 'short' };
  const dmy = { day: 'numeric', month: 'short', year: 'numeric' };

  let label;
  let short;
  if (mode === 'day') {
    label = fmt(from, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    short = sameDay(from, today) ? 'Today' : fmt(from, dmy);
  } else if (mode === 'month') {
    label = fmt(from, { month: 'long', year: 'numeric' });
    short = isCurrent ? 'This month' : fmt(from, { month: 'short', year: 'numeric' });
  } else {
    label = sameYear ? `${fmt(from, dm)} \u2013 ${fmt(to, dmy)}` : `${fmt(from, dmy)} \u2013 ${fmt(to, dmy)}`;
    short = mode === 'week' && isCurrent ? 'This week' : sameYear ? `${fmt(from, dm)} \u2013 ${fmt(to, dm)}` : label;
  }
  return { mode, from, to, days, fromYmd: toYmd(from), toYmd: toYmd(to), label, short, isCurrent };
}

// Move to the previous (-1) or next (+1) period of the same size.
export function shiftPeriod(period, dir) {
  const { mode, from, to, days } = period;
  if (mode === 'day') return { anchor: addDays(from, dir), custom: null };
  if (mode === 'week') return { anchor: addDays(from, 7 * dir), custom: null };
  if (mode === 'month') return { anchor: new Date(from.getFullYear(), from.getMonth() + dir, 1), custom: null };
  const nf = addDays(from, days * dir);
  return { anchor: nf, custom: { from: toYmd(nf), to: toYmd(addDays(to, days * dir)) } };
}

// Can we go forward? Not into a period that starts after today.
export function canGoNext(period) {
  const next = shiftPeriod(period, 1);
  const nextFrom = period.mode === 'custom' ? fromYmd(next.custom.from) : getPeriod(period.mode, next.anchor, next.custom).from;
  return nextFrom <= startOfToday();
}

// Quick ranges for the custom popover.
export function customPresets() {
  const today = startOfToday();
  const y = today.getFullYear();
  const q = Math.floor(today.getMonth() / 3) * 3;
  return [
    { key: '7', label: 'Last 7 days', from: toYmd(addDays(today, -6)), to: toYmd(today) },
    { key: '30', label: 'Last 30 days', from: toYmd(addDays(today, -29)), to: toYmd(today) },
    { key: 'q', label: 'This quarter', from: toYmd(new Date(y, q, 1)), to: toYmd(today) },
    { key: 'y', label: 'This year', from: toYmd(new Date(y, 0, 1)), to: toYmd(today) },
  ];
}
