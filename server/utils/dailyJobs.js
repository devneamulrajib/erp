// server/utils/dailyJobs.js
//
// In-process daily scheduler (Asia/Dhaka), checked once a minute:
//   - daily report at DAILY_REPORT_TIME (default 21:00)
//   - database backup at BACKUP_TIME (default 02:00)
//   - land-seller payment reminders at LAND_REMINDER_TIME (default 08:00)
// If the app was asleep at that minute (Passenger stops idle apps), the job
// runs as soon as the app wakes up later the same day; a report missed
// yesterday is sent the next morning. The job_runs lock makes each job run
// once per day even with several processes or the cPanel cron fallback.
// Turn off with DAILY_JOBS_ENABLED=false (the cron URLs keep working).
const T = require('./dhakaTime');
const { claimJob, finishJob } = require('./jobLock');

let timer = null;
const doneToday = { report: null, backup: null, land: null }; // saves DB hits once a job is done

async function runBackupJob({ trigger = 'schedule', force = false } = {}) {
  const runKey = T.todayStr();
  const lock = await claimJob('db-backup', runKey, trigger, { force });
  if (!lock) return { skipped: `backup already done for ${runKey}` };
  try {
    const result = await require('./dbBackup').runBackup();
    await finishJob(lock, 'done', result);
    return result;
  } catch (err) {
    await finishJob(lock, 'failed', { error: err.message });
    throw err;
  }
}

async function tick() {
  const today = T.todayStr();
  const now = T.hhmmToMinutes(T.nowHHMM(), 0);

  if (process.env.DAILY_REPORT_ENABLED !== 'false') {
    const at = T.hhmmToMinutes(process.env.DAILY_REPORT_TIME, 21 * 60);
    const { runDailyReport } = require('./dailyReport');
    if (now >= at && doneToday.report !== today) {
      const r = await runDailyReport({ date: today, trigger: 'schedule' });
      if (r && !r.error) doneToday.report = today;
      if (!r?.skipped) console.log('Daily report sent:', JSON.stringify(r).slice(0, 300));
    } else if (now < at && process.env.DAILY_REPORT_CATCHUP !== 'false' && doneToday.report !== `y:${today}`) {
      const r = await runDailyReport({ date: T.addDays(today, -1), trigger: 'catchup' });
      doneToday.report = `y:${today}`;
      if (!r?.skipped) console.log('Missed daily report (yesterday) sent:', JSON.stringify(r).slice(0, 300));
    }
  }

  if (process.env.BACKUP_ENABLED !== 'false') {
    const at = T.hhmmToMinutes(process.env.BACKUP_TIME, 2 * 60);
    if (now >= at && doneToday.backup !== today) {
      const r = await runBackupJob({ trigger: 'schedule' });
      doneToday.backup = today;
      if (!r?.skipped) console.log('Daily DB backup:', JSON.stringify(r).slice(0, 300));
    }
  }

  if (process.env.LAND_REMINDERS_ENABLED !== 'false') {
    const at = T.hhmmToMinutes(process.env.LAND_REMINDER_TIME, 8 * 60);
    if (now >= at && doneToday.land !== today) {
      const r = await require('./landReminders').runLandReminders({ trigger: 'schedule' });
      doneToday.land = today;
      if (!r?.skipped) console.log('Land payment reminders:', JSON.stringify(r).slice(0, 300));
    }
  }
}

function startDailyJobs() {
  if (process.env.DAILY_JOBS_ENABLED === 'false') {
    console.log('Daily jobs disabled (DAILY_JOBS_ENABLED=false).');
    return null;
  }
  if (timer) return timer;
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (err) {
      console.error('Daily jobs:', err.message);
    } finally {
      busy = false;
    }
  };
  // First check 60 s after boot (lets the DB connect and sync first).
  setTimeout(run, 60 * 1000).unref?.();
  timer = setInterval(run, 60 * 1000);
  timer.unref?.();
  return timer;
}

module.exports = { startDailyJobs, runBackupJob, tick };
