const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeCallmebotPhone,
  chunkCallmebotText,
  interpretCallmebotResponse,
  sendViaCallmebot,
  CALLMEBOT_MAX_CHARS,
} = require('./whatsappGateway');
const { validateSettings, maskSecrets, publicSettings } = require('./appSettings');

describe('CallMeBot WhatsApp delivery', () => {
  it('normalises phone numbers to digits with country code', () => {
    assert.equal(normalizeCallmebotPhone('+880 1711-000000'), '8801711000000');
    assert.equal(normalizeCallmebotPhone('(880) 1711 000000'), '8801711000000');
    assert.equal(normalizeCallmebotPhone('01711000000'), '8801711000000');
    assert.equal(normalizeCallmebotPhone('+34 644 66 32 62'), '34644663262');
  });

  it('keeps a short report as a single unlabelled chunk', () => {
    const text = 'Daily Admin Report\nAttendance: 2 present';
    assert.deepEqual(chunkCallmebotText(text), [text]);
  });

  it('splits long reports on newline boundaries and labels each part', () => {
    const lines = Array.from({ length: 80 }, (_, i) => `Line ${String(i + 1).padStart(2, '0')}: ${'x'.repeat(40)}`);
    const text = lines.join('\n');
    assert.ok(text.length > CALLMEBOT_MAX_CHARS);
    const chunks = chunkCallmebotText(text);
    assert.ok(chunks.length > 1);
    chunks.forEach((chunk, i) => {
      assert.ok(chunk.length <= CALLMEBOT_MAX_CHARS, `chunk ${i + 1} is ${chunk.length} chars`);
      assert.match(chunk, new RegExp(`^\\(${i + 1}/${chunks.length}\\)\\n`));
    });
    const rebuilt = chunks.map((chunk) => chunk.replace(/^\(\d+\/\d+\)\n/, '')).join('\n');
    assert.equal(rebuilt, text);
  });

  it('treats a CallMeBot queued response as success', () => {
    const parsed = interpretCallmebotResponse(
      200,
      '<p>Message to: +8801711000000<p>Text to send: hello<p><b>Message queued.</b> You will receive it in a few seconds.',
    );
    assert.equal(parsed.ok, true);
    assert.match(parsed.message, /Message queued/i);
  });

  it('treats CallMeBot error text as a failed delivery even on HTTP 200', () => {
    const invalid = interpretCallmebotResponse(200, 'ERROR: APIKey is invalid. Please create a new one.');
    assert.equal(invalid.ok, false);
    assert.match(invalid.message, /APIKey is invalid/i);

    const unregistered = interpretCallmebotResponse(200, 'Phone number is not registered. Please talk to the bot first.');
    assert.equal(unregistered.ok, false);
    assert.match(unregistered.message, /not registered/i);
  });

  it('sends each chunk to CallMeBot and surfaces a body error', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      if (calls.length === 1) {
        return {
          status: 200,
          text: async () => '<b>Message queued.</b> You will receive it in a few seconds.',
        };
      }
      return {
        status: 200,
        text: async () => 'ERROR: APIKey is invalid',
      };
    };
    const longText = Array.from({ length: 60 }, (_, i) => `Report line ${i + 1} ${'y'.repeat(50)}`).join('\n');
    await assert.rejects(
      () => sendViaCallmebot({
        settings: { adminWhatsappNumber: '+880 1711-000000', callmebotApiKey: 'abc123' },
        text: longText,
        fetchImpl,
        delayMs: 0,
      }),
      /APIKey is invalid/,
    );
    assert.ok(calls.length >= 2);
    assert.match(calls[0], /phone=8801711000000/);
    assert.match(calls[0], /apikey=abc123/);
    assert.ok(!calls[0].includes('+880'));
  });

  it('accepts callmebot as a delivery mode and masks the stored API key', () => {
    const checked = validateSettings({ whatsappDeliveryMode: 'callmebot', callmebotApiKey: 'secret-key' });
    assert.equal(checked.settings.whatsappDeliveryMode, 'callmebot');
    const masked = publicSettings({ ...checked.settings, callmebotApiKey: 'secret-key' });
    assert.equal(masked.hasCallmebotApiKey, true);
    assert.equal(masked.callmebotApiKeySet, true);
    assert.match(masked.callmebotApiKey, /••••/);
    assert.equal(maskSecrets({ callmebotApiKey: '' }).hasCallmebotApiKey, false);
  });
});
