// Salary carry-forward, partial pay, and pausing an advance or loan.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
//   pay_slips:         salaryCarryBreakdown, advanceSnapshot, settledByPaySlipId,
//                      settledByMonth, settledByYear, carryCreated, amountPaid, balanceCarried
//   salary_deductions: originPaySlipId
//   employee_advances: paused, pauseNote, pausePeriods
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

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

  await addColumns(qi, 'pay_slips', {
    salaryCarryBreakdown: { type: DataTypes.TEXT, allowNull: true },
    advanceSnapshot: { type: DataTypes.TEXT, allowNull: true },
    settledByPaySlipId: { type: DataTypes.INTEGER, allowNull: true },
    settledByMonth: { type: DataTypes.INTEGER, allowNull: true },
    settledByYear: { type: DataTypes.INTEGER, allowNull: true },
    carryCreated: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    amountPaid: { type: DataTypes.FLOAT, allowNull: true },
    balanceCarried: { type: DataTypes.FLOAT, allowNull: true },
  });

  if (!(await indexExists('pay_slips', 'pay_slips_settled_by'))) {
    await qi.addIndex('pay_slips', ['settledByPaySlipId'], { name: 'pay_slips_settled_by' });
    console.log('Added index pay_slips_settled_by');
  }

  await addColumns(qi, 'salary_deductions', {
    originPaySlipId: { type: DataTypes.INTEGER, allowNull: true },
  });

  await addColumns(qi, 'employee_advances', {
    paused: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    pauseNote: { type: DataTypes.STRING(250), allowNull: true },
    pausePeriods: { type: DataTypes.TEXT, allowNull: true },
  });

  console.log('Done.');
  await sequelize.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('Migration failed:', err);
  try { await sequelize.close(); } catch { /* ignore */ }
  process.exit(1);
});
