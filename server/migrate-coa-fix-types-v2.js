// Corrects the production Chart of Accounts types listed in the ed435b5 dump.
// Matches each row by id AND code AND trimmed name. Safe to run more than once.
// Does not change balances, opening balances, or voucher postings. Also runs on boot.
//
// Run:  node migrate-coa-fix-types-v2.js
const sequelize = require('./config/db');
require('./models/associations');
const { fixCoaTypesV2 } = require('./utils/coaTypeFixV2');

async function migrate() {
  const result = await fixCoaTypesV2();
  console.log(
    `Fixed types v2: ${result.groupsUpdated} departments, ${result.ledgersUpdated} ledgers`
    + ` (${result.unchanged} already correct, ${result.skipped} skipped).`,
  );
  await sequelize.close();
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
