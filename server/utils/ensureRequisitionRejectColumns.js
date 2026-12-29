// Adds rejected / rejectReason on material and service requisitions so
// Approval Center can tell a rejection apart from "still pending".
// Safe to run more than once.
const sequelize = require('../config/db');

async function tableName(candidates) {
  const names = (Array.isArray(candidates) ? candidates : [candidates]).map((n) => String(n).toLowerCase());
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN (${names.map(() => '?').join(',')})`,
    { replacements: names }
  );
  return rows[0]?.name || null;
}

async function columnExists(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] }
  );
  return Number(rows[0]?.cnt) > 0;
}

async function addColumn(table, column, sql) {
  if (!table) return false;
  if (await columnExists(table, column)) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${sql}`);
  console.log(`[migration] added ${table}.${column}`);
  return true;
}

async function ensureRequisitionRejectColumns() {
  const material = await tableName(['materialrequisitions', 'MaterialRequisitions']);
  if (material) {
    await addColumn(material, 'rejected', '`rejected` TINYINT(1) NOT NULL DEFAULT 0');
    await addColumn(material, 'rejectReason', '`rejectReason` VARCHAR(255) NULL');
  }
  const service = await tableName(['servicerequisitions', 'ServiceRequisitions']);
  if (service) {
    await addColumn(service, 'rejected', '`rejected` TINYINT(1) NOT NULL DEFAULT 0');
    await addColumn(service, 'rejectReason', '`rejectReason` VARCHAR(255) NULL');
  }
}

module.exports = { ensureRequisitionRejectColumns };
