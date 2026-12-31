// Fills missing Chart of Group sections and ledger accountType values.
// Groups inherit from the parent chain, then from the dominant ledger type,
// then default to Expense when the group is used for office expenses.
// Safe to run more than once. The same ensure also runs on server boot.
//
// Run:  node migrate-coa-backfill-types.js
const sequelize = require('./config/db');
require('./models/associations');
const { ensureCoaTypes } = require('./utils/coaTypes');

async function migrate() {
  const result = await ensureCoaTypes();
  console.log(`Backfilled types: ${result.groupsUpdated} departments, ${result.ledgersUpdated} ledgers.`);
  await sequelize.close();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
