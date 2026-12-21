const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const DailyAdminReport = require('../models/DailyAdminReport');
const {
  buildDailyAdminReport, generateAndDispatchDailyAdminReport,
} = require('../utils/dailyAdminReport');
const { loadSettings, whatsappShareUrl } = require('../utils/appSettings');
const T = require('../utils/dhakaTime');

const parseRow = (row) => {
  const plain = row.get ? row.get({ plain: true }) : row;
  let structured = null;
  let delivery = null;
  try { structured = JSON.parse(plain.structuredJson || 'null'); } catch { structured = null; }
  try { delivery = JSON.parse(plain.deliveryResult || 'null'); } catch { delivery = plain.deliveryResult; }
  return { ...plain, structured, delivery };
};

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const rows = await DailyAdminReport.findAll({ order: [['reportDate', 'DESC']], limit: 90 });
    res.json(rows.map(parseRow));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/preview', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.query.date) ? req.query.date : T.todayStr();
    res.json(await buildDailyAdminReport(date));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/generate', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.body?.date) ? req.body.date : T.todayStr();
    res.json(await generateAndDispatchDailyAdminReport({ date, trigger: 'manual', force: true }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:date', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.params.date) ? req.params.date : T.todayStr();
    const row = await DailyAdminReport.findOne({ where: { reportDate: date } });
    if (row) return res.json(parseRow(row));
    const live = await buildDailyAdminReport(date);
    const settings = await loadSettings();
    res.json({
      reportDate: date,
      formattedText: live.text,
      summaryLine: live.summaryLine,
      structured: live,
      whatsappShareUrl: live.whatsappShareUrl || whatsappShareUrl(settings.adminWhatsappNumber, live.text),
      archived: false,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:date/resend', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.params.date) ? req.params.date : T.todayStr();
    res.json(await generateAndDispatchDailyAdminReport({ date, trigger: 'manual', force: true }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
