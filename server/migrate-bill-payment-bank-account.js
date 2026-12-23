// Adds billpayments.bankAccountId so Purchase Order invoice payments can
// record which listed Bank / Cash in Hand account paid the bill.
// Safe to run more than once: node migrate-bill-payment-bank-account.js
require('dotenv').config();
const sequelize = require('./config/db');
const { ensureBillPaymentAccountColumn } = require('./utils/ensureBillPaymentAccount');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    await ensureBillPaymentAccountColumn();
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
