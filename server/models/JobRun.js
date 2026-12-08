// server/models/JobRun.js
// One row per scheduled job per day (e.g. daily-report / 2026-12-08). The
// unique (job, runKey) pair is the lock that makes a job run once a day even
// when several server processes (Passenger) or the cPanel cron fallback run.
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const JobRun = sequelize.define('JobRun', {
  job: { type: DataTypes.STRING(60), allowNull: false },
  runKey: { type: DataTypes.STRING(40), allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'running' }, // running | done | failed
  attempts: { type: DataTypes.INTEGER, defaultValue: 1 },
  trigger: { type: DataTypes.STRING(20), allowNull: true }, // schedule | cron | manual
  startedAt: { type: DataTypes.DATE, allowNull: true },
  finishedAt: { type: DataTypes.DATE, allowNull: true },
  detail: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'job_runs',
  timestamps: true,
  indexes: [{ unique: true, fields: ['job', 'runKey'], name: 'job_runs_job_run_key' }],
});

module.exports = JobRun;
