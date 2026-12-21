// Persist and read ERP settings used by the 7 PM report and WhatsApp delivery.
const DEFAULTS = {
  adminWhatsappNumber: '',
  dailyReportEnabled: true,
  dailyReportTime: '19:00',
  dailyReportTimezone: 'Asia/Dhaka',
  whatsappDeliveryMode: 'none', // none | meta | twilio | webhook | callmebot
  whatsappApiUrl: '',
  whatsappApiToken: '',
  whatsappPhoneNumberId: '',
  twilioAccountSid: '',
  twilioAuthToken: '',
  twilioFrom: '',
  callmebotApiKey: '',
};

const SECRET_KEYS = new Set(['whatsappApiToken', 'twilioAuthToken', 'callmebotApiKey']);
const BOOL_KEYS = new Set(['dailyReportEnabled']);
const MODES = new Set(['none', 'meta', 'twilio', 'webhook', 'callmebot']);

function digitsOnly(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('01')) d = `88${d}`;
  return d;
}

function normalizeWhatsappNumber(n) {
  const raw = String(n || '').trim();
  if (!raw) return '';
  const digits = digitsOnly(raw);
  if (digits.length < 10) return '';
  return `+${digits}`;
}

function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '').trim());
}

function parseStored(key, raw) {
  if (raw == null || raw === '') return DEFAULTS[key];
  if (BOOL_KEYS.has(key)) return raw === true || raw === 'true' || raw === '1';
  return String(raw);
}

function serializeValue(key, value) {
  if (BOOL_KEYS.has(key)) return value ? 'true' : 'false';
  if (value == null) return '';
  return String(value);
}

function validateSettings(input = {}) {
  const next = { ...DEFAULTS };
  if (input.adminWhatsappNumber !== undefined) {
    const n = normalizeWhatsappNumber(input.adminWhatsappNumber);
    if (String(input.adminWhatsappNumber || '').trim() && !n) {
      return { error: 'Admin WhatsApp number is not valid' };
    }
    next.adminWhatsappNumber = n;
  }
  if (input.dailyReportEnabled !== undefined) next.dailyReportEnabled = !!input.dailyReportEnabled;
  if (input.dailyReportTime !== undefined) {
    if (!isValidTime(input.dailyReportTime)) return { error: 'Report time must be HH:MM (24-hour)' };
    next.dailyReportTime = String(input.dailyReportTime).trim();
  }
  if (input.dailyReportTimezone !== undefined) {
    next.dailyReportTimezone = String(input.dailyReportTimezone || 'Asia/Dhaka').trim() || 'Asia/Dhaka';
  }
  if (input.whatsappDeliveryMode !== undefined) {
    const mode = String(input.whatsappDeliveryMode || 'none').trim().toLowerCase();
    if (!MODES.has(mode)) return { error: 'WhatsApp delivery mode must be none, meta, twilio, webhook, or callmebot' };
    next.whatsappDeliveryMode = mode;
  }
  ['whatsappApiUrl', 'whatsappPhoneNumberId', 'twilioAccountSid', 'twilioFrom'].forEach((k) => {
    if (input[k] !== undefined) next[k] = String(input[k] || '').trim();
  });
  ['whatsappApiToken', 'twilioAuthToken', 'callmebotApiKey'].forEach((k) => {
    if (input[k] !== undefined) next[k] = String(input[k] || '');
  });
  return { settings: next };
}

function maskSecrets(settings) {
  const out = { ...settings };
  SECRET_KEYS.forEach((k) => {
    const v = String(out[k] || '');
    out[`${k}Set`] = v.length > 0;
    out[k] = v ? `${v.slice(0, 3)}••••${v.slice(-2)}` : '';
  });
  out.hasCallmebotApiKey = !!out.callmebotApiKeySet;
  return out;
}

function whatsappShareUrl(number, text) {
  const digits = digitsOnly(number);
  if (digits.length < 10) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(text || '').slice(0, 3500))}`;
}

async function loadSettings() {
  const ErpSetting = require('../models/ErpSetting');
  const rows = await ErpSetting.findAll();
  const stored = { ...DEFAULTS };
  rows.forEach((row) => {
    if (Object.prototype.hasOwnProperty.call(DEFAULTS, row.key)) {
      stored[row.key] = parseStored(row.key, row.value);
    }
  });
  if (!stored.adminWhatsappNumber && process.env.ADMIN_WHATSAPP_TO) {
    stored.adminWhatsappNumber = normalizeWhatsappNumber(String(process.env.ADMIN_WHATSAPP_TO).split(',')[0]);
  }
  if (process.env.DAILY_REPORT_TIME && stored.dailyReportTime === DEFAULTS.dailyReportTime && !rows.some((r) => r.key === 'dailyReportTime')) {
    stored.dailyReportTime = process.env.DAILY_REPORT_TIME;
  }
  return stored;
}

async function saveSettings(input = {}) {
  const current = await loadSettings();
  const merged = { ...current };
  Object.keys(DEFAULTS).forEach((k) => {
    if (input[k] === undefined) return;
    if (SECRET_KEYS.has(k)) {
      const incoming = String(input[k] || '');
      // Blank or already-masked values keep the stored secret.
      if (!incoming.trim() || incoming.includes('••••')) return;
    }
    merged[k] = input[k];
  });
  const checked = validateSettings(merged);
  if (checked.error) {
    const err = new Error(checked.error);
    err.status = 400;
    throw err;
  }
  const ErpSetting = require('../models/ErpSetting');
  for (const key of Object.keys(DEFAULTS)) {
    const value = serializeValue(key, checked.settings[key]);
    const [row] = await ErpSetting.findOrCreate({ where: { key }, defaults: { value } });
    if (row.value !== value) {
      row.value = value;
      await row.save();
    }
  }
  return loadSettings();
}

function publicSettings(settings) {
  return maskSecrets({
    ...settings,
    whatsappShareBase: settings.adminWhatsappNumber ? `https://wa.me/${digitsOnly(settings.adminWhatsappNumber)}` : '',
  });
}

module.exports = {
  DEFAULTS,
  SECRET_KEYS,
  digitsOnly,
  normalizeWhatsappNumber,
  isValidTime,
  validateSettings,
  maskSecrets,
  whatsappShareUrl,
  loadSettings,
  saveSettings,
  publicSettings,
};
