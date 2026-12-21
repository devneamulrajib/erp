// Sends the daily report through Meta Cloud API, Twilio, CallMeBot, or a custom webhook.
// Missing credentials fall back to archive + wa.me share link (never throws).
const { digitsOnly, whatsappShareUrl } = require('./appSettings');

const CALLMEBOT_MAX_CHARS = 1400;
const CALLMEBOT_TEST_MESSAGE = 'Trikon ERP test: your daily 7:00 PM WhatsApp report is connected.';
const CALLMEBOT_SUCCESS_RE = /message queued|you will receive it/i;
const CALLMEBOT_ERROR_RE = /apikey is invalid|api key is invalid|not registered|phone(?: number)? is not|invalid phone|missing (?:phone|apikey|text|parameter)|you need to|error/i;

async function postJson(url, { headers = {}, body }) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || json?.message || `HTTP ${res.status}`);
  return json;
}

function normalizeCallmebotPhone(number) {
  return digitsOnly(number);
}

function stripHtml(text) {
  return String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function interpretCallmebotResponse(status, bodyText) {
  const plain = stripHtml(bodyText);
  const httpOk = Number(status) >= 200 && Number(status) < 300;
  if (CALLMEBOT_SUCCESS_RE.test(plain) && httpOk) {
    return { ok: true, message: plain || 'Message queued' };
  }
  if (!httpOk) {
    return { ok: false, message: plain || `CallMeBot HTTP ${status}` };
  }
  if (CALLMEBOT_ERROR_RE.test(plain)) {
    return { ok: false, message: plain };
  }
  if (!plain) return { ok: true, message: 'CallMeBot accepted the request' };
  return { ok: true, message: plain };
}

function splitLongLine(line, maxLen) {
  const pieces = [];
  let rest = String(line || '');
  while (rest.length > maxLen) {
    pieces.push(rest.slice(0, maxLen));
    rest = rest.slice(maxLen);
  }
  if (rest) pieces.push(rest);
  return pieces.length ? pieces : [''];
}

function chunkCallmebotText(text, maxLen = CALLMEBOT_MAX_CHARS) {
  const raw = String(text || '');
  const limit = Math.max(32, Number(maxLen) || CALLMEBOT_MAX_CHARS);
  if (raw.length <= limit) return [raw];

  const headerReserve = 10; // "(99/99)\n"
  const bodyMax = Math.max(16, limit - headerReserve);
  const bodies = [];
  let current = '';

  const pushCurrent = () => {
    if (current) {
      bodies.push(current);
      current = '';
    }
  };

  raw.split('\n').forEach((line) => {
    const parts = line.length > bodyMax ? splitLongLine(line, bodyMax) : [line];
    parts.forEach((part) => {
      const candidate = current ? `${current}\n${part}` : part;
      if (candidate.length <= bodyMax) {
        current = candidate;
        return;
      }
      pushCurrent();
      current = part;
    });
  });
  pushCurrent();

  if (bodies.length <= 1) return [raw.slice(0, limit)];
  return bodies.map((body, i) => `(${i + 1}/${bodies.length})\n${body}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendViaMeta({ settings, text }) {
  const token = settings.whatsappApiToken || process.env.WHATSAPP_TOKEN;
  const phoneId = settings.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  const to = digitsOnly(settings.adminWhatsappNumber || process.env.ADMIN_WHATSAPP_TO);
  if (!token || !phoneId || to.length < 10) {
    return { skipped: 'Meta WhatsApp credentials or admin number missing' };
  }
  const version = process.env.WHATSAPP_API_VERSION || 'v21.0';
  await postJson(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
    headers: { Authorization: `Bearer ${token}` },
    body: {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { preview_url: false, body: String(text).slice(0, 4000) },
    },
  });
  return { ok: true, channel: 'meta' };
}

async function sendViaTwilio({ settings, text }) {
  const sid = settings.twilioAccountSid;
  const token = settings.twilioAuthToken;
  const from = settings.twilioFrom;
  const to = digitsOnly(settings.adminWhatsappNumber);
  if (!sid || !token || !from || to.length < 10) {
    return { skipped: 'Twilio credentials or admin number missing' };
  }
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const body = new URLSearchParams({
    From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
    To: `whatsapp:+${to}`,
    Body: String(text).slice(0, 1600),
  });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Twilio HTTP ${res.status}`);
  return { ok: true, channel: 'twilio', sid: json.sid };
}

async function sendViaWebhook({ settings, text, report }) {
  const url = String(settings.whatsappApiUrl || '').trim();
  if (!url) return { skipped: 'Webhook URL missing' };
  const headers = {};
  if (settings.whatsappApiToken) headers.Authorization = `Bearer ${settings.whatsappApiToken}`;
  await postJson(url, {
    headers,
    body: {
      to: settings.adminWhatsappNumber,
      text,
      date: report?.date,
      summaryLine: report?.summaryLine,
    },
  });
  return { ok: true, channel: 'webhook' };
}

async function sendViaCallmebot({
  settings, text, fetchImpl = fetch, delayMs = 1200,
} = {}) {
  const phone = normalizeCallmebotPhone(settings.adminWhatsappNumber);
  const apiKey = String(settings.callmebotApiKey || '').trim();
  if (phone.length < 10 || !apiKey) {
    return { skipped: 'CallMeBot API key or admin WhatsApp number missing' };
  }

  const chunks = chunkCallmebotText(text);
  const replies = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(chunks[i])}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, { method: 'GET' });
    const bodyText = await res.text();
    const parsed = interpretCallmebotResponse(res.status, bodyText);
    replies.push({ part: i + 1, status: res.status, message: parsed.message });
    if (!parsed.ok) {
      throw new Error(parsed.message || `CallMeBot HTTP ${res.status}`);
    }
    if (i < chunks.length - 1 && delayMs > 0) await sleep(delayMs);
  }
  return {
    ok: true,
    channel: 'callmebot',
    parts: chunks.length,
    message: replies[replies.length - 1]?.message || 'Message queued',
    replies,
  };
}

async function dispatchWhatsApp({ settings, text, report }) {
  const shareUrl = whatsappShareUrl(settings.adminWhatsappNumber, text);
  const mode = String(settings.whatsappDeliveryMode || 'none').toLowerCase();
  try {
    if (mode === 'meta') return { ...(await sendViaMeta({ settings, text })), shareUrl };
    if (mode === 'twilio') return { ...(await sendViaTwilio({ settings, text })), shareUrl };
    if (mode === 'webhook') return { ...(await sendViaWebhook({ settings, text, report })), shareUrl };
    if (mode === 'callmebot') return { ...(await sendViaCallmebot({ settings, text })), shareUrl };
    // Fall back to the existing .env Cloud API helper when Settings has no mode.
    const legacy = require('./whatsapp');
    if (legacy.isWhatsAppConfigured()) {
      const r = await legacy.sendWhatsAppReport({
        text, summaryLine: report?.summaryLine, dateLabel: report?.date,
      });
      return { ok: true, channel: 'env-meta', result: r, shareUrl };
    }
    return { skipped: 'No WhatsApp API configured; use the share link', shareUrl };
  } catch (err) {
    return { ok: false, error: err.message, shareUrl };
  }
}

module.exports = {
  dispatchWhatsApp,
  sendViaMeta,
  sendViaTwilio,
  sendViaWebhook,
  sendViaCallmebot,
  normalizeCallmebotPhone,
  chunkCallmebotText,
  interpretCallmebotResponse,
  CALLMEBOT_MAX_CHARS,
  CALLMEBOT_TEST_MESSAGE,
};
