// Site Manager portal + goods receipts (GRN) against purchase orders.
// Safe to re-run: creates missing tables and adds missing columns only.
const sequelize = require('./config/db');

async function tableExists(table) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table`,
    { replacements: { table } },
  );
  return Number(rows[0]?.n) > 0;
}

async function columnExists(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :column`,
    { replacements: { table, column } },
  );
  return Number(rows[0]?.n) > 0;
}

async function addColumnIfMissing(table, column, definition) {
  if (!(await tableExists(table))) {
    console.log(`Skip ${table}.${column}: table missing`);
    return;
  }
  if (await columnExists(table, column)) {
    console.log(`Skip ${table}.${column}: already exists`);
    return;
  }
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${definition}`);
  console.log(`Added ${table}.${column}`);
}

async function createTableIfMissing(table, sql) {
  if (await tableExists(table)) {
    console.log(`Skip table ${table}: already exists`);
    return;
  }
  await sequelize.query(sql);
  console.log(`Created table ${table}`);
}

async function migrate() {
  console.log('--- Site Manager + GRN migration ---');

  await createTableIfMissing('site_managers', `
    CREATE TABLE site_managers (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(40) NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      photo VARCHAR(255) NULL,
      phone VARCHAR(50) NULL,
      email VARCHAR(120) NULL,
      nid VARCHAR(80) NULL,
      address TEXT NULL,
      joiningDate DATE NULL,
      emergencyContactName VARCHAR(255) NULL,
      emergencyContactPhone VARCHAR(50) NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      notes TEXT NULL,
      portal_access TINYINT(1) NOT NULL DEFAULT 1,
      portal_username VARCHAR(100) NULL UNIQUE,
      portal_password VARCHAR(255) NULL,
      portal_last_login DATETIME NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL
    )
  `);

  await createTableIfMissing('site_manager_assignments', `
    CREATE TABLE site_manager_assignments (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      siteManagerId INT NOT NULL,
      projectId INT NOT NULL,
      siteId INT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      INDEX idx_sma_manager (siteManagerId),
      INDEX idx_sma_project (projectId)
    )
  `);

  await createTableIfMissing('goods_receipts', `
    CREATE TABLE goods_receipts (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(40) NULL UNIQUE,
      purchaseOrderId INT NOT NULL,
      siteManagerId INT NULL,
      projectId INT NULL,
      siteId INT NULL,
      supplierId INT NULL,
      receivedDate DATE NOT NULL,
      challanNo VARCHAR(80) NULL,
      vehicleNo VARCHAR(80) NULL,
      notes TEXT NULL,
      photo VARCHAR(255) NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'Pending',
      overReceipt TINYINT(1) NOT NULL DEFAULT 0,
      rejectReason VARCHAR(255) NULL,
      approvedBy VARCHAR(120) NULL,
      approvedAt DATETIME NULL,
      addedBy VARCHAR(120) NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      INDEX idx_grn_po (purchaseOrderId),
      INDEX idx_grn_manager (siteManagerId),
      INDEX idx_grn_status (status)
    )
  `);

  await createTableIfMissing('goods_receipt_items', `
    CREATE TABLE goods_receipt_items (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      goodsReceiptId INT NOT NULL,
      purchaseOrderItemId INT NOT NULL,
      itemId INT NULL,
      itemName VARCHAR(255) NULL,
      unit VARCHAR(40) NULL,
      orderedQty DECIMAL(14,2) NOT NULL DEFAULT 0,
      previouslyReceivedQty DECIMAL(14,2) NOT NULL DEFAULT 0,
      receivedQty DECIMAL(14,2) NOT NULL DEFAULT 0,
      acceptedQty DECIMAL(14,2) NOT NULL DEFAULT 0,
      rejectedQty DECIMAL(14,2) NOT NULL DEFAULT 0,
      rejectReason VARCHAR(255) NULL,
      notes VARCHAR(255) NULL,
      rate DECIMAL(14,2) NOT NULL DEFAULT 0,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL,
      INDEX idx_gri_receipt (goodsReceiptId),
      INDEX idx_gri_poi (purchaseOrderItemId)
    )
  `);

  await addColumnIfMissing('bills', 'paymentOverrideReason', 'paymentOverrideReason VARCHAR(255) NULL');
  await addColumnIfMissing('bills', 'paymentOverrideBy', 'paymentOverrideBy VARCHAR(120) NULL');
  await addColumnIfMissing('bills', 'paymentOverrideAt', 'paymentOverrideAt DATETIME NULL');

  console.log('Site Manager + GRN migration completed.');
}

migrate()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
