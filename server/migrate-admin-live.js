// server/migrate-admin-live.js
// Admin Live Control Center: creates
//   push_tokens  (Expo push tokens of staff phones; admins get approval alerts)
//   job_runs     (once-a-day lock + history for the daily report and DB backup)
// Only creates what is missing. Safe to run more than once:
//   node migrate-admin-live.js
require('dotenv').config();
const sequelize = require('./config/db');
const PushToken = require('./models/PushToken');
const JobRun = require('./models/JobRun');

async function run() {
  const qi = sequelize.getQueryInterface();
  const tables = (await qi.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName || Object.values(t)[0]).toLowerCase());

  for (const Model of [PushToken, JobRun]) {
    const table = Model.getTableName();
    if (tables.includes(String(table).toLowerCase())) {
      // Table is there (e.g. created by the server's sync on boot): add any missing column.
      const existing = await qi.describeTable(table);
      for (const [name, attr] of Object.entries(Model.rawAttributes)) {
        if (existing[name]) continue;
        await qi.addColumn(table, name, { type: attr.type, allowNull: attr.allowNull !== false, defaultValue: attr.defaultValue });
        console.log(`  + ${table}.${name}`);
      }
      console.log(`${table} already exists, checked columns`);
    } else {
      await Model.sync();
      console.log(`Created ${table}`);
    }
  }

  // Unique lock index for job_runs (sync adds it on create; older tables may lack it).
  const indexes = await qi.showIndex(JobRun.getTableName());
  if (!indexes.some((i) => i.name === 'job_runs_job_run_key')) {
    await qi.addIndex(JobRun.getTableName(), ['job', 'runKey'], { unique: true, name: 'job_runs_job_run_key' });
    console.log('  + unique index job_runs_job_run_key');
  }

  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
