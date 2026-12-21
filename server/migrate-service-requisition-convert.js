// Run from the server/ folder:  node migrate-service-requisition-convert.js
//
// Adds convertedToWorkorderId / convertedToBillId on ServiceRequisitions so an
// approved requisition can be turned into a contractor work order or bill once.
// Safe to run more than once: it only adds columns that are missing.
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');

const TABLE = 'servicerequisitions';

const COLUMNS = {
  convertedToWorkorderId: { type: DataTypes.INTEGER, allowNull: true },
  convertedToBillId: { type: DataTypes.INTEGER, allowNull: true },
};

async function migrate() {
  const qi = sequelize.getQueryInterface();

  let existing;
  try {
    existing = await qi.describeTable(TABLE);
  } catch (err) {
    try {
      existing = await qi.describeTable('ServiceRequisitions');
    } catch (err2) {
      console.error(
        `Could not find table "${TABLE}" or "ServiceRequisitions". Run node check-table-names.js to see the real name.`,
      );
      process.exit(1);
    }
  }

  const tableName = existing ? (await qi.describeTable(TABLE).then(() => TABLE).catch(() => 'ServiceRequisitions')) : TABLE;

  for (const [name, definition] of Object.entries(COLUMNS)) {
    if (existing[name]) {
      console.log(`- ${name}: already exists, skipped`);
      continue;
    }
    await qi.addColumn(tableName, name, definition);
    console.log(`+ ${name}: added`);
  }

  console.log('Migration finished.');
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
