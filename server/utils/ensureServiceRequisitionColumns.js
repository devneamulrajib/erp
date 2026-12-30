// Adds ServiceRequisition columns that older databases never received.
// Production tables are lowercase (`servicerequisitions`); some scripts
// looked for `ServiceRequisitions` and failed before adding supplierId.
// Safe to run more than once.
const sequelize = require('../config/db');

const TABLE_CANDIDATES = [
  'servicerequisitions',
  'service_requisitions',
  'ServiceRequisitions',
];

const COLUMNS = [
  ['supplierId', '`supplierId` INT NULL'],
  ['requiredByDate', '`requiredByDate` VARCHAR(255) NULL'],
  ['priority', "`priority` VARCHAR(255) NULL DEFAULT 'normal'"],
  ['budgetCategoryId', '`budgetCategoryId` INT NULL'],
  ['remarks', '`remarks` TEXT NULL'],
  ['discount', '`discount` FLOAT NULL DEFAULT 0'],
  ['vatPercent', '`vatPercent` FLOAT NULL DEFAULT 0'],
  ['status', "`status` VARCHAR(255) NULL DEFAULT 'submitted'"],
  ['requestedByEmployeeId', '`requestedByEmployeeId` INT NULL'],
  ['convertedToWorkorderId', '`convertedToWorkorderId` INT NULL'],
  ['convertedToBillId', '`convertedToBillId` INT NULL'],
  ['rejected', '`rejected` TINYINT(1) NOT NULL DEFAULT 0'],
  ['rejectReason', '`rejectReason` VARCHAR(255) NULL'],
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
    `SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, COLUMN_TYPE AS columnType
       FROM information_schema.COLUMNS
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

async function widenAttachment(table) {
  const info = await columnInfo(table, 'attachment');
  if (!info) return false;
  const type = String(info.dataType || info.columnType || '').toLowerCase();
  if (type.includes('text') || type.includes('json')) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` MODIFY \`attachment\` TEXT NULL`);
  console.log(`[migration] widened ${table}.attachment to TEXT`);
  return true;
}

async function findServiceRequisitionTable() {
  let modelTable = null;
  try {
    const ServiceRequisition = require('../models/ServiceRequisition');
    const raw = ServiceRequisition.getTableName();
    modelTable = typeof raw === 'string' ? raw : raw?.tableName;
  } catch {
    modelTable = null;
  }
  return findMysqlTable([modelTable, ...TABLE_CANDIDATES]);
}

async function ensureServiceRequisitionColumns() {
  const table = await findServiceRequisitionTable();
  if (!table) {
    console.log('[migration] service requisition table not found yet; sync() will create it');
    return { table: null, added: [] };
  }

  const added = [];
  for (const [column, sql] of COLUMNS) {
    if (await addColumn(table, column, sql)) added.push(column);
  }
  if (await widenAttachment(table)) added.push('attachment');
  return { table, added };
}

module.exports = {
  TABLE_CANDIDATES,
  findMysqlTable,
  findServiceRequisitionTable,
  ensureServiceRequisitionColumns,
};
