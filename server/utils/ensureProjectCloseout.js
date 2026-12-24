// Adds project closeout columns: Projects.closedAt, workFinishedAt,
// sellingFinishedAt, and Investments.settlementProfitShare.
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

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] }
  );
  return rows[0] || null;
}

async function addColumn(table, column, sql) {
  if (!table) return false;
  if (await columnInfo(table, column)) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${sql}`);
  console.log(`[migration] added ${table}.${column}`);
  return true;
}

async function ensureProjectCloseoutColumns() {
  const projects = await tableName(['projects', 'Projects']);
  if (projects) {
    await addColumn(projects, 'closedAt', '`closedAt` DATETIME NULL');
    await addColumn(projects, 'workFinishedAt', '`workFinishedAt` DATETIME NULL');
    await addColumn(projects, 'sellingFinishedAt', '`sellingFinishedAt` DATETIME NULL');
  }
  const investments = await tableName(['investments', 'Investments']);
  if (investments) {
    await addColumn(investments, 'settlementProfitShare', '`settlementProfitShare` DECIMAL(15,2) NULL');
  }
  return true;
}

module.exports = { ensureProjectCloseoutColumns };
