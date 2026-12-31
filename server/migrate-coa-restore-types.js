// Restores Chart of Accounts types overwritten by the #47 office-expense backfill.
// Production rows are matched by id AND name. A valid type that already matches
// the restore target is left unchanged. Balances and voucher postings are not touched.
// Safe to run more than once. Boot also runs this restore, then fills only
// missing or invalid types.
//
// Run:  node migrate-coa-restore-types.js
const sequelize = require('./config/db');
require('./models/associations');
const { restoreCoaTypes, ensureCoaTypes } = require('./utils/coaTypes');

async function migrate() {
  const restored = await restoreCoaTypes();
  console.log(
    `Restored types: ${restored.groupsUpdated} departments, ${restored.ledgersUpdated} ledgers`
    + ` (${restored.groupsUnchanged} departments and ${restored.ledgersUnchanged} ledgers already correct,`
    + ` ${restored.skipped} skipped).`,
  );
  const filled = await ensureCoaTypes();
  console.log(`Filled missing types: ${filled.groupsUpdated} departments, ${filled.ledgersUpdated} ledgers.`);
  await sequelize.close();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
