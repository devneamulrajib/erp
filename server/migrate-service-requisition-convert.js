// Run from the server/ folder:  node migrate-service-requisition-convert.js
//
// Adds convertedToWorkorderId / convertedToBillId on the service requisition
// table so an approved requisition can be turned into a contractor work order
// or bill once. Safe to run more than once.
require('dotenv').config();
const sequelize = require('./config/db');
const {
  findServiceRequisitionTable,
  ensureServiceRequisitionColumns,
} = require('./utils/ensureServiceRequisitionColumns');

async function migrate() {
  const table = await findServiceRequisitionTable();
  if (!table) {
    console.log('Service requisition table is not in this database yet. Nothing to migrate.');
    await sequelize.close();
    process.exit(0);
  }

  const result = await ensureServiceRequisitionColumns();
  if (!result.added.length) {
    console.log(`- ${table}: convert columns already exist, skipped`);
  } else {
    console.log(`Updated ${table}: ${result.added.join(', ')}`);
  }

  console.log('Migration finished.');
  await sequelize.close();
  process.exit(0);
}

migrate().catch(async (err) => {
  console.error('Migration failed:', err.message);
  try { await sequelize.close(); } catch { /* ignore */ }
  process.exit(1);
});
