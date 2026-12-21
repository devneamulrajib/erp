// Working-hours helpers used by attendance snapshots and the 7 PM report.
// Pure functions: no database.

const T = require('./dhakaTime');

const hrsLabel = (min) => `${Math.floor((min || 0) / 60)}h ${String((min || 0) % 60).padStart(2, '0')}m`;

function computeWorkedMinutes({ checkInAt, checkOutAt, now = new Date(), isToday = false } = {}) {
  if (!checkInAt) return 0;
  const stop = checkOutAt || (isToday || !checkOutAt ? now : null);
  if (!stop) return 0;
  return Math.max(0, Math.round((new Date(stop) - new Date(checkInAt)) / 60000));
}

function attendanceStatus({ checkInAt, checkOutAt, marked, onLeave, weeklyOff, isToday }) {
  if (checkInAt && !checkOutAt && isToday) return 'Working';
  if (checkInAt || marked === 'Present') return 'Present';
  if (marked === 'Leave' || onLeave) return 'Leave';
  if (marked === 'Holiday') return 'Holiday';
  if (weeklyOff) return 'Off';
  return 'Absent';
}

function reportAttendanceStatus(row) {
  if (row.status === 'Leave') return 'On Leave';
  if (row.status === 'Absent') return 'Absent';
  if (row.late) return 'Late';
  if (row.status === 'Working' || row.status === 'Present') return 'Present';
  if (row.status === 'Holiday' || row.status === 'Off') return row.status;
  return row.status || 'Absent';
}

function missingCheckoutFlag({ checkInAt, checkOutAt }) {
  return !!checkInAt && !checkOutAt;
}

function buildAttendanceRow({
  employee, records = [], onLeave = false, weeklyOff = false, isToday = false,
  now = new Date(), officeStart = 10 * 60, grace = 15, dayStart, dayEnd,
}) {
  const checkInAt = records.map((r) => r.checkInAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
  const checkOutAt = records.map((r) => r.checkOutAt).filter(Boolean).sort((a, b) => b - a)[0] || null;
  const marked = records[0]?.status || null;
  const status = attendanceStatus({ checkInAt, checkOutAt, marked, onLeave, weeklyOff, isToday });
  const workedMinutes = computeWorkedMinutes({ checkInAt, checkOutAt, now, isToday: isToday || (!checkOutAt && !!checkInAt) });
  const late = !!checkInAt && T.minutesOfDay(checkInAt) > officeStart + grace;
  const missingCheckout = missingCheckoutFlag({ checkInAt, checkOutAt });
  const loginAt = employee.lastPortalLoginAt && dayStart && dayEnd
    && new Date(employee.lastPortalLoginAt) >= dayStart && new Date(employee.lastPortalLoginAt) < dayEnd
    ? employee.lastPortalLoginAt : null;
  return {
    employeeId: employee.id,
    code: employee.code,
    name: employee.name,
    designation: employee.designation,
    department: employee.department,
    phone: employee.phone,
    status,
    reportStatus: reportAttendanceStatus({ status, late }),
    late,
    checkInAt,
    checkOutAt,
    workedMinutes,
    workedLabel: workedMinutes ? hrsLabel(workedMinutes) : (missingCheckout ? hrsLabel(0) : '—'),
    missingCheckout,
    liveElapsed: !!checkInAt && !checkOutAt,
    appLoginAt: loginAt,
  };
}

function summarizeAttendance(rows) {
  const count = (s) => rows.filter((r) => r.status === s).length;
  const totalMinutes = rows.reduce((s, r) => s + (r.workedMinutes || 0), 0);
  const withHours = rows.filter((r) => r.workedMinutes > 0).length;
  return {
    totalEmployees: rows.length,
    present: count('Present') + count('Working'),
    working: count('Working'),
    checkedOut: rows.filter((r) => r.checkOutAt).length,
    absent: count('Absent'),
    leave: count('Leave'),
    off: count('Off') + count('Holiday'),
    late: rows.filter((r) => r.late).length,
    missingCheckout: rows.filter((r) => r.missingCheckout).length,
    totalWorkedMinutes: totalMinutes,
    avgWorkedMinutes: withHours ? Math.round(totalMinutes / withHours) : 0,
  };
}

module.exports = {
  hrsLabel,
  computeWorkedMinutes,
  attendanceStatus,
  reportAttendanceStatus,
  missingCheckoutFlag,
  buildAttendanceRow,
  summarizeAttendance,
};
