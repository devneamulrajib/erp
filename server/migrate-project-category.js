// server/migrate-project-category.js
// Adds Projects.category (Building | Land) for the simplified project form.
// Existing projects become Building so current records keep working.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
//   node migrate-project-category.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const Project = require('./models/Project');

async function run() {
  const qi = sequelize.getQueryInterface();
  const raw = Project.getTableName();
  const table = typeof raw === 'string' ? raw : raw.tableName;

  let existing;
  try {
    existing = await qi.describeTable(table);
  } catch (err) {
    console.log(`${table} does not exist yet (server start creates it with category). ${err.message}`);
    process.exit(0);
  }

  if (!existing.category) {
    await qi.addColumn(table, 'category', {
      type: DataTypes.STRING(32),
      allowNull: true,
      defaultValue: 'Building',
    });
    console.log(`Added ${table}.category`);
  } else {
    console.log(`${table}.category already exists`);
  }

  const [result] = await sequelize.query(
    `UPDATE \`${table}\` SET \`category\` = 'Building' WHERE \`category\` IS NULL OR \`category\` = ''`
  );
  const changed = result && (result.affectedRows || result.changedRows || 0);
  console.log(`Existing projects set to Building where category was empty (${changed} row(s) updated).`);
  console.log('Done.');
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
