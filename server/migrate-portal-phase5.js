// Phase 5 portal schema: accountType isolation + employee-origin columns.
// Safe to re-run. Verifies the exact Sequelize table names before altering.
//   node migrate-portal-phase5.js
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

const EXPECTED_TABLES = {
  PortalRequest: 'portalrequests',
  Notification: 'notifications',
  MaterialRequisition: 'materialrequisitions',
  ServiceRequisition: 'servicerequisitions',
  FundRequisition: 'fundrequisitions',
  Expense: 'expenses',
};

async function tableExists(qi, table) {
  const tables = await qi.showAllTables();
  const names = tables.map((t) => (typeof t === 'string' ? t : t.tableName || t.name)).map((n) => String(n).toLowerCase());
  return names.includes(String(table).toLowerCase());
}

async function addColumnSafe(qi, table, column, def) {
  const desc = await qi.describeTable(table);
  if (desc[column]) {
    console.log(`Skipped ${table}.${column} (already exists)`);
    return;
  }
  await qi.addColumn(table, column, def);
  console.log(`Added ${table}.${column}`);
}

(async () => {
  await sequelize.authenticate();
  const models = require('./models/associations');
  const qi = sequelize.getQueryInterface();

  for (const [modelName, expected] of Object.entries(EXPECTED_TABLES)) {
    const model = models[modelName];
    if (!model) throw new Error(`Model ${modelName} is not exported from associations`);
    const raw = model.getTableName();
    const actual = String(typeof raw === 'string' ? raw : raw.tableName).toLowerCase();
    if (actual !== expected) {
      throw new Error(`Table name mismatch for ${modelName}: Sequelize reports "${actual}", expected "${expected}"`);
    }
    if (!(await tableExists(qi, expected))) {
      console.log(`Table ${expected} does not exist yet — sequelize.sync() will create it.`);
    } else {
      console.log(`Verified table ${expected} for ${modelName}`);
    }
  }

  await sequelize.sync();

  if (await tableExists(qi, 'portalrequests')) {
    await addColumnSafe(qi, 'portalrequests', 'accountType', {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'customer',
    });
    try {
      await sequelize.query(`
        ALTER TABLE portalrequests
        MODIFY COLUMN status ENUM(
          'Submitted','Under Review','Approved','Rejected','Processing','Completed',
          'Pending','In Progress','Resolved'
        ) NOT NULL DEFAULT 'Pending'
      `);
      console.log('Updated portalrequests.status enum');
    } catch (err) {
      console.log('portalrequests.status enum:', err.message);
    }
    await sequelize.query(`UPDATE portalrequests SET accountType = 'customer' WHERE accountType IS NULL OR accountType = ''`);
    await sequelize.query(`UPDATE portalrequests SET status = 'Pending' WHERE status = 'Submitted'`);
  }

  if (await tableExists(qi, 'notifications')) {
    await addColumnSafe(qi, 'notifications', 'accountType', {
      type: DataTypes.STRING(32),
      allowNull: true,
    });
    await sequelize.query(`UPDATE notifications SET accountType = audience WHERE accountType IS NULL OR accountType = ''`);
  }

  const employeeCols = [
    ['materialrequisitions', 'requestedByEmployeeId'],
    ['servicerequisitions', 'requestedByEmployeeId'],
    ['fundrequisitions', 'requestedByEmployeeId'],
    ['expenses', 'requestedByEmployeeId'],
  ];
  for (const [table, column] of employeeCols) {
    if (await tableExists(qi, table)) {
      await addColumnSafe(qi, table, column, { type: DataTypes.INTEGER, allowNull: true });
    }
  }

  console.log('Phase 5 portal migration complete.');
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
