// Adds Bank / Cash account columns on flat and land sale receipts, and
// widens payment-method ENUMs so Bank can be stored. Safe to run more than once.
const sequelize = require('../config/db');

async function tableName(candidates) {
  const names = (Array.isArray(candidates) ? candidates : [candidates]).map((n) => String(n).toLowerCase());
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) IN (${names.map(() => '?').join(',')})`,
    { replacements: names }
  );
  return rows[0]?.name || null;
}

async function columnInfo(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, COLUMN_TYPE AS columnType
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] }
  );
  return rows[0] || null;
}

async function addColumn(table, column, sql) {
  if (await columnInfo(table, column)) return false;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${sql}`);
  console.log(`[migration] added ${table}.${column}`);
  return true;
}

async function widenMethodColumn(table, column) {
  const info = await columnInfo(table, column);
  if (!info) return false;
  const type = String(info.columnType || info.dataType || '').toLowerCase();
  if (type.includes('varchar') || type.includes('text')) return false;
  await sequelize.query(
    `ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` VARCHAR(20) NOT NULL DEFAULT 'Cash'`
  );
  console.log(`[migration] widened ${table}.${column} to VARCHAR so Bank can be stored`);
  return true;
}

async function ensureSalePaymentAccountColumns() {
  const flatsales = await tableName(['flatsales', 'FlatSales']);
  if (flatsales) {
    await widenMethodColumn(flatsales, 'paymentMethod');
    await addColumn(flatsales, 'bankAccountId', '`bankAccountId` INT NULL');
    await addColumn(flatsales, 'chequeDate', '`chequeDate` VARCHAR(10) NULL');
  }

  const instPays = await tableName(['flatsaleinstallmentpayments', 'FlatSaleInstallmentPayments']);
  if (instPays) {
    await widenMethodColumn(instPays, 'method');
    await addColumn(instPays, 'bankAccountId', '`bankAccountId` INT NULL');
    await addColumn(instPays, 'chequeDate', '`chequeDate` VARCHAR(10) NULL');
  }

  const landSales = await tableName(['land_sales', 'landsales']);
  if (landSales) {
    await addColumn(landSales, 'paymentMethod', "`paymentMethod` VARCHAR(20) NULL DEFAULT 'Cash'");
    await addColumn(landSales, 'bankAccountId', '`bankAccountId` INT NULL');
    await addColumn(landSales, 'chequeReceiptNo', '`chequeReceiptNo` VARCHAR(255) NULL');
    await addColumn(landSales, 'chequeDate', '`chequeDate` VARCHAR(10) NULL');
  }

  const landReceipts = await tableName(['land_sale_receipts', 'landsalereceipts']);
  if (landReceipts) {
    await addColumn(landReceipts, 'paymentMethod', "`paymentMethod` VARCHAR(20) NULL DEFAULT 'Cash'");
    await addColumn(landReceipts, 'bankAccountId', '`bankAccountId` INT NULL');
    await addColumn(landReceipts, 'chequeReceiptNo', '`chequeReceiptNo` VARCHAR(255) NULL');
    await addColumn(landReceipts, 'chequeDate', '`chequeDate` VARCHAR(10) NULL');
  }

  return true;
}

module.exports = { ensureSalePaymentAccountColumns };
