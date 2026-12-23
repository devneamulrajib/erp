// Adds bankAccountId (and related payment fields) on Flat/Land sale booking
// payments and installment collections so money can land in a listed
// Bank or Cash in Hand account.
// Safe to run more than once: node migrate-sale-payment-bank-account.js
require('dotenv').config();
const sequelize = require('./config/db');
const { ensureSalePaymentAccountColumns } = require('./utils/ensureSalePaymentAccount');

async function run() {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected');
    await sequelize.sync();
    await ensureSalePaymentAccountColumns();
    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
