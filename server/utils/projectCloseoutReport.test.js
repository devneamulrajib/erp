const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { collectionsByMonth, landAmountFromCosting } = require('./projectCloseoutReport');

describe('project closeout report helpers', () => {
  it('groups collected revenue by month', () => {
    const rows = collectionsByMonth([
      { kind: 'revenue', date: '2026-01-12', amount: 100, settled: 40 },
      { kind: 'revenue', date: '2026-01-28', amount: 50, settled: 50 },
      { kind: 'cost', date: '2026-01-15', amount: 20, settled: 20 },
      { kind: 'revenue', date: '2026-02-02', amount: 80, settled: 10 },
    ]);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].month, '2026-01');
    assert.equal(rows[0].billed, 150);
    assert.equal(rows[0].collected, 90);
    assert.equal(rows[1].collected, 10);
  });

  it('picks land purchase lines out of costing without changing the P&L total', () => {
    const land = landAmountFromCosting({
      lines: [
        { item: 'Land purchase', amount: 8000000 },
        { item: 'Cement', amount: 120000 },
        { subcategory: 'Land purchase payment', amount: 200000 },
      ],
    });
    assert.equal(land, 8200000);
  });
});
