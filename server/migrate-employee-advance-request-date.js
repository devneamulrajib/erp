// Ensures employee_advances.requestDate exists and fills any blank dates from
// createdAt. A date that is already stored is left as it is.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

async function run() {
  const qi = sequelize.getQueryInterface();
  const tables = (await qi.showAllTables()).map((t) => (
    typeof t === 'string' ? t : t.tableName || Object.values(t)[0]
  )).map((name) => String(name).toLowerCase());

  if (!tables.includes('employee_advances')) {
    console.log('employee_advances does not exist yet, skipping');
    process.exit(0);
  }

  const cols = await qi.describeTable('employee_advances');
  if (!cols.requestDate) {
    await qi.addColumn('employee_advances', 'requestDate', { type: DataTypes.DATEONLY, allowNull: true });
    console.log('Added employee_advances.requestDate');
  } else {
    console.log('employee_advances.requestDate already exists, skipping');
  }

  const [result] = await sequelize.query(
    `UPDATE employee_advances
     SET requestDate = DATE(createdAt)
     WHERE requestDate IS NULL AND createdAt IS NOT NULL`
  );
  const changed = result?.affectedRows ?? result?.changedRows ?? 0;
  console.log(`Backfilled requestDate from createdAt on ${changed} row(s)`);

  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
