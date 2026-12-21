const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('hard cash receipt to handover with accounting sync', () => {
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

  it('records cash, holds pending handover, then hands over and posts vouchers', async (t) => {
    if (!ready) {
      t.skip('MySQL is not available');
      return;
    }
    const { Employee, EmployeeAdvance, Voucher } = require('../models/associations');
    const cashHandover = require('./cashHandover');
    const sequelize = require('../config/db');

    const employee = await Employee.create({
      name: 'Cash Test Employee',
      code: `CT${Date.now().toString().slice(-6)}`,
      status: 'Active',
    });
    const advance = await EmployeeAdvance.create({
      employeeId: employee.id,
      type: 'Advance Salary',
      amount: 4500,
      repaymentMonths: 1,
      monthlyDeduction: 4500,
      status: 'Pending',
    });

    const t1 = await sequelize.transaction();
    const received = await cashHandover.recordCashReceived({
      advance,
      employee,
      amount: 4500,
      paymentMode: 'Hard Cash',
      sourceNote: 'Office cash drawer',
      actorName: 'Test Admin',
      transaction: t1,
    });
    await t1.commit();
    assert.equal(received.advance.cashCustodyStatus, cashHandover.CUSTODY_PENDING);
    assert.equal(received.advance.status, 'Approved');
    assert.ok(received.voucher?.id);

    const t2 = await sequelize.transaction();
    const handed = await cashHandover.confirmHandover({
      advance: received.advance,
      employee,
      handedOverToEmployeeId: employee.id,
      handoverNote: 'Handed in person',
      ackRef: 'signed',
      ackConfirmed: true,
      actorName: 'Test Admin',
      transaction: t2,
    });
    await t2.commit();
    assert.equal(handed.advance.cashCustodyStatus, cashHandover.CUSTODY_HANDED);
    assert.equal(handed.advance.status, 'Disbursed');

    const vouchers = await Voucher.findAll({
      where: { sourceType: 'employee_advance_cash', sourceId: advance.id },
    });
    assert.equal(vouchers.length, 2);
    assert.ok(vouchers.every((v) => v.status === 'approved'));
  });
});
