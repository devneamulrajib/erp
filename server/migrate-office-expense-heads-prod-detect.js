// Re-scan Chart of Accounts with production-tolerant expense detection.
// User-created groups often have no parent and store section as the group
// name, so a ledger such as Convenyence (code 6003) under Transportation &
// Communication Cost was skipped. Safe to run more than once:
//   node migrate-office-expense-heads-prod-detect.js
require('dotenv').config();
require('./models/associations');
const sequelize = require('./config/db');
const { ensureOfficeExpenseHeads } = require('./utils/ensureOfficeExpenseHeads');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    const result = await ensureOfficeExpenseHeads({ diagnose: true });
    console.log('Office expense heads ready.', {
      created: result.created,
      linked: result.linked,
      total: result.total,
    });
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
