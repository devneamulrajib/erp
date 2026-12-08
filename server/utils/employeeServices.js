// server/utils/employeeServices.js
// Shared rules for the office-supply and lunch self-service features
// (used by the employee portal routes and the admin routes).
const { Op } = require('sequelize');
const { getEmployeeServiceModels, findLunchSettingRow, isMissingTable } = require('../models/EmployeeServices');

/* ---------- Dates (keep in sync with portalEmployee.js) ---------- */
const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';
const WEEKLY_OFF_DAYS = [5]; // 0=Sun … 5=Fri, 6=Sat

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
const nowHHMM = () => new Date().toLocaleTimeString('en-GB', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false });
const parseDay = (s) => new Date(`${s}T00:00:00Z`);
const fmtDay = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => fmtDay(new Date(parseDay(s).getTime() + n * 86400000));
const isWeeklyOff = (s) => WEEKLY_OFF_DAYS.includes(parseDay(s).getUTCDay());
const isValidDateStr = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDay(s).getTime());
const isValidTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/* ---------- Office supplies ---------- */
// Quick-pick list shown to employees. "Other" items are typed in freely.
const SUPPLY_CATALOG = [
  { name: 'Tissue box', unit: 'box' },
  { name: 'Pen', unit: 'pcs' },
  { name: 'Pencil', unit: 'pcs' },
  { name: 'Notebook', unit: 'pcs' },
  { name: 'A4 paper', unit: 'ream' },
  { name: 'File folder', unit: 'pcs' },
  { name: 'Stapler', unit: 'pcs' },
  { name: 'Stapler pins', unit: 'box' },
  { name: 'Marker', unit: 'pcs' },
  { name: 'Highlighter', unit: 'pcs' },
  { name: 'Sticky notes', unit: 'pad' },
  { name: 'Eraser', unit: 'pcs' },
  { name: 'Glue stick', unit: 'pcs' },
  { name: 'Envelope', unit: 'pcs' },
];
const SUPPLY_STATUSES = ['Pending', 'Approved', 'Delivered', 'Rejected', 'Cancelled'];
// Allowed admin moves: from -> [to]
const SUPPLY_TRANSITIONS = {
  Pending: ['Approved', 'Rejected', 'Delivered'],
  Approved: ['Delivered', 'Rejected'],
};

function safeItems(text) {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// Cleans the posted item list. Returns { items } or { error }.
function cleanSupplyItems(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'Add at least one item.' };
  if (raw.length > 20) return { error: 'You can request up to 20 items at a time.' };
  const items = [];
  for (const r of raw) {
    const name = String(r?.name || '').trim().slice(0, 80);
    const qty = Number(r?.qty);
    const unit = String(r?.unit || 'pcs').trim().slice(0, 20) || 'pcs';
    if (!name) return { error: 'Every item needs a name.' };
    if (!Number.isInteger(qty) || qty < 1 || qty > 999) return { error: `Quantity for "${name}" must be between 1 and 999.` };
    items.push({ name, qty, unit });
  }
  return { items };
}

const supplyJson = (row, employee) => ({
  ...row.toJSON(),
  items: safeItems(row.items),
  ...(employee !== undefined ? { employee } : {}),
});

/* ---------- Lunch ---------- */
const DEFAULT_LUNCH_SETTINGS = {
  enabled: true, cutoffTime: '10:30', defaultAttending: true, lunchRate: 0, lunchChargeFrom: null,
  monthlyFee: 0, monthlyFeeFrom: null, missedLunchAmount: 120,
};

async function getLunchSettings() {
  const row = await findLunchSettingRow();
  // Everyone is counted as eating every day unless they (or admin) say No.
  return { ...DEFAULT_LUNCH_SETTINGS, ...(row ? row.toJSON() : {}), defaultAttending: true };
}

// Office week order for the weekly menu: Saturday first, Friday (weekly off) last.
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayOfWeek = (s) => parseDay(s).getUTCDay();

// { [dayOfWeek]: row } — empty when the weekly table is not there yet.
async function getWeeklyMenus() {
  const { LunchWeeklyMenu } = getEmployeeServiceModels();
  try {
    const rows = await LunchWeeklyMenu.findAll();
    return Object.fromEntries(rows.map((r) => [r.dayOfWeek, r]));
  } catch (err) {
    if (isMissingTable(err)) return {};
    throw err;
  }
}

const menuItems = (text) => String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

// Today's answer is locked once the Dhaka clock passes the cut-off.
function isLocked(date, settings) {
  const today = todayStr();
  if (date < today) return true;
  if (date === today && nowHHMM() >= (settings.cutoffTime || DEFAULT_LUNCH_SETTINGS.cutoffTime)) return true;
  return false;
}

// Next `count` working days starting today (weekly off days skipped).
function workingDaysFrom(start, count) {
  const out = [];
  let d = start;
  for (let guard = 0; out.length < count && guard < count * 3; guard += 1) {
    if (!isWeeklyOff(d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

// Menu per date between from..to: a date's own menu (changed for that day) wins,
// otherwise the weekly menu of that weekday. Weekly off days get no weekly menu.
// Each value: { date, items, note, noLunch, updatedBy, source: 'date' | 'weekly' }
async function menusBetween(from, to) {
  const { LunchMenu } = getEmployeeServiceModels();
  const [rows, weekly] = await Promise.all([
    LunchMenu.findAll({ where: { date: { [Op.between]: [from, to] } } }),
    getWeeklyMenus(),
  ]);
  const out = {};
  for (let d = from, guard = 0; d <= to && guard < 400; d = addDays(d, 1), guard += 1) {
    const w = weekly[dayOfWeek(d)];
    if (w && !isWeeklyOff(d) && (menuItems(w.items).length || w.noLunch)) {
      out[d] = { date: d, items: w.items, note: w.note, noLunch: !!w.noLunch, updatedBy: w.updatedBy, source: 'weekly' };
    }
  }
  rows.forEach((r) => {
    out[r.date] = { date: r.date, items: r.items, note: r.note, noLunch: !!r.noLunch, updatedBy: r.updatedBy, source: 'date' };
  });
  return out;
}

module.exports = {
  TIMEZONE, WEEKLY_OFF_DAYS, todayStr, nowHHMM, parseDay, fmtDay, addDays, isWeeklyOff, isValidDateStr, isValidTime,
  SUPPLY_CATALOG, SUPPLY_STATUSES, SUPPLY_TRANSITIONS, safeItems, cleanSupplyItems, supplyJson,
  DEFAULT_LUNCH_SETTINGS, getLunchSettings, menuItems, isLocked, workingDaysFrom, menusBetween,
  WEEK_ORDER, DAY_NAMES, dayOfWeek, getWeeklyMenus,
};
