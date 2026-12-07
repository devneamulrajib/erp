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
    updatedBy: { type: DataTypes.STRING, allowNull: true },
  }, {
    tableName: 'lunch_settings',
    timestamps: true,
  });

  cache = { OfficeSupplyRequest, LunchMenu, LunchAttendance, LunchSetting };
  return cache;
}

// True when a query failed only because the migration has not been run yet.
function isMissingTable(err) {
  const code = err?.original?.code || err?.parent?.code || err?.code;
  return code === 'ER_NO_SUCH_TABLE';
}

const NOT_READY_MESSAGE = 'This feature is not set up yet. Ask the admin to run: node migrate-employee-services.js';

// Shared error responder for the self-service routes.
function sendServiceError(res, err) {
  if (isMissingTable(err)) return res.status(503).json({ message: NOT_READY_MESSAGE, notReady: true });
  return res.status(500).json({ message: err.message });
}

module.exports = { getEmployeeServiceModels, isMissingTable, sendServiceError, NOT_READY_MESSAGE };
