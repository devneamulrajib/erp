// Sends the daily report through Meta Cloud API, Twilio, or a custom webhook.
// Missing credentials fall back to archive + wa.me share link (never throws).
const { digitsOnly, whatsappShareUrl } = require('./appSettings');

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

async function dispatchWhatsApp({ settings, text, report }) {
  const shareUrl = whatsappShareUrl(settings.adminWhatsappNumber, text);
  const mode = String(settings.whatsappDeliveryMode || 'none').toLowerCase();
  try {
    if (mode === 'meta') return { ...(await sendViaMeta({ settings, text })), shareUrl };
    if (mode === 'twilio') return { ...(await sendViaTwilio({ settings, text })), shareUrl };
    if (mode === 'webhook') return { ...(await sendViaWebhook({ settings, text, report })), shareUrl };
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

module.exports = { dispatchWhatsApp, sendViaMeta, sendViaTwilio, sendViaWebhook };
