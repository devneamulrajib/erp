const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  milestoneStatus,
  sellingClosed,
  hideFromNewBooking,
  isUnsoldUnit,
} = require('./projectMilestones');

describe('project milestone status', () => {
  it('stays Active until a milestone is set', () => {
    assert.equal(milestoneStatus({ status: 'Active' }), 'Active');
  });

  it('shows Work finished or Selling finished independently', () => {
    assert.equal(milestoneStatus({ status: 'Active', workFinishedAt: '2026-12-24' }), 'Work finished');
    assert.equal(milestoneStatus({ status: 'Active', sellingFinishedAt: '2026-12-24' }), 'Selling finished');
  });

  it('returns to Active when both milestones are set so both badges can show', () => {
    assert.equal(milestoneStatus({
      status: 'Active',
      workFinishedAt: '2026-12-20',
      sellingFinishedAt: '2026-12-24',
    }), 'Active');
  });

  it('is Completed after closeout', () => {
    assert.equal(milestoneStatus({ status: 'Completed', closedAt: '2026-12-24' }), 'Completed');
  });

  it('hides Available and Hold units from new booking after selling is finished', () => {
    const project = { sellingFinishedAt: '2026-12-24' };
    assert.equal(sellingClosed(project), true);
    assert.equal(isUnsoldUnit({ status: 'Available' }), true);
    assert.equal(hideFromNewBooking({ status: 'Available' }, project), true);
    assert.equal(hideFromNewBooking({ status: 'Hold' }, project), true);
    assert.equal(hideFromNewBooking({ status: 'Booked' }, project), false);
    assert.equal(hideFromNewBooking({ status: 'Sold' }, project), false);
    assert.equal(hideFromNewBooking({ status: 'Available' }, { sellingFinishedAt: null }), false);
  });
});
