// Hard-cash advance/loan custody + daily admin report settings/archive.
// Checks exact Sequelize table names before creating tables or columns.
// Safe to run more than once: node migrate-cash-handover-and-daily-report.js
require('dotenv').config();
const sequelize = require('./config/db');
const { DataTypes } = require('sequelize');

require('./models/associations');
const EmployeeAdvance = require('./models/EmployeeAdvance');
const EmployeeAdvanceCashEvent = require('./models/EmployeeAdvanceCashEvent');
const ErpSetting = require('./models/ErpSetting');
const DailyAdminReport = require('./models/DailyAdminReport');

const ADVANCE_COLUMNS = {
  paymentMode: { type: DataTypes.STRING(30), allowNull: true },
  cashCustodyStatus: { type: DataTypes.STRING(60), allowNull: true },
  cashReceivedAmount: { type: DataTypes.FLOAT, allowNull: true },
  cashReceivedBy: { type: DataTypes.STRING(120), allowNull: true },
  cashReceivedAt: { type: DataTypes.DATE, allowNull: true },
  cashSourceNote: { type: DataTypes.STRING(250), allowNull: true },
  cashReceiptNumber: { type: DataTypes.STRING(60), allowNull: true },
  cashReceiptVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  handedOverBy: { type: DataTypes.STRING(120), allowNull: true },
  handedOverAt: { type: DataTypes.DATE, allowNull: true },
  handedOverToEmployeeId: { type: DataTypes.INTEGER, allowNull: true },
  handoverNote: { type: DataTypes.STRING(250), allowNull: true },
  handoverAckRef: { type: DataTypes.STRING(120), allowNull: true },
  handoverAckConfirmed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  handoverVoucherId: { type: DataTypes.INTEGER, allowNull: true },
};

function tableList(raw) {
  return (raw || []).map((t) => (typeof t === 'string' ? t : t.tableName || Object.values(t)[0]))
    .map((name) => String(name));
}

async function ensureTable(qi, tables, Model) {
  const table = String(Model.getTableName());
  const found = tables.find((t) => t.toLowerCase() === table.toLowerCase());
  if (!found) {
    await Model.sync();
    console.log(`Created ${table}`);
    tables.push(table);
    return table;
  }
  if (found !== table) {
    console.log(`Table name on disk is "${found}", Sequelize expects "${table}"`);
  }
  const existing = await qi.describeTable(found);
  for (const [name, attr] of Object.entries(Model.rawAttributes)) {
    if (existing[name] || name === 'id') continue;
    await qi.addColumn(found, name, {
      type: attr.type,
      allowNull: attr.allowNull !== false,
      defaultValue: attr.defaultValue,
    });
    console.log(`  + ${found}.${name}`);
  }
  console.log(`${found} already exists, checked columns`);
  return found;
}

async function run() {
  const qi = sequelize.getQueryInterface();
  const tables = tableList(await qi.showAllTables());
  console.log('Verified tables:', tables.filter((t) => /advance|setting|daily_admin|voucher/i.test(t)).join(', ') || '(none matched)');

  const advanceTable = String(EmployeeAdvance.getTableName());
  const advanceFound = tables.find((t) => t.toLowerCase() === advanceTable.toLowerCase());
  if (!advanceFound) {
    console.log(`${advanceTable} does not exist yet, skipping advance columns`);
  } else {
    if (advanceFound !== advanceTable) {
      throw new Error(`Expected Sequelize table "${advanceTable}" but found "${advanceFound}"`);
    }
    const cols = await qi.describeTable(advanceTable);
    for (const [name, spec] of Object.entries(ADVANCE_COLUMNS)) {
      if (cols[name]) {
        console.log(`${advanceTable}.${name} already exists, skipping`);
        continue;
      }
      await qi.addColumn(advanceTable, name, spec);
      console.log(`Added ${advanceTable}.${name}`);
    }
  }

  await ensureTable(qi, tables, EmployeeAdvanceCashEvent);
  await ensureTable(qi, tables, ErpSetting);
  await ensureTable(qi, tables, DailyAdminReport);

  const reportTable = String(DailyAdminReport.getTableName());
  const indexes = await qi.showIndex(reportTable).catch(() => []);
  if (!indexes.some((i) => i.unique && (i.fields || []).some((f) => (f.attribute || f.name) === 'reportDate'))) {
    try {
      await qi.addIndex(reportTable, ['reportDate'], { unique: true, name: 'daily_admin_reports_report_date' });
      console.log('  + unique index daily_admin_reports_report_date');
    } catch (err) {
      console.log('Index daily_admin_reports_report_date:', err.message);
    }
  }

  console.log('Done.');
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });
