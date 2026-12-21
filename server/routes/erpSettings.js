const router = require('express').Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const { loadSettings, saveSettings, publicSettings } = require('../utils/appSettings');
const {
  buildDailyAdminReport, generateAndDispatchDailyAdminReport,
} = require('../utils/dailyAdminReport');
const T = require('../utils/dhakaTime');

router.get('/daily-report', auth, requireAdmin, async (req, res) => {
  try {
    res.json(publicSettings(await loadSettings()));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/daily-report', auth, requireAdmin, async (req, res) => {
  try {
    const saved = await saveSettings(req.body || {});
    res.json(publicSettings(saved));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/daily-report/preview', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.query.date) ? req.query.date : T.todayStr();
    const report = await buildDailyAdminReport(date);
    res.json({
      date: report.date,
      text: report.text,
      summaryLine: report.summaryLine,
      whatsappShareUrl: report.whatsappShareUrl,
      attendance: report.attendance,
      approvals: {
        approved: report.approvals.approved,
        rejected: report.approvals.rejected,
        approvedCount: report.approvals.approvedCount,
        approvedAmount: report.approvals.approvedAmount,
        rejectedCount: report.approvals.rejectedCount,
      },
      cash: report.cash,
      money: report.money,
      exceptions: report.exceptions,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/daily-report/send', auth, requireAdmin, async (req, res) => {
  try {
    const date = T.isDateStr(req.body?.date) ? req.body.date : T.todayStr();
    const result = await generateAndDispatchDailyAdminReport({ date, trigger: 'manual', force: true });
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
