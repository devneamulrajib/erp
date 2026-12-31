// Adds OfficeExpenses columns used by Daily Expense Entry.
// Production tables may be `officeexpenses` or `OfficeExpenses`.
// Safe to run more than once: only missing columns are added.
const sequelize = require('../config/db');

const TABLE_CANDIDATES = ['officeexpenses', 'office_expenses', 'OfficeExpenses'];

const COLUMNS = [
  ['projectId', '`projectId` INT NULL'],
  ['billNo', "`billNo` VARCHAR(255) NULL DEFAULT ''"],
  ['paidTo', "`paidTo` VARCHAR(255) NULL DEFAULT ''"],
  ['paymentMethod', "`paymentMethod` VARCHAR(255) NULL DEFAULT ''"],
  ['paymentRef', "`paymentRef` VARCHAR(255) NULL DEFAULT ''"],
  ['attachment', "`attachment` VARCHAR(255) NULL DEFAULT ''"],
  ['mfsProvider', "`mfsProvider` VARCHAR(32) NULL DEFAULT ''"],
  ['mfsAccount', "`mfsAccount` VARCHAR(64) NULL DEFAULT ''"],
  ['paymentStatus', "`paymentStatus` VARCHAR(32) NULL DEFAULT 'paid'"],
];

async function findMysqlTable(candidates) {
  const names = (Array.isArray(candidates) ? candidates : [candidates])
    .map((n) => String(n || '').trim())
    .filter(Boolean);
  if (!names.length) return null;

  const lowered = names.map((n) => n.toLowerCase());
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN (${lowered.map(() => '?').join(',')})`,
    { replacements: lowered },
  );
  const found = rows.map((row) => row.name);
  if (!found.length) return null;

  for (const candidate of names) {
    const match = found.find((name) => name === candidate)
      || found.find((name) => name.toLowerCase() === candidate.toLowerCase());
    if (match) return match;
  }
  return found[0];
}

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] },
  );
  return rows[0] || null;
}

async function addColumn(table, column, sql) {
  if (await columnInfo(table, column)) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${sql}`);
  console.log(`[migration] added ${table}.${column}`);
  return true;
}

async function ensureOfficeExpenseColumns() {
  const table = await findMysqlTable(TABLE_CANDIDATES);
  if (!table) return { table: null, added: [] };
  const added = [];
  for (const [column, sql] of COLUMNS) {
    // eslint-disable-next-line no-await-in-loop
    if (await addColumn(table, column, sql)) added.push(column);
  }
  return { table, added };
}

module.exports = {
  ensureOfficeExpenseColumns,
  findMysqlTable,
};
