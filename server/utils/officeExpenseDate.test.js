const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  dhakaTodayYmd,
  normalizeExpenseDate,
  formatDhakaDate,
} = require('./officeExpenseDate');

describe('office expense dates in Asia/Dhaka', () => {
  it('stores 2026-12-30 as 30 Dec 2026 in Asia/Dhaka', () => {
    const stored = normalizeExpenseDate('2026-12-30');
    assert.equal(stored.toISOString(), '2026-12-30T12:00:00.000Z');
    assert.equal(formatDhakaDate(stored), '30 Dec 2026');
    assert.equal(stored.getUTCMonth(), 11, 'December is month index 11');
  });

  it('keeps a UTC-midnight 30 Dec 2026 on 30 Dec in Asia/Dhaka', () => {
    assert.equal(formatDhakaDate('2026-12-30T00:00:00.000Z'), '30 Dec 2026');
    assert.equal(formatDhakaDate('2026-12-30T12:00:00.000Z'), '30 Dec 2026');
  });

  it('does not treat December as January', () => {
    const stored = normalizeExpenseDate('2026-12-30');
    assert.notEqual(formatDhakaDate(stored), '30 Jan 2026');
    assert.equal(formatDhakaDate(normalizeExpenseDate('2026-01-30')), '30 Jan 2026');
  });

  it('uses the Asia/Dhaka calendar day around the UTC boundary', () => {
    // 20:00 UTC on 30 Dec is already 02:00 on 31 Dec in Dhaka.
    assert.equal(dhakaTodayYmd(new Date('2026-12-30T20:00:00.000Z')), '2026-12-31');
    // 11:00 UTC on 30 Dec is 17:00 the same day in Dhaka.
    assert.equal(dhakaTodayYmd(new Date('2026-12-30T11:00:00.000Z')), '2026-12-30');
  });

  it('rejects a day that is not YYYY-MM-DD instead of guessing', () => {
    assert.throws(() => normalizeExpenseDate('30/12/2026'), /YYYY-MM-DD/);
    assert.throws(() => normalizeExpenseDate('2026-13-01'), /YYYY-MM-DD/);
    assert.throws(() => normalizeExpenseDate('2026-02-31'), /YYYY-MM-DD/);
  });
});
