const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

describe('service requisition supplierId migration', () => {
  let ready = false;

  before(async () => {
    try {
      require('../models/associations');
      const sequelize = require('../config/db');
      await sequelize.authenticate();
      await sequelize.sync();
      ready = true;
    } catch {
      ready = false;
    }
  });

  it('points at the real lowercase table and stays idempotent', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const sequelize = require('../config/db');
    const {
      findServiceRequisitionTable,
      ensureServiceRequisitionColumns,
    } = require('./ensureServiceRequisitionColumns');

    const table = await findServiceRequisitionTable();
    assert.ok(table, 'expected a service requisition table');
    assert.equal(String(table).toLowerCase().includes('service'), true);
    assert.notEqual(table, 'ServiceRequisitions');

    const first = await ensureServiceRequisitionColumns();
    assert.equal(first.table, table);
    const second = await ensureServiceRequisitionColumns();
    assert.deepEqual(second.added, []);

    const [cols] = await sequelize.query(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'supplierId'`,
      { replacements: [table] },
    );
    assert.equal(cols.length, 1);

    const migrated = spawnSync(process.execPath, ['migrate-service-requisition-v2.js'], {
      cwd: path.join(__dirname, '..'),
      encoding: 'utf8',
      env: process.env,
    });
    assert.equal(migrated.status, 0, migrated.stderr || migrated.stdout);
    assert.match(migrated.stdout, /Migration finished/);
    assert.doesNotMatch(migrated.stdout + migrated.stderr, /Could not find table "ServiceRequisitions"/);
  });
});
