// server/migrate-land-building.js
// Land purchase schedule, building details (linked land or customer's land),
// and land sales. Adds columns and tables only. Never drops or rewrites data.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
//   node migrate-land-building.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const Project = require('./models/Project');

const PROJECT_COLUMNS = {
  areaValue: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
  areaUnit: { type: DataTypes.STRING(16), allowNull: true },
  sellerId: { type: DataTypes.INTEGER, allowNull: true },
  sellerName: { type: DataTypes.STRING, allowNull: true },
  purchasePrice: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingPaid: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingPosted: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  openingPaymentVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  deedStatus: { type: DataTypes.STRING(32), allowNull: true },
  deedDate: { type: DataTypes.STRING(16), allowNull: true },
  deedFile: { type: DataTypes.STRING, allowNull: true },
  dealNote: { type: DataTypes.TEXT, allowNull: true },
  landSource: { type: DataTypes.STRING(32), allowNull: true },
  linkedLandId: { type: DataTypes.INTEGER, allowNull: true },
  landownerId: { type: DataTypes.INTEGER, allowNull: true },
  landownerName: { type: DataTypes.STRING, allowNull: true },
  floors: { type: DataTypes.INTEGER, allowNull: true },
  parkingNote: { type: DataTypes.STRING, allowNull: true },
  parkingSpaces: { type: DataTypes.INTEGER, allowNull: true },
  totalUnits: { type: DataTypes.INTEGER, allowNull: true },
  landownerShareUnits: { type: DataTypes.INTEGER, allowNull: true },
};

async function tableExists(qi, table) {
  try {
    await qi.describeTable(table);
    return true;
  } catch {
    return false;
  }
}

async function addMissingColumns(qi, table, columns) {
  const existing = await qi.describeTable(table);
  for (const [name, spec] of Object.entries(columns)) {
    if (!existing[name]) {
      await qi.addColumn(table, name, spec);
      console.log(`Added ${table}.${name}`);
    } else {
      console.log(`${table}.${name} already exists`);
    }
  }
}

async function ensureInstallments(qi) {
  const table = 'land_purchase_installments';
  if (!(await tableExists(qi, table))) {
    await qi.createTable(table, {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      projectId: { type: DataTypes.INTEGER, allowNull: false },
      dueDate: { type: DataTypes.STRING(10), allowNull: false },
      amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      paidAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' },
      remindDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      remindedBefore: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      remindedDue: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      paidOn: { type: DataTypes.STRING(10), allowNull: true },
      note: { type: DataTypes.TEXT, allowNull: true },
      debitAccountId: { type: DataTypes.INTEGER, allowNull: true },
      creditAccountId: { type: DataTypes.INTEGER, allowNull: true },
      voucherId: { type: DataTypes.INTEGER, allowNull: true },
      paymentVoucherId: { type: DataTypes.INTEGER, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
    console.log(`Created ${table}`);
  } else {
    console.log(`${table} already exists`);
  }
  await addMissingColumns(qi, table, {
    projectId: { type: DataTypes.INTEGER, allowNull: true },
    dueDate: { type: DataTypes.STRING(10), allowNull: true },
    amount: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
    paidAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: true, defaultValue: 0 },
    status: { type: DataTypes.STRING(16), allowNull: true, defaultValue: 'pending' },
    remindDays: { type: DataTypes.INTEGER, allowNull: true, defaultValue: 1 },
    remindedBefore: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: false },
    remindedDue: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: false },
    paidOn: { type: DataTypes.STRING(10), allowNull: true },
    note: { type: DataTypes.TEXT, allowNull: true },
    debitAccountId: { type: DataTypes.INTEGER, allowNull: true },
    creditAccountId: { type: DataTypes.INTEGER, allowNull: true },
    voucherId: { type: DataTypes.INTEGER, allowNull: true },
    paymentVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  });
  const indexes = await qi.showIndex(table);
  if (!indexes.some((idx) => idx.name === 'land_purchase_installments_project')) {
    await qi.addIndex(table, ['projectId'], { name: 'land_purchase_installments_project' });
    console.log(`Indexed ${table}.projectId`);
  }
}

async function ensureLandSales(qi) {
  const table = 'land_sales';
  if (!(await tableExists(qi, table))) {
    await qi.createTable(table, {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      code: { type: DataTypes.STRING, allowNull: true, unique: true },
      projectId: { type: DataTypes.INTEGER, allowNull: false },
      date: { type: DataTypes.STRING(10), allowNull: true },
      buyerId: { type: DataTypes.INTEGER, allowNull: true },
      buyerName: { type: DataTypes.STRING, allowNull: true },
      saleArea: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
      areaUnit: { type: DataTypes.STRING(16), allowNull: true },
      whole: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      salePrice: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      received: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      due: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'agreed' },
      nextCollectionDate: { type: DataTypes.STRING(10), allowNull: true },
      note: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
    console.log(`Created ${table}`);
  } else {
    console.log(`${table} already exists`);
  }
  await addMissingColumns(qi, table, {
    code: { type: DataTypes.STRING, allowNull: true },
    projectId: { type: DataTypes.INTEGER, allowNull: true },
    date: { type: DataTypes.STRING(10), allowNull: true },
    buyerId: { type: DataTypes.INTEGER, allowNull: true },
    buyerName: { type: DataTypes.STRING, allowNull: true },
    saleArea: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
    areaUnit: { type: DataTypes.STRING(16), allowNull: true },
    whole: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: false },
    salePrice: { type: DataTypes.DECIMAL(14, 2), allowNull: true, defaultValue: 0 },
    received: { type: DataTypes.DECIMAL(14, 2), allowNull: true, defaultValue: 0 },
    due: { type: DataTypes.DECIMAL(14, 2), allowNull: true, defaultValue: 0 },
    status: { type: DataTypes.STRING(16), allowNull: true, defaultValue: 'agreed' },
    nextCollectionDate: { type: DataTypes.STRING(10), allowNull: true },
    note: { type: DataTypes.TEXT, allowNull: true },
  });
  const indexes = await qi.showIndex(table);
  if (!indexes.some((idx) => idx.name === 'land_sales_project')) {
    await qi.addIndex(table, ['projectId'], { name: 'land_sales_project' });
    console.log(`Indexed ${table}.projectId`);
  }
}

async function ensureReceipts(qi) {
  const table = 'land_sale_receipts';
  if (!(await tableExists(qi, table))) {
    await qi.createTable(table, {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      landSaleId: { type: DataTypes.INTEGER, allowNull: false },
      date: { type: DataTypes.STRING(10), allowNull: true },
      amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      voucherId: { type: DataTypes.INTEGER, allowNull: true },
      receiptVoucherId: { type: DataTypes.INTEGER, allowNull: true },
      note: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false },
    });
    console.log(`Created ${table}`);
  } else {
    console.log(`${table} already exists`);
  }
  await addMissingColumns(qi, table, {
    landSaleId: { type: DataTypes.INTEGER, allowNull: true },
    date: { type: DataTypes.STRING(10), allowNull: true },
    amount: { type: DataTypes.DECIMAL(14, 2), allowNull: true, defaultValue: 0 },
    voucherId: { type: DataTypes.INTEGER, allowNull: true },
    receiptVoucherId: { type: DataTypes.INTEGER, allowNull: true },
    note: { type: DataTypes.TEXT, allowNull: true },
  });
  const indexes = await qi.showIndex(table);
  if (!indexes.some((idx) => idx.name === 'land_sale_receipts_sale')) {
    await qi.addIndex(table, ['landSaleId'], { name: 'land_sale_receipts_sale' });
    console.log(`Indexed ${table}.landSaleId`);
  }
}

async function run() {
  const qi = sequelize.getQueryInterface();
  const raw = Project.getTableName();
  const table = typeof raw === 'string' ? raw : raw.tableName;
  if (!(await tableExists(qi, table))) {
    console.log(`${table} does not exist yet (server start creates it). Columns will be added once it does.`);
  } else {
    await addMissingColumns(qi, table, PROJECT_COLUMNS);
  }
  await ensureInstallments(qi);
  await ensureLandSales(qi);
  await ensureReceipts(qi);
  console.log('Done.');
}

module.exports = { run };

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
