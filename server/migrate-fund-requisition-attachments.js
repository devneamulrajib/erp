// server/migrate-fund-requisition-attachments.js
// Adds FundRequisitions.attachments (JSON list of uploaded bill/receipt files).
// Safe to run more than once. Run once:  node migrate-fund-requisition-attachments.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const FundRequisition = require('./models/FundRequisition');

async function run() {
  const qi = sequelize.getQueryInterface();
  const table = FundRequisition.getTableName();
  const existing = await qi.describeTable(table);
  if (existing.attachments) {
    console.log(`${table}.attachments already exists, skipping`);
  } else {
    await qi.addColumn(table, 'attachments', { type: DataTypes.TEXT, allowNull: true });
    console.log(`Added ${table}.attachments`);
  }
  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
