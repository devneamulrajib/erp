// server/utils/jobLock.js
// "Run once per day" lock on the job_runs table (unique job + runKey). Works
// across several Node processes and the cPanel cron fallback.
const STALE_RUNNING_MS = 30 * 60 * 1000; // a run that died mid-way can be retried after 30 min
const RETRY_FAILED_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

// Returns the claimed JobRun row, or null when someone else already ran / is running it.
async function claimJob(job, runKey, trigger, { force = false } = {}) {
  const { JobRun } = require('../models/associations');
  try {
    return await JobRun.create({ job, runKey, status: 'running', attempts: 1, trigger, startedAt: new Date() });
  } catch (err) {
    if (err.name !== 'SequelizeUniqueConstraintError') throw err;
  }
  const row = await JobRun.findOne({ where: { job, runKey } });
  if (!row) return null;
  const age = Date.now() - new Date(row.startedAt || row.updatedAt).getTime();
  const stale = row.status === 'running' && age > STALE_RUNNING_MS;
  const retry = row.status === 'failed' && row.attempts < MAX_ATTEMPTS
    && Date.now() - new Date(row.updatedAt).getTime() > RETRY_FAILED_MS;
  if (!(stale || retry || (force && row.status !== 'running'))) return null;
  const [n] = await JobRun.update(
    { status: 'running', attempts: row.attempts + 1, trigger, startedAt: new Date(), finishedAt: null },
    { where: { id: row.id, attempts: row.attempts } },
  );
  return n === 1 ? JobRun.findByPk(row.id) : null;
}

async function finishJob(row, status, detail) {
  if (!row) return;
  try {
    row.status = status;
    row.finishedAt = new Date();
    row.detail = typeof detail === 'string' ? detail : JSON.stringify(detail || {}).slice(0, 60000);
    await row.save();
  } catch (err) {
    console.error('finishJob failed:', err.message);
  }
}

async function lastRuns(job, limit = 10) {
  const { JobRun } = require('../models/associations');
  try {
    const rows = await JobRun.findAll({ where: { job }, order: [['runKey', 'DESC']], limit });
    return rows.map((r) => {
      let detail = r.detail;
      try { detail = JSON.parse(r.detail); } catch { /* plain text */ }
      return { runKey: r.runKey, status: r.status, attempts: r.attempts, trigger: r.trigger, startedAt: r.startedAt, finishedAt: r.finishedAt, detail };
    });
  } catch {
    return [];
  }
}

module.exports = { claimJob, finishJob, lastRuns };
