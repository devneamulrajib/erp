// Adds OfficeExpenses.projectId (nullable) so Daily Expense Entry can tag a
// project / cost center. Head Office is stored as NULL. Also adds billNo and
// the other voucher columns if an older database never received them.
// Safe to run more than once.
//
// Run:  node migrate-office-expense-project.js
const sequelize = require('./config/db');
const { ensureOfficeExpenseColumns } = require('./utils/ensureOfficeExpenseColumns');

async function migrate() {
  const result = await ensureOfficeExpenseColumns();
  if (!result.table) {
    console.log('OfficeExpenses table not found; nothing to migrate.');
  } else if (!result.added.length) {
    console.log(`${result.table} already has projectId and voucher columns.`);
  } else {
    console.log(`Updated ${result.table}: added ${result.added.join(', ')}.`);
  }
  await sequelize.close();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
