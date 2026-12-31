// Adds OfficeExpenses columns for MFS (bKash / Nagad) and Pay later (due).
// Safe to run more than once. The same ensure also runs on server boot.
//
// Run:  node migrate-office-expense-mfs-paylater.js
const sequelize = require('./config/db');
const { ensureOfficeExpenseColumns } = require('./utils/ensureOfficeExpenseColumns');

async function migrate() {
  const result = await ensureOfficeExpenseColumns();
  if (!result.table) {
    console.log('OfficeExpenses table not found; nothing to migrate.');
  } else if (!result.added.length) {
    console.log(`${result.table} already has MFS / Pay later columns.`);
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
