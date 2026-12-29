// Adds rejected / rejectReason on materialrequisitions and servicerequisitions.
// Safe to re-run.
//   node migrate-requisition-reject.js
require('dotenv').config();
const sequelize = require('./config/db');
const { ensureRequisitionRejectColumns } = require('./utils/ensureRequisitionRejectColumns');

async function run() {
  await sequelize.authenticate();
  await ensureRequisitionRejectColumns();
  console.log('Requisition reject columns are in place.');
  await sequelize.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
