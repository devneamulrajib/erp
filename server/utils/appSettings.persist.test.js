// Settings persistence against MySQL when the local test database is available.
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

const dbReady = async () => {
  try {
    const sequelize = require('../config/db');
    await sequelize.authenticate();
    return true;
  } catch {
    return false;
  }
};

describe('settings persistence for WhatsApp and report config', () => {
  let ready = false;
  before(async () => {
    ready = await dbReady();
    if (!ready) return;
    const ErpSetting = require('../models/ErpSetting');
    await ErpSetting.sync();
  });

  it('saves and reloads the admin WhatsApp number and 19:00 report config', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available in this environment');
      return;
    }
    const { saveSettings, loadSettings } = require('./appSettings');
    await saveSettings({
      adminWhatsappNumber: '01711000000',
      dailyReportEnabled: true,
      dailyReportTime: '19:00',
      dailyReportTimezone: 'Asia/Dhaka',
      whatsappDeliveryMode: 'none',
    });
    const loaded = await loadSettings();
    assert.equal(loaded.adminWhatsappNumber, '+8801711000000');
    assert.equal(loaded.dailyReportTime, '19:00');
    assert.equal(loaded.dailyReportEnabled, true);
    assert.equal(loaded.dailyReportTimezone, 'Asia/Dhaka');
  });

  it('keeps a stored CallMeBot API key when the form submits a blank value', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available in this environment');
      return;
    }
    const { saveSettings, loadSettings, publicSettings } = require('./appSettings');
    await saveSettings({
      whatsappDeliveryMode: 'callmebot',
      adminWhatsappNumber: '01711000000',
      callmebotApiKey: 'cmb-secret-key',
    });
    await saveSettings({
      whatsappDeliveryMode: 'callmebot',
      callmebotApiKey: '',
    });
    const loaded = await loadSettings();
    assert.equal(loaded.callmebotApiKey, 'cmb-secret-key');
    const pub = publicSettings(loaded);
    assert.equal(pub.hasCallmebotApiKey, true);
    assert.match(pub.callmebotApiKey, /••••/);
  });
});
