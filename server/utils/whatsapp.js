// server/utils/whatsapp.js
//
// WhatsApp Cloud API (Meta Graph API) with plain fetch, no npm package.
// .env:
//   WHATSAPP_TOKEN            permanent access token (System User token)
//   WHATSAPP_PHONE_NUMBER_ID  the sender number's Phone number ID
//   ADMIN_WHATSAPP_TO         who gets the report, e.g. 8801XXXXXXXXX (comma-separated for many)
//   WHATSAPP_TEMPLATE_NAME    optional approved template (needed to message someone who has
//                             not written to the number in the last 24 hours)
//   WHATSAPP_TEMPLATE_LANG    template language code (default en)
//   WHATSAPP_API_VERSION      default v21.0
// If WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID / ADMIN_WHATSAPP_TO are missing, sending is skipped.
const apiBase = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v21.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;

const isWhatsAppConfigured = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.ADMIN_WHATSAPP_TO);

// "01711-000000" -> "8801711000000" (Bangladesh numbers), others: digits only.
function normalizeNumber(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('01')) d = `88${d}`;
  return d;
}
const recipients = () => String(process.env.ADMIN_WHATSAPP_TO || '').split(',').map(normalizeNumber).filter((d) => d.length >= 10);

async function graphPost(path, payload) {
  const res = await fetch(`${apiBase()}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `WhatsApp HTTP ${res.status}`);
  return json;
}

// Uploads a file (Buffer) and returns its media id.
async function uploadMedia(buffer, filename, mime) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mime);
  form.append('file', new Blob([buffer], { type: mime }), filename);
  const res = await fetch(`${apiBase()}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.id) throw new Error(json?.error?.message || `WhatsApp media HTTP ${res.status}`);
  return json.id;
}

// Template parameters may not contain new lines, tabs or 4+ spaces.
const oneLine = (s) => String(s || '').replace(/[\r\n\t]+/g, ' | ').replace(/ {4,}/g, ' ').slice(0, 1000);

// Sends the daily report: template (if configured) or plain text, plus the PDF
// as a document when given. Returns one result per recipient. Never throws.
async function sendWhatsAppReport({ text, summaryLine, dateLabel, pdf, pdfName }) {
  if (!isWhatsAppConfigured()) return [{ skipped: 'WhatsApp is not set up (WHATSAPP_* / ADMIN_WHATSAPP_TO missing)' }];
  const results = [];
  let mediaId = null;
  if (pdf && process.env.WHATSAPP_SEND_PDF !== 'false') {
    try {
      mediaId = await uploadMedia(pdf, pdfName || 'daily-report.pdf', 'application/pdf');
    } catch (err) {
      results.push({ pdfUpload: 'failed', error: err.message });
    }
  }
  for (const to of recipients()) {
    try {
      if (process.env.WHATSAPP_TEMPLATE_NAME) {
        await graphPost('/messages', {
          messaging_product: 'whatsapp', to, type: 'template',
          template: {
            name: process.env.WHATSAPP_TEMPLATE_NAME,
            language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
            components: [{
              type: 'body',
              parameters: [{ type: 'text', text: oneLine(dateLabel) }, { type: 'text', text: oneLine(summaryLine) }],
            }],
          },
        });
      } else {
        await graphPost('/messages', {
          messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: String(text).slice(0, 4000) },
        });
      }
      if (mediaId) {
        await graphPost('/messages', {
          messaging_product: 'whatsapp', to, type: 'document',
          document: { id: mediaId, filename: pdfName || 'daily-report.pdf', caption: `Daily report ${dateLabel}` },
        });
      }
      results.push({ to: `${to.slice(0, 5)}****${to.slice(-2)}`, ok: true });
    } catch (err) {
      results.push({ to: `${to.slice(0, 5)}****${to.slice(-2)}`, ok: false, error: err.message });
    }
  }
  return results;
}

module.exports = { isWhatsAppConfigured, sendWhatsAppReport, normalizeNumber };
