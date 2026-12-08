// server/utils/dbBackup.js
//
// Daily MySQL backup to a gzipped .sql file.
//   1. mysqldump (fast, standard) with the DB_* settings; the password is passed
//      through the MYSQL_PWD environment variable, never on the command line.
//   2. If mysqldump is missing or fails: a pure-Node dump (SHOW CREATE TABLE +
//      batched INSERTs) through the app's own database connection.
// Files go to BACKUP_DIR (default ~/erp-backups, outside the web root) and the
// last BACKUP_KEEP_DAYS days (default 14) are kept.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const sequelize = require('../config/db');
const T = require('./dhakaTime');

const FILE_RE = /^erp-backup-[A-Za-z0-9_-]+-\d{4}-\d{2}-\d{2}_\d{4}(?:-[a-z]+)?\.sql\.gz$/;

const backupDir = () => path.resolve(process.env.BACKUP_DIR || path.join(os.homedir(), 'erp-backups'));
const keepDays = () => Math.max(1, Number(process.env.BACKUP_KEEP_DAYS) || 14);

let running = null; // in-process guard so two "Backup now" clicks don't overlap

function stamp() {
  const d = new Date();
  const date = d.toLocaleDateString('en-CA', { timeZone: T.TIMEZONE });
  const time = d.toLocaleTimeString('en-GB', { timeZone: T.TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '');
  return `${date}_${time}`;
}

function safeDbName() {
  return String(process.env.DB_NAME || 'erp').replace(/[^A-Za-z0-9_-]/g, '_');
}

/* ---------------- 1. mysqldump ---------------- */
function mysqldumpTo(file) {
  return new Promise((resolve, reject) => {
    const bin = process.env.MYSQLDUMP_PATH || 'mysqldump';
    const args = [
      `--host=${process.env.DB_HOST || 'localhost'}`,
      `--port=${process.env.DB_PORT || 3306}`,
      `--user=${process.env.DB_USER || ''}`,
      '--single-transaction', '--quick', '--routines', '--triggers', '--no-tablespaces',
      '--default-character-set=utf8mb4',
      process.env.DB_NAME,
    ];
    let child;
    try {
      child = spawn(bin, args, { env: { ...process.env, MYSQL_PWD: process.env.DB_PASS || '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      reject(err);
      return;
    }
    let stderr = '';
    child.stderr.on('data', (c) => { stderr += c.toString().slice(0, 2000); });
    const out = fs.createWriteStream(file);
    const gz = zlib.createGzip({ level: 6 });
    const piping = pipeline(child.stdout, gz, out);
    let spawnError = null;
    child.on('error', (err) => { spawnError = err; });
    child.on('close', async (code) => {
      try { await piping; } catch (e) { if (!spawnError) spawnError = e; }
      if (spawnError) return reject(spawnError);
      // Ignore the harmless "Using a password on the command line" style warnings.
      if (code !== 0) return reject(new Error(`mysqldump exited with code ${code}: ${stderr.replace(/\s+/g, ' ').trim().slice(0, 300)}`));
      resolve();
    });
  });
}

/* ---------------- 2. pure-Node fallback ---------------- */
const pad = (n, w = 2) => String(n).padStart(w, '0');
function sqlValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (Buffer.isBuffer(v)) return v.length ? `X'${v.toString('hex')}'` : "''";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return 'NULL';
    // Sequelize stores DATETIME in UTC (timezone +00:00), so write UTC back.
    return `'${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}'`;
  }
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number' || typeof v === 'bigint') return Number.isFinite(Number(v)) ? String(v) : 'NULL';
  if (typeof v === 'object') return sequelize.escape(JSON.stringify(v));
  return sequelize.escape(String(v));
}

async function writeChunk(stream, text) {
  if (!stream.write(text)) await new Promise((r) => stream.once('drain', r));
}

async function nodeDumpTo(file) {
  const gz = zlib.createGzip({ level: 6 });
  const out = fs.createWriteStream(file);
  const done = pipeline(gz, out);
  const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
  const batch = Math.max(100, Number(process.env.BACKUP_BATCH_ROWS) || 1000);
  try {
    await writeChunk(gz, `-- Trikon ERP database backup (pure-Node dump)\n-- Database: ${process.env.DB_NAME}\n-- Created: ${new Date().toISOString()}\n\n`
      + 'SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\nSET UNIQUE_CHECKS=0;\nSET SQL_MODE=\'NO_AUTO_VALUE_ON_ZERO\';\nSET time_zone=\'+00:00\';\n\n');
    const tables = await q("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    for (const t of tables) {
      const name = Object.values(t)[0];
      const id = `\`${String(name).replace(/`/g, '``')}\``;
      const [create] = await q(`SHOW CREATE TABLE ${id}`);
      await writeChunk(gz, `-- Table ${name}\nDROP TABLE IF EXISTS ${id};\n${create['Create Table']};\n\n`);
      const keys = await q(`SHOW KEYS FROM ${id} WHERE Key_name = 'PRIMARY'`);
      const orderBy = keys.length ? ` ORDER BY ${keys.map((k) => `\`${k.Column_name}\``).join(', ')}` : '';
      for (let offset = 0; ; offset += batch) {
        // raw query keeps DATE / DATETIME / BLOB values as the driver returns them
        const rows = await q(`SELECT * FROM ${id}${orderBy} LIMIT ${batch} OFFSET ${offset}`);
        if (!rows.length) break;
        const cols = Object.keys(rows[0]).map((c) => `\`${c.replace(/`/g, '``')}\``).join(', ');
        const values = rows.map((r) => `(${Object.values(r).map(sqlValue).join(', ')})`).join(',\n');
        await writeChunk(gz, `INSERT INTO ${id} (${cols}) VALUES\n${values};\n`);
        if (rows.length < batch) break;
      }
      await writeChunk(gz, '\n');
    }
    await writeChunk(gz, 'SET FOREIGN_KEY_CHECKS=1;\nSET UNIQUE_CHECKS=1;\n');
    gz.end();
    await done;
  } catch (err) {
    gz.destroy(err);
    await done.catch(() => {});
    throw err;
  }
}

/* ---------------- list / prune ---------------- */
function listBackups() {
  const dir = backupDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => FILE_RE.test(f))
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, createdAt: st.mtime, method: name.includes('-node.') ? 'node' : 'mysqldump' };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

function pruneBackups() {
  const cutoff = Date.now() - keepDays() * 24 * 3600 * 1000;
  const removed = [];
  listBackups().forEach((b, idx) => {
    // Always keep at least the newest 3 files, whatever their age.
    if (idx >= 3 && new Date(b.createdAt).getTime() < cutoff) {
      try {
        fs.unlinkSync(path.join(backupDir(), b.name));
        removed.push(b.name);
      } catch (err) {
        console.error('Backup prune failed for', b.name, err.message);
      }
    }
  });
  return removed;
}

// Absolute path of a backup file, or null when the name is not one of ours.
function backupPath(name) {
  if (!FILE_RE.test(String(name || ''))) return null;
  const p = path.join(backupDir(), name);
  return fs.existsSync(p) ? p : null;
}

/* ---------------- run ---------------- */
async function emailBackup(file, name, size) {
  const to = process.env.BACKUP_EMAIL_TO;
  const maxMb = Number(process.env.BACKUP_EMAIL_MAX_MB) || 15;
  if (!to) return 'skipped (BACKUP_EMAIL_TO not set)';
  if (size > maxMb * 1024 * 1024) return `skipped (file larger than ${maxMb} MB)`;
  const { isMailConfigured, sendMail } = require('./mailer');
  if (!isMailConfigured()) return 'skipped (SMTP not set up)';
  await sendMail({
    to,
    subject: `Trikon ERP database backup ${name}`,
    text: `Attached: database backup ${name} (${(size / 1024 / 1024).toFixed(2)} MB). Keep it safe: it contains all ERP data.`,
    attachments: [{ filename: name, path: file }],
  });
  return 'sent';
}

async function doBackup() {
  if (!process.env.DB_NAME) throw new Error('DB_NAME is not set');
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const base = `erp-backup-${safeDbName()}-${stamp()}`;
  const started = Date.now();
  let method = 'mysqldump';
  let file = path.join(dir, `${base}.sql.gz`);
  let dumpError = null;
  if (process.env.BACKUP_METHOD !== 'node') {
    try {
      await mysqldumpTo(file);
      // An empty dump means mysqldump printed nothing useful.
      if (fs.statSync(file).size < 200) throw new Error('mysqldump produced an empty file');
    } catch (err) {
      dumpError = err.code === 'ENOENT' ? 'mysqldump not installed' : err.message;
      try { fs.unlinkSync(file); } catch { /* not created */ }
      method = 'node';
    }
  } else {
    method = 'node';
  }
  if (method === 'node') {
    file = path.join(dir, `${base}-node.sql.gz`);
    try {
      await nodeDumpTo(file);
    } catch (err) {
      try { fs.unlinkSync(file); } catch { /* not created */ }
      throw new Error(`Backup failed. ${dumpError ? `mysqldump: ${dumpError}. ` : ''}Node dump: ${err.message}`);
    }
  }
  try { fs.chmodSync(file, 0o600); } catch { /* Windows */ }
  const size = fs.statSync(file).size;
  const removed = pruneBackups();
  let emailed = 'skipped';
  try {
    emailed = await emailBackup(file, path.basename(file), size);
  } catch (err) {
    emailed = `failed: ${err.message}`;
  }
  return {
    name: path.basename(file), size, method, seconds: Math.round((Date.now() - started) / 1000),
    mysqldumpError: method === 'node' ? dumpError : null, removed, emailed,
  };
}

// Runs one backup at a time in this process.
function runBackup() {
  if (!running) {
    running = doBackup().finally(() => { running = null; });
  }
  return running;
}
const isBackupRunning = () => !!running;

module.exports = { runBackup, isBackupRunning, listBackups, pruneBackups, backupPath, backupDir, keepDays };
