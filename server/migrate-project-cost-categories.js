// Adds costCategory on ledger groups, accounts and expenses, creates the four
// project expense groups (Contractor & Services, Labour, Field Cash, Other
// Project Expenses), and maps obvious existing heads such as Site Labor into
// Labour. Safe to run more than once:
//   node migrate-project-cost-categories.js
require('dotenv').config();
require('./models/associations');
const sequelize = require('./config/db');
const { ensureProjectCostCategories } = require('./utils/ensureProjectCostCategories');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    const result = await ensureProjectCostCategories();
    console.log('Project cost categories ready.', result);
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
