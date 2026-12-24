// Recompute stored bill / PO header totals from qty × rate line amounts.
// Only unpaid and partially paid bills are updated. Safe to run more than once:
//   node migrate-bill-item-totals.js
require('dotenv').config();
const sequelize = require('./config/db');
const { repairMismatchedBillTotals } = require('./utils/repairBillTotals');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    require('./models/associations');
    const result = await repairMismatchedBillTotals();
    console.log('Migration complete.', result);
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
