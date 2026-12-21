// Adds nullable projectId columns and voucher source-tracking columns.
// Safe to run more than once: existing columns and backfilled values are left alone.
//
// Table names come from the Sequelize models (see config/db.js beforeDefine):
//   Expense          -> expenses
//   PaymentVoucher   -> payment_vouchers
//   ReceiptVoucher   -> receipt_vouchers
//   Agreement        -> agreements
//   Voucher          -> vouchers
//   Project          -> projects
//
// Run:  node migrate-project-id-and-voucher-source.js
require('dotenv').config();
const sequelize = require('./config/db');

async function columnExists(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = :table
        AND COLUMN_NAME = :column`,
    { replacements: { table, column } },
  );
  return Number(rows[0].cnt) > 0;
}

async function tableExists(table) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = :table`,
    { replacements: { table } },
  );
  return Number(rows[0].cnt) > 0;
}

async function addColumn(table, column, ddl) {
  if (!(await tableExists(table))) {
    console.log(`- ${table} does not exist yet, skipped`);
    return;
  }
  if (await columnExists(table, column)) {
    console.log(`- ${table}.${column} already exists`);
    return;
  }
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
  console.log(`+ ${table}.${column}`);
}

async function backfillProjectId(table) {
  if (!(await tableExists(table)) || !(await tableExists('projects'))) return;
  if (!(await columnExists(table, 'projectId')) || !(await columnExists(table, 'project'))) return;
  const [result] = await sequelize.query(
    `UPDATE \`${table}\` t
        INNER JOIN projects p ON p.name = t.project
        SET t.projectId = p.id
      WHERE t.projectId IS NULL
        AND t.project IS NOT NULL
        AND t.project <> ''`,
  );
  console.log(`~ ${table}.projectId backfilled (${result.affectedRows || 0} row(s))`);
}

async function migrate() {
  await addColumn('expenses', 'projectId', '`projectId` INT NULL');
  await addColumn('payment_vouchers', 'projectId', '`projectId` INT NULL');
  await addColumn('receipt_vouchers', 'projectId', '`projectId` INT NULL');
  await addColumn('agreements', 'projectId', '`projectId` INT NULL');

  await addColumn('vouchers', 'sourceType', '`sourceType` VARCHAR(255) NULL');
  await addColumn('vouchers', 'sourceId', '`sourceId` INT NULL');
  await addColumn('vouchers', 'sourceKey', '`sourceKey` VARCHAR(255) NULL');

  await backfillProjectId('expenses');
  await backfillProjectId('payment_vouchers');
  await backfillProjectId('receipt_vouchers');
  await backfillProjectId('agreements');

  // Legacy vouchers were created with the Sequelize default "pending" even
  // after they were already in the books. Treat those as posted unless they
  // belong to a still-pending approval-gated record.
  if (await tableExists('vouchers') && await columnExists('vouchers', 'status')) {
    await sequelize.query(
      `UPDATE vouchers v
          LEFT JOIN expenses e ON e.voucherId = v.id
          SET v.status = 'approved'
        WHERE (v.status IS NULL OR v.status = 'pending')
          AND (e.id IS NULL OR LOWER(e.status) = 'approved')
          AND (v.sourceType IS NULL OR v.sourceType = '')`,
    );
    console.log('~ legacy pending vouchers marked approved where they were already posted');
  }

  console.log('projectId / voucher source migration complete.');
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
