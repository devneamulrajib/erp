// Backfill Office Expense heads from every expense ledger in Chart of Accounts.
// Creates a BudgetCategory (with default debit account) for every active
// expense ledger under any Expense group, at any depth, including groups such
// as Transportation & Communication Cost. Project-cost, income, asset,
// liability, contact, and payment accounts are skipped. Safe to run more than
// once:
//   node migrate-office-expense-all-expense-heads.js
require('dotenv').config();
require('./models/associations');
const sequelize = require('./config/db');
const { ensureOfficeExpenseHeads } = require('./utils/ensureOfficeExpenseHeads');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    const result = await ensureOfficeExpenseHeads();
    console.log('Office expense heads ready.', result);
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
