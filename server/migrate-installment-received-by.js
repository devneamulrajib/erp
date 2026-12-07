// server/migrate-installment-received-by.js
// Adds FlatSaleInstallmentPayments.receivedBy (shown on the money receipt).
// Safe to run more than once. Run once:  node migrate-installment-received-by.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const FlatSaleInstallmentPayment = require('./models/FlatSaleInstallmentPayment');

async function run() {
  const qi = sequelize.getQueryInterface();
  const table = FlatSaleInstallmentPayment.getTableName();
  const existing = await qi.describeTable(table);
  if (existing.receivedBy) {
    console.log(`${table}.receivedBy already exists, skipping`);
  } else {
    await qi.addColumn(table, 'receivedBy', { type: DataTypes.STRING, allowNull: true });
    console.log(`Added ${table}.receivedBy`);
  }
  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
