// Adds Flat / Project columns used by the availability board and auto-generate
// flow. Looks up the live table names so it works on cPanel MySQL whether the
// tables are `flats`/`projects` or `Flats`/`Projects`. Safe to run more than once.
//   node migrate-flat-inventory-board.js
require('dotenv').config();
const sequelize = require('./config/db');

const FLAT_CANDIDATES = ['flats', 'Flats', 'flat', 'Flat'];
const PROJECT_CANDIDATES = ['projects', 'Projects', 'project', 'Project'];

async function listTables() {
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name
       FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = DATABASE()`,
  );
  if (rows.length) return rows.map((r) => r.name);
  const [shown] = await sequelize.query('SHOW TABLES');
  return shown.map((row) => Object.values(row)[0]);
}

function findTable(tables, candidates, fallbackHint) {
  const lower = new Map(tables.map((name) => [String(name).toLowerCase(), name]));
  for (const candidate of candidates) {
    if (lower.has(candidate.toLowerCase())) return lower.get(candidate.toLowerCase());
  }
  const hint = String(fallbackHint || '').toLowerCase();
  const hit = tables.find((name) => String(name).toLowerCase() === hint);
  return hit || null;
}

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, DATA_TYPE AS dataType
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = :table
        AND COLUMN_NAME = :column`,
    { replacements: { table, column } },
  );
  return rows[0] || null;
}

async function addColumn(table, column, ddl) {
  if (await columnInfo(table, column)) {
    console.log(`- ${table}.${column} already exists`);
    return;
  }
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
  console.log(`+ ${table}.${column}`);
}

async function ensureHoldStatus(table) {
  const info = await columnInfo(table, 'status');
  if (!info) {
    console.log(`- ${table}.status missing, skipped Hold`);
    return;
  }
  const type = String(info.type || '');
  if (/hold/i.test(type)) {
    console.log(`- ${table}.status already allows Hold`);
    return;
  }
  if (String(info.dataType).toLowerCase() === 'enum') {
    await sequelize.query(
      `ALTER TABLE \`${table}\` MODIFY COLUMN \`status\` ENUM('Available','Booked','Sold','Hold') NOT NULL DEFAULT 'Available'`,
    );
    console.log(`+ ${table}.status now includes Hold`);
    return;
  }
  console.log(`- ${table}.status is ${info.dataType}, Hold can be stored as text`);
}

async function run() {
  const tables = await listTables();
  const flatTable = findTable(tables, FLAT_CANDIDATES, 'flats');
  const projectTable = findTable(tables, PROJECT_CANDIDATES, 'projects');

  if (!flatTable) {
    console.log('Flat table not found yet (server start creates it). Columns will be added once it exists.');
  } else {
    console.log(`Using Flat table: ${flatTable}`);
    await addColumn(flatTable, 'block', '`block` VARCHAR(64) NULL');
    await addColumn(flatTable, 'floorNumber', '`floorNumber` INT NULL');
    await addColumn(flatTable, 'unitPosition', '`unitPosition` INT NULL');
    await addColumn(flatTable, 'roadNo', '`roadNo` INT NULL');
    await addColumn(flatTable, 'plotSize', '`plotSize` FLOAT NULL');
    await addColumn(flatTable, 'plotSizeUnit', '`plotSizeUnit` VARCHAR(16) NULL');
    await addColumn(flatTable, 'isCorner', '`isCorner` TINYINT(1) NULL DEFAULT 0');
    await ensureHoldStatus(flatTable);
  }

  if (!projectTable) {
    console.log('Project table not found yet (server start creates it). Columns will be added once it exists.');
  } else {
    console.log(`Using Project table: ${projectTable}`);
    await addColumn(projectTable, 'unitsPerFloor', '`unitsPerFloor` INT NULL');
    await addColumn(projectTable, 'blocks', '`blocks` VARCHAR(128) NULL');
    await addColumn(projectTable, 'totalPlots', '`totalPlots` INT NULL');
    await addColumn(projectTable, 'roads', '`roads` INT NULL');
    await addColumn(projectTable, 'defaultSize', '`defaultSize` FLOAT NULL');
    await addColumn(projectTable, 'defaultRate', '`defaultRate` FLOAT NULL');
    await addColumn(projectTable, 'defaultParkingCharge', '`defaultParkingCharge` FLOAT NULL');
    await addColumn(projectTable, 'defaultUtilityCharge', '`defaultUtilityCharge` FLOAT NULL');
    await addColumn(projectTable, 'plotSizeUnit', '`plotSizeUnit` VARCHAR(16) NULL');
  }

  console.log('Done.');
}

module.exports = { run, findTable };

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
