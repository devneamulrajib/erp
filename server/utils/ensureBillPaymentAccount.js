// Adds billpayments.bankAccountId when the column is missing so PO invoice
// payments can remember which listed Bank / Cash in Hand account was used.
// Safe to run more than once.
const sequelize = require('../config/db');

async function tableName() {
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'billpayments'`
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

async function ensureBillPaymentAccountColumn() {
  const table = await tableName();
  if (!table) return false;
  if (await columnExists(table, 'bankAccountId')) return true;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`bankAccountId\` INT NULL`);
  console.log(`[migration] added ${table}.bankAccountId`);
  return true;
}

module.exports = { ensureBillPaymentAccountColumn };
