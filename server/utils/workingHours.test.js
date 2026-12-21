const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeWorkedMinutes,
  buildAttendanceRow,
  summarizeAttendance,
  hrsLabel,
} = require('./workingHours');

describe('employee working hours', () => {
  it('computes a normal completed shift', () => {
    const checkInAt = new Date('2026-12-21T04:00:00.000Z'); // 10:00 Dhaka
    const checkOutAt = new Date('2026-12-21T12:45:00.000Z'); // 18:45 Dhaka
    assert.equal(computeWorkedMinutes({ checkInAt, checkOutAt }), 8 * 60 + 45);
    assert.equal(hrsLabel(8 * 60 + 45), '8h 45m');
  });

  it('uses live elapsed hours and flags a missing check-out', () => {
    const checkInAt = new Date('2026-12-21T04:00:00.000Z');
    const now = new Date('2026-12-21T13:00:00.000Z'); // 19:00 Dhaka
    const row = buildAttendanceRow({
      employee: { id: 1, name: 'Karim', code: 'E1' },
      records: [{ checkInAt, checkOutAt: null, status: 'Present' }],
      isToday: true,
      now,
    });
    assert.equal(row.workedMinutes, 9 * 60);
    assert.equal(row.missingCheckout, true);
    assert.equal(row.liveElapsed, true);
    assert.equal(row.status, 'Working');
  });

  it('marks an employee with no check-in as absent', () => {
    const row = buildAttendanceRow({
      employee: { id: 2, name: 'Rahim', code: 'E2' },
      records: [],
      isToday: true,
      weeklyOff: false,
    });
    assert.equal(row.status, 'Absent');
    assert.equal(row.workedMinutes, 0);
    assert.equal(row.reportStatus, 'Absent');
  });

  it('summarises present, absent, late and average hours', () => {
    const summary = summarizeAttendance([
      { status: 'Present', late: false, checkOutAt: new Date(), workedMinutes: 480, missingCheckout: false },
      { status: 'Working', late: true, checkOutAt: null, workedMinutes: 500, missingCheckout: true },
      { status: 'Absent', late: false, workedMinutes: 0, missingCheckout: false },
    ]);
    assert.equal(summary.present, 2);
    assert.equal(summary.absent, 1);
    assert.equal(summary.late, 1);
    assert.equal(summary.avgWorkedMinutes, 490);
  });
});
