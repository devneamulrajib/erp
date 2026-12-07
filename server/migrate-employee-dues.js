// migrate-employee-dues.js
// Employee dues: adds the columns the dues ledger needs. Safe to run more than once;
// nothing is dropped or rewritten. Existing advances / loans need no copying: their
// unpaid balance (amount - paidAmount) is read live and shows as pending dues.
//   salary_deductions: source, dueDate, settledMonth, settledYear, originalAmount, carriedFromId
//   pay_slips:         duesBreakdown
//   lunch_settings:    lunchRate (0 = free), lunchChargeFrom   (only if the lunch table exists)
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

async function tableExists(table) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    { replacements: [table] },
  );
  return Number(rows[0].cnt) > 0;
}

async function addColumns(qi, table, columns) {
  const cols = await qi.describeTable(table);
  for (const [name, spec] of Object.entries(columns)) {
    if (cols[name]) {
      console.log(`${table}.${name} already exists, skipping`);
    } else {
      await qi.addColumn(table, name, spec);
      console.log(`Added ${table}.${name}`);
    }
  }
}

async function indexExists(table, name) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, { replacements: [name] });
  return rows.length > 0;
}

async function run() {
  const qi = sequelize.getQueryInterface();

  await addColumns(qi, 'salary_deductions', {
    source: { type: DataTypes.STRING(20), allowNull: true, defaultValue: 'Manual' },
    dueDate: { type: DataTypes.DATEONLY, allowNull: true },
    settledMonth: { type: DataTypes.INTEGER, allowNull: true },
    settledYear: { type: DataTypes.INTEGER, allowNull: true },
    originalAmount: { type: DataTypes.FLOAT, allowNull: true },
    carriedFromId: { type: DataTypes.INTEGER, allowNull: true },
  });

  if (!(await indexExists('salary_deductions', 'salary_deductions_employee_status'))) {
    await qi.addIndex('salary_deductions', ['employeeId', 'status'], { name: 'salary_deductions_employee_status' });
    console.log('Added index salary_deductions_employee_status');
  }

  // Backfill: rows already cleared by a paid payslip remember that payslip's month.
  const [, meta] = await sequelize.query(`
    UPDATE salary_deductions sd
    JOIN pay_slips ps ON ps.id = sd.paySlipId
    SET sd.settledMonth = ps.month, sd.settledYear = ps.year
    WHERE sd.status = 'Applied' AND sd.paySlipId IS NOT NULL AND sd.settledMonth IS NULL
  `);
  console.log(`Backfilled settled month on ${meta?.affectedRows ?? 0} applied row(s)`);
  await sequelize.query(`UPDATE salary_deductions SET source = 'Manual' WHERE source IS NULL`);

  await addColumns(qi, 'pay_slips', {
    duesBreakdown: { type: DataTypes.TEXT, allowNull: true },
  });

  if (await tableExists('lunch_settings')) {
    await addColumns(qi, 'lunch_settings', {
      lunchRate: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      lunchChargeFrom: { type: DataTypes.DATEONLY, allowNull: true },
    });
  } else {
    console.log('lunch_settings not found (run migrate-employee-services.js first); lunch billing columns skipped');
  }

  console.log('Done.');
  await sequelize.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('Migration failed:', err);
  try { await sequelize.close(); } catch { /* ignore */ }
  process.exit(1);
});
