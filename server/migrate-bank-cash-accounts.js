// Adds Bank / Cash in Hand fields on bankaccounts.
// Safe to run more than once: node migrate-bank-cash-accounts.js
require('dotenv').config();
const sequelize = require('./config/db');

const TABLE = 'bankaccounts';

const COLUMNS = [
  { name: 'accountType', sql: "ADD COLUMN `accountType` VARCHAR(20) NULL DEFAULT 'bank'" },
  { name: 'bankName', sql: 'ADD COLUMN `bankName` VARCHAR(255) NULL' },
  { name: 'accountHolder', sql: 'ADD COLUMN `accountHolder` VARCHAR(255) NULL' },
  { name: 'accountNumber', sql: 'ADD COLUMN `accountNumber` VARCHAR(255) NULL' },
  { name: 'branch', sql: 'ADD COLUMN `branch` VARCHAR(255) NULL' },
  { name: 'notes', sql: 'ADD COLUMN `notes` TEXT NULL' },
  { name: 'status', sql: "ADD COLUMN `status` VARCHAR(20) NULL DEFAULT 'active'" },
  { name: 'custodian', sql: 'ADD COLUMN `custodian` VARCHAR(255) NULL' },
  { name: 'location', sql: 'ADD COLUMN `location` VARCHAR(255) NULL' },
  { name: 'chartOfAccountId', sql: 'ADD COLUMN `chartOfAccountId` INT NULL' },
];

async function columnExists(name) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = :table
        AND COLUMN_NAME = :name`,
    { replacements: { table: TABLE, name } },
  );
  return Number(rows[0].cnt) > 0;
}

async function tableExists() {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = :table`,
    { replacements: { table: TABLE } },
  );
  return Number(rows[0].cnt) > 0;
}

async function migrate() {
  console.log('--- Bank & Cash account columns ---');
  if (!(await tableExists())) {
    console.log('bankaccounts table does not exist yet (created on server start). Nothing to do.');
    process.exit(0);
  }

  for (const col of COLUMNS) {
    if (await columnExists(col.name)) {
      console.log(`✓ ${TABLE}.${col.name} already exists`);
    } else {
      await sequelize.query(`ALTER TABLE \`${TABLE}\` ${col.sql}`);
      console.log(`✓ added ${TABLE}.${col.name}`);
    }
  }

  await sequelize.query(`
    UPDATE \`${TABLE}\`
       SET accountType = CASE
         WHEN LOWER(IFNULL(name, '')) REGEXP 'bkash|nagad|rocket|upay|mfs|mobile' THEN 'mfs'
         WHEN LOWER(IFNULL(name, '')) REGEXP 'cash|petty|in hand' THEN 'cash'
         ELSE 'bank'
       END
     WHERE accountType IS NULL OR accountType = ''
  `);
  await sequelize.query(`
    UPDATE \`${TABLE}\`
       SET status = 'active'
     WHERE status IS NULL OR status = ''
  `);
  console.log('✓ backfilled accountType and status');
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
