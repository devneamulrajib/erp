// Auto-posting, expense approval, investor cash, and report filters.
// Pure tests: no MySQL required.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isPostedStatus,
  postedVoucherWhere,
  sourceRef,
  expenseLines,
  isBalanced,
} = require('./doubleEntry');
const { expenseShouldPost } = require('./operationalPosting');
const { receivedCash, completedPayments } = require('./investorCalculations');
const { projectRecordWhere } = require('./projectLink');
const { Op } = require('sequelize');

describe('report posting filter', () => {
  it('treats approved and legacy null status as posted', () => {
    assert.equal(isPostedStatus('approved'), true);
    assert.equal(isPostedStatus(null), true);
    assert.equal(isPostedStatus(''), true);
  });

  it('keeps pending and rejected vouchers out of financial reports', () => {
    assert.equal(isPostedStatus('pending'), false);
    assert.equal(isPostedStatus('rejected'), false);
  });

  it('builds a where clause that keeps approved and null-status rows', () => {
    const where = postedVoucherWhere({ type: 'Payment' });
    assert.equal(where.type, 'Payment');
    assert.deepEqual(where[Op.and][0][Op.or], [{ status: 'approved' }, { status: null }]);
  });
});

describe('idempotent source tracking', () => {
  it('normalises the source key used to replace an existing voucher', () => {
    assert.deepEqual(sourceRef({ sourceType: 'expense', sourceId: '12' }), {
      sourceType: 'expense',
      sourceId: 12,
      sourceKey: 'main',
    });
    assert.equal(sourceRef({ sourceType: 'purchase', sourceId: 4, sourceKey: 'pay:9' }).sourceKey, 'pay:9');
  });
});

describe('expense approval and bank posting', () => {
  it('posts an expense voucher only after the expense is approved', () => {
    assert.equal(expenseShouldPost({ status: 'pending' }), false);
    assert.equal(expenseShouldPost({ status: 'rejected' }), false);
    assert.equal(expenseShouldPost({ status: 'approved' }), true);
  });

  it('builds a balanced Spent On / Paid From pair for an approved expense', () => {
    const lines = expenseLines({ spentOn: 11, paidFrom: 22, amount: 1750 });
    assert.equal(isBalanced(lines), true);
    assert.equal(lines[0].debit, 1750);
    assert.equal(lines[1].credit, 1750);
  });
});

describe('investor received cash and completed payouts', () => {
  it('uses InvestmentReceipt totals instead of the promised principal', () => {
    assert.equal(receivedCash([{ amount: 40000 }, { amount: 10000 }], 100000), 50000);
  });

  it('falls back to principal only when no receipt rows exist yet', () => {
    assert.equal(receivedCash([], 100000), 100000);
  });

  it('counts only completed investor payouts', () => {
    const rows = completedPayments([
      { amount: 1000, status: 'completed', principalPaid: 1000, profitPaid: 0 },
      { amount: 500, status: 'pending', principalPaid: 0, profitPaid: 500 },
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amount, 1000);
  });
});

describe('project id links', () => {
  it('matches a project by id or the legacy name so a rename does not hide history', () => {
    const where = projectRecordWhere({ id: 7, name: 'Lake View' });
    assert.deepEqual(where[Op.or], [{ projectId: 7 }, { project: 'Lake View' }]);
  });
});
