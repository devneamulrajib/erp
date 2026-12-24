// Adds closedAt, workFinishedAt and sellingFinishedAt on projects, and
// settlementProfitShare on investments, so a finished project can settle
// investors and be marked Completed.
// Safe to run more than once: node migrate-project-closeout.js
require('dotenv').config();
const sequelize = require('./config/db');
const { ensureProjectCloseoutColumns } = require('./utils/ensureProjectCloseout');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    await ensureProjectCloseoutColumns();
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
