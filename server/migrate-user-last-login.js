// server/migrate-user-last-login.js
// Adds users.lastLogin (shown as "Last login" in Settings > Team Members).
// Safe to run more than once. Run once:  node migrate-user-last-login.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const User = require('./models/User');

async function run() {
  const qi = sequelize.getQueryInterface();
  const table = User.getTableName();
  const existing = await qi.describeTable(table);
  if (existing.lastLogin) {
    console.log(`${table}.lastLogin already exists, skipping`);
  } else {
    await qi.addColumn(table, 'lastLogin', { type: DataTypes.DATE, allowNull: true });
    console.log(`Added ${table}.lastLogin`);
  }
  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
