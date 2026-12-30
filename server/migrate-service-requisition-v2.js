// Run from the server/ folder:  node migrate-service-requisition-v2.js
//
// Brings the service requisition table in line with models/ServiceRequisition.js.
// Safe to run more than once: it only adds columns that are missing.
// This is also what fixes:  Unknown column 'ServiceRequisition.supplierId'
//
// The live table is lowercase (`servicerequisitions`). Older copies of this
// script looked for `ServiceRequisitions` and exited before adding supplierId.
require('dotenv').config();
const sequelize = require('./config/db');
const { ensureServiceRequisitionColumns } = require('./utils/ensureServiceRequisitionColumns');

async function migrate() {
  const result = await ensureServiceRequisitionColumns();
  if (!result.table) {
    console.log('Service requisition table is not in this database yet. Nothing to migrate.');
  } else if (!result.added.length) {
    console.log(`- ${result.table}: already matches the model, skipped`);
  } else {
    console.log(`Updated ${result.table}: ${result.added.join(', ')}`);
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
