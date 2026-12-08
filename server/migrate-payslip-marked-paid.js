// Records a salary month as already paid without a cash voucher or budget expense.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
//   pay_slips.markedPaid
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

async function run() {
  const qi = sequelize.getQueryInterface();
  const cols = await qi.describeTable('pay_slips');
  if (!cols.markedPaid) {
    await qi.addColumn('pay_slips', 'markedPaid', {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    console.log('Added pay_slips.markedPaid');
  } else {
    console.log('pay_slips.markedPaid already exists, skipping');
  }
  console.log('Done.');
  await sequelize.close();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('Migration failed:', err);
  try { await sequelize.close(); } catch { /* ignore */ }
  process.exit(1);
});
