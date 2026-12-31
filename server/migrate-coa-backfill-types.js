// Fills Chart of Group sections and ledger accountType values only when the
// stored type is missing or invalid. A valid stored type is never overwritten.
// Office-expense links and code prefixes are not used. Safe to run more than once.
// Also runs on boot, after migrate-coa-restore-types.js restores the #47 overwrite.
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
