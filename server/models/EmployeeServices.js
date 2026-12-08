// server/models/EmployeeServices.js
// Employee self-service: office supply requests + lunch (menu, attendance, settings).
//
// These models are defined LAZILY (on first use) on purpose: index.js runs a plain
// sequelize.sync() at startup, which would otherwise create the new tables the
// moment the API restarts. The tables are created only by
// `node migrate-employee-services.js`, so nothing touches the database until
// that script is run (locally by hand, on cPanel by deploy.sh).
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

let cache = null;

function getEmployeeServiceModels() {
  if (cache) return cache;

  const OfficeSupplyRequest = sequelize.models.OfficeSupplyRequest || sequelize.define('OfficeSupplyRequest', {
    employeeId: { type: DataTypes.INTEGER, allowNull: false },
    // JSON string: [{ name, qty, unit }]
    items: { type: DataTypes.TEXT, allowNull: false },
    note: { type: DataTypes.TEXT, allowNull: true },
    neededBy: { type: DataTypes.DATEONLY, allowNull: true },
    // Pending -> Approved -> Delivered, or Rejected / Cancelled
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Pending' },
    adminNote: { type: DataTypes.STRING(500), allowNull: true },
    reviewedBy: { type: DataTypes.STRING, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    deliveredAt: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'office_supply_requests',
    timestamps: true,
    indexes: [{ fields: ['employeeId'] }, { fields: ['status'] }],
  });

  const LunchMenu = sequelize.models.LunchMenu || sequelize.define('LunchMenu', {
    date: { type: DataTypes.DATEONLY, allowNull: false, unique: true },
    // One dish per line, e.g. "Rice\nChicken curry\nDal"
    items: { type: DataTypes.TEXT, allowNull: true },
    note: { type: DataTypes.STRING(255), allowNull: true },
    noLunch: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    updatedBy: { type: DataTypes.STRING, allowNull: true },
  }, {
    tableName: 'lunch_menus',
    timestamps: true,
  });

  const LunchAttendance = sequelize.models.LunchAttendance || sequelize.define('LunchAttendance', {
    employeeId: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    attending: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    tableName: 'lunch_attendance',
    timestamps: true,
    indexes: [{ unique: true, fields: ['employeeId', 'date'] }, { fields: ['date'] }],
  });

  const LunchSetting = sequelize.models.LunchSetting || sequelize.define('LunchSetting', {
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    // Employees can change today's answer until this time (Asia/Dhaka, HH:mm)
    cutoffTime: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '10:30' },
    // What we assume when an employee has not answered for a day
    defaultAttending: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    // Per-meal price recovered from salary (0 = lunch is free). Added by migrate-employee-dues.js
    lunchRate: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    // Meals are billed from this day on (so turning billing on never charges old months)
    lunchChargeFrom: { type: DataTypes.DATEONLY, allowNull: true },
    // Flat monthly lunch charge cut from salary (0 = off). Added by migrate-lunch-weekly.js.
    // From the month of monthlyFeeFrom on it replaces the per-meal price.
    monthlyFee: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    monthlyFeeFrom: { type: DataTypes.DATEONLY, allowNull: true },
    // Paid back to an employee for each lunch the office could not give
    missedLunchAmount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 120 },
    updatedBy: { type: DataTypes.STRING, allowNull: true },
  }, {
    tableName: 'lunch_settings',
    timestamps: true,
  });

  // Standing weekly menu: one row per weekday (0=Sun … 6=Sat). A LunchMenu row for a
  // date overrides it for that one day (so past served menus stay as they were).
  const LunchWeeklyMenu = sequelize.models.LunchWeeklyMenu || sequelize.define('LunchWeeklyMenu', {
    dayOfWeek: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    items: { type: DataTypes.TEXT, allowNull: true },
    note: { type: DataTypes.STRING(255), allowNull: true },
    noLunch: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    updatedBy: { type: DataTypes.STRING, allowNull: true },
  }, {
    tableName: 'lunch_weekly_menus',
    timestamps: true,
  });

  // A lunch the office could not give one employee on one day (credit, e.g. ৳120).
  // Open -> Requested (employee asked: Cash / Salary) -> Paid (cash) | Salary (added to a payslip)
  // Cancelled = issued by mistake. Paid / Salary are final, so it is never paid twice.
  const LunchCredit = sequelize.models.LunchCredit || sequelize.define('LunchCredit', {
    employeeId: { type: DataTypes.INTEGER, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 120 },
    reason: { type: DataTypes.STRING(255), allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Open' },
    claimMethod: { type: DataTypes.STRING(10), allowNull: true }, // Cash | Salary
    claimedAt: { type: DataTypes.DATE, allowNull: true },
    settledAt: { type: DataTypes.DATE, allowNull: true },
    settledBy: { type: DataTypes.STRING, allowNull: true },
    settleNote: { type: DataTypes.STRING(255), allowNull: true },
    salaryDeductionId: { type: DataTypes.INTEGER, allowNull: true }, // the payslip Addition row
    salaryYear: { type: DataTypes.INTEGER, allowNull: true },
    salaryMonth: { type: DataTypes.INTEGER, allowNull: true },
    issuedBy: { type: DataTypes.STRING, allowNull: true },
  }, {
    tableName: 'lunch_credits',
    timestamps: true,
    indexes: [{ unique: true, fields: ['employeeId', 'date'] }, { fields: ['status'] }, { fields: ['date'] }],
  });

  cache = { OfficeSupplyRequest, LunchMenu, LunchAttendance, LunchSetting, LunchWeeklyMenu, LunchCredit };
  return cache;
}

// True when a query failed only because the migration has not been run yet.
function isMissingTable(err) {
  const code = err?.original?.code || err?.parent?.code || err?.code;
  return code === 'ER_NO_SUCH_TABLE';
}

// Columns of lunch_settings that exist before migrate-lunch-weekly.js.
const LUNCH_SETTING_BASE_ATTRS = ['id', 'enabled', 'cutoffTime', 'defaultAttending', 'lunchRate', 'lunchChargeFrom', 'updatedBy', 'createdAt', 'updatedAt'];
const isMissingColumn = (err) => (err?.original?.code || err?.parent?.code || err?.code) === 'ER_BAD_FIELD_ERROR';

// The settings row. Works before the lunch migration has run (new columns missing):
// then it reads the old columns only and the caller falls back to defaults.
async function findLunchSettingRow() {
  const { LunchSetting } = getEmployeeServiceModels();
  try {
    return await LunchSetting.findOne({ order: [['id', 'ASC']] });
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    return LunchSetting.findOne({ order: [['id', 'ASC']], attributes: LUNCH_SETTING_BASE_ATTRS });
  }
}

const LUNCH_NOT_READY_MESSAGE = 'Weekly lunch menu / missed lunch is not set up yet. Run: node migrate-lunch-weekly.js';

const NOT_READY_MESSAGE = 'This feature is not set up yet. Ask the admin to run: node migrate-employee-services.js';

// Shared error responder for the self-service routes.
function sendServiceError(res, err) {
  if (err?.status && err.expose) return res.status(err.status).json({ message: err.message });
  if (isMissingColumn(err)) return res.status(503).json({ message: LUNCH_NOT_READY_MESSAGE, notReady: true });
  if (isMissingTable(err)) {
    const lunchNew = /lunch_weekly_menus|lunch_credits/.test(String(err?.original?.sqlMessage || err?.message || ''));
    return res.status(503).json({ message: lunchNew ? LUNCH_NOT_READY_MESSAGE : NOT_READY_MESSAGE, notReady: true });
  }
  return res.status(500).json({ message: err.message });
}

module.exports = {
  getEmployeeServiceModels, isMissingTable, isMissingColumn, sendServiceError, NOT_READY_MESSAGE,
  findLunchSettingRow, LUNCH_SETTING_BASE_ATTRS, LUNCH_NOT_READY_MESSAGE,
};
