// Corrects Chart of Group sections and ledger accountType values.
// Office-expense groups and ledgers are set to Expense. Invalid values such as
// a group name stored in section are replaced. Valid stored types are kept.
// Code prefixes are not used. Safe to run more than once. Also runs on boot.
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
