// server/routes/adminLive.js
//
// Admin Live Control Center API (mounted at /api/admin-live).
//   GET  /snapshot?date=YYYY-MM-DD         live day view (admin)
//   GET  /daily-report/preview?date=        report text + html (admin)
//   GET  /daily-report/pdf?date=            report PDF (admin)
//   POST /daily-report/send {date}          send now on all channels (admin)
//   GET  /daily-report/status               channels set up + last runs (admin)
//   GET  /backups                           backup files (admin)
//   POST /backups                           start a backup now (admin)
//   GET  /backups/:name/download            stream one backup (admin)
//   POST /push-token  {token, platform, deviceName}   register this device (any staff user)
//   DELETE /push-token {token}                         unregister (logout)
//   POST /push-test                         test push to admin devices (admin)
//   GET|POST /cron/daily-report?token=      cPanel cron fallback (CRON_TOKEN)
//   GET|POST /cron/backup?token=            cPanel cron fallback (CRON_TOKEN)
//   GET|POST /cron/tick?token=              cPanel cron every 15 min: runs whatever is due
//                                           (same rules as the in-app scheduler, safe to call often)
//   GET  /office-report?from=&to=           office summary for a period (admin)
//   GET  /office-report/pdf?from=&to=       same as A4 PDF (admin)
//   GET  /cash-book?from=&to=               cash book with opening/closing balance (admin)
//   GET  /cash-book/pdf?from=&to=           same as A4 PDF (admin)
const router = require('express').Router();
const crypto = require('crypto');
const fs = require('fs');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const { buildSnapshot } = require('../utils/adminLive');
const { buildDailyReport, deliverDailyReport, runDailyReport, buildPdf } = require('../utils/dailyReport');
const { buildCashBook, buildOfficeReport, cashBookPdf, officeReportPdf } = require('../utils/officeReports');
const backup = require('../utils/dbBackup');
const { runBackupJob, tick } = require('../utils/dailyJobs');
const { lastRuns } = require('../utils/jobLock');
const { pushToAdmins, isExpoToken, adminTokens } = require('../utils/push');
const { isMailConfigured } = require('../utils/mailer');
const { isWhatsAppConfigured } = require('../utils/whatsapp');
const { PushToken } = require('../models/associations');
const T = require('../utils/dhakaTime');
const logActivity = require('../utils/activityLog');

const pickDate = (v) => (T.isDateStr(v) ? v : T.todayStr());
const fail = (res, err) => res.status(err.status || 500).json({ message: err.message });
const safeLog = (payload) => Promise.resolve().then(() => logActivity(payload)).catch(() => {});

/* ------------------------------ cron fallback ------------------------------ */
// Token compare in constant time. No token configured = cron URLs are off.
function cronAllowed(req) {
  const expected = process.env.CRON_TOKEN || '';
  const given = String(req.query.token || req.headers['x-cron-token'] || '');
  if (expected.length < 16 || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const cronReport = async (req, res) => {
  if (!cronAllowed(req)) return res.status(403).json({ message: 'Forbidden' });
  try {
    const r = await runDailyReport({ date: pickDate(req.query.date), trigger: 'cron', force: req.query.force === '1' });
    res.json({ ok: true, result: r });
  } catch (err) {
    fail(res, err);
  }
};
const cronBackup = async (req, res) => {
  if (!cronAllowed(req)) return res.status(403).json({ message: 'Forbidden' });
  try {
    const r = await runBackupJob({ trigger: 'cron', force: req.query.force === '1' });
    res.json({ ok: true, result: r });
  } catch (err) {
    fail(res, err);
  }
};
const cronTick = async (req, res) => {
  if (!cronAllowed(req)) return res.status(403).json({ message: 'Forbidden' });
  try {
    await tick();
    res.json({ ok: true, at: new Date() });
  } catch (err) {
    fail(res, err);
  }
};
router.get('/cron/tick', cronTick);
router.post('/cron/tick', cronTick);
router.get('/cron/daily-report', cronReport);
router.post('/cron/daily-report', cronReport);
router.get('/cron/backup', cronBackup);
router.post('/cron/backup', cronBackup);

/* ------------------------------ push tokens ------------------------------ */
router.post('/push-token', auth, async (req, res) => {
  try {
    const token = String(req.body.token || '').trim();
    if (!isExpoToken(token)) return res.status(400).json({ message: 'Invalid push token' });
    const values = {
      userId: req.user.id,
      platform: String(req.body.platform || '').slice(0, 20) || null,
      deviceName: String(req.body.deviceName || '').slice(0, 120) || null,
      active: true,
      lastSeenAt: new Date(),
    };
    const existing = await PushToken.findOne({ where: { token } });
    if (existing) await existing.update(values);
    else await PushToken.create({ token, ...values });
    res.json({ ok: true, admin: ['superadmin', 'admin'].includes(req.user.role) });
  } catch (err) {
    fail(res, err);
  }
});

router.delete('/push-token', auth, async (req, res) => {
  try {
    const token = String(req.body?.token || req.query.token || '').trim();
    if (token) await PushToken.update({ active: false }, { where: { token, userId: req.user.id } });
    res.json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

router.post('/push-test', auth, requireAdmin, async (req, res) => {
  try {
    const r = await pushToAdmins({
      type: 'TestRequest',
      title: req.body.urgent ? 'Test: urgent alert' : 'Test notification',
      body: `Sent by ${req.user.name || 'Admin'} from the Live Control Center.`,
      urgent: !!req.body.urgent,
    });
    res.json(r);
  } catch (err) {
    fail(res, err);
  }
});

/* ------------------------------ live snapshot ------------------------------ */
router.get('/snapshot', auth, requireAdmin, async (req, res) => {
  try {
    res.json(await buildSnapshot(pickDate(req.query.date)));
  } catch (err) {
    fail(res, err);
  }
});

/* ------------------------------ daily report ------------------------------ */
router.get('/daily-report/status', auth, requireAdmin, async (req, res) => {
  try {
    const tokens = await adminTokens().catch(() => []);
    res.json({
      reportTime: process.env.DAILY_REPORT_TIME || '21:00',
      backupTime: process.env.BACKUP_TIME || '02:00',
      scheduler: process.env.DAILY_JOBS_ENABLED !== 'false',
      email: isMailConfigured(),
      whatsapp: isWhatsAppConfigured(),
      whatsappTemplate: !!process.env.WHATSAPP_TEMPLATE_NAME,
      adminDevices: tokens.length,
      cronFallback: (process.env.CRON_TOKEN || '').length >= 16,
      reportRuns: await lastRuns('daily-report', 7),
      backupRuns: await lastRuns('db-backup', 7),
    });
  } catch (err) {
    fail(res, err);
  }
});

router.get('/daily-report/preview', auth, requireAdmin, async (req, res) => {
  try {
    const r = await buildDailyReport(pickDate(req.query.date));
    res.json({ date: r.snapshot.date, subject: r.subject, text: r.text, summaryLine: r.summaryLine, html: r.html });
  } catch (err) {
    fail(res, err);
  }
});

router.get('/daily-report/pdf', auth, requireAdmin, async (req, res) => {
  try {
    const r = await buildDailyReport(pickDate(req.query.date));
    const pdf = await buildPdf(r.snapshot);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="trikon-daily-report-${r.snapshot.date}.pdf"`);
    res.send(pdf);
  } catch (err) {
    fail(res, err);
  }
});

router.post('/daily-report/send', auth, requireAdmin, async (req, res) => {
  try {
    const channels = Array.isArray(req.body.channels) && req.body.channels.length ? req.body.channels : undefined;
    const r = await deliverDailyReport(pickDate(req.body.date), channels ? { channels } : undefined);
    safeLog({ module: 'Reports', action: 'Sent', message: `Daily report for ${r.date} sent manually`, performedBy: req.user.name || 'Admin' });
    res.json(r);
  } catch (err) {
    fail(res, err);
  }
});

/* ------------------------------ range reports ------------------------------ */
const sendPdf = (res, buf, name) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buf);
};

router.get('/office-report', auth, requireAdmin, async (req, res) => {
  try {
    res.json(await buildOfficeReport(req.query));
  } catch (err) {
    fail(res, err);
  }
});

router.get('/office-report/pdf', auth, requireAdmin, async (req, res) => {
  try {
    const r = await buildOfficeReport(req.query);
    sendPdf(res, await officeReportPdf(r), `trikon-office-report-${r.from}-to-${r.to}.pdf`);
  } catch (err) {
    fail(res, err);
  }
});

router.get('/cash-book', auth, requireAdmin, async (req, res) => {
  try {
    res.json(await buildCashBook(req.query));
  } catch (err) {
    fail(res, err);
  }
});

router.get('/cash-book/pdf', auth, requireAdmin, async (req, res) => {
  try {
    const r = await buildCashBook(req.query);
    sendPdf(res, await cashBookPdf(r), `trikon-cash-book-${r.from}-to-${r.to}.pdf`);
  } catch (err) {
    fail(res, err);
  }
});

/* ------------------------------ backups ------------------------------ */
router.get('/backups', auth, requireAdmin, async (req, res) => {
  try {
    res.json({
      running: backup.isBackupRunning(),
      keepDays: backup.keepDays(),
      files: backup.listBackups(),
      runs: await lastRuns('db-backup', 7),
    });
  } catch (err) {
    fail(res, err);
  }
});

// Starts in the background (big databases can take longer than a web request);
// the page polls GET /backups until `running` is false.
router.post('/backups', auth, requireAdmin, async (req, res) => {
  try {
    const already = backup.isBackupRunning();
    backup.runBackup()
      .then((r) => safeLog({ module: 'Backup', action: 'Created', message: `Database backup ${r.name} (${r.method})`, performedBy: req.user.name || 'Admin' }))
      .catch((err) => console.error('Manual backup failed:', err.message));
    res.status(202).json({ started: true, alreadyRunning: already });
  } catch (err) {
    fail(res, err);
  }
});

router.get('/backups/:name/download', auth, requireAdmin, async (req, res) => {
  try {
    const file = backup.backupPath(req.params.name);
    if (!file) return res.status(404).json({ message: 'Backup not found' });
    safeLog({ module: 'Backup', action: 'Downloaded', message: `Database backup ${req.params.name} downloaded`, performedBy: req.user.name || 'Admin' });
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}"`);
    res.setHeader('Content-Length', fs.statSync(file).size);
    fs.createReadStream(file).on('error', () => res.end()).pipe(res);
  } catch (err) {
    fail(res, err);
  }
});

module.exports = router;
