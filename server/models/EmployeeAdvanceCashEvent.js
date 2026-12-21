// Audit row for one hard-cash custody step on a salary advance or loan.
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const EmployeeAdvanceCashEvent = sequelize.define('EmployeeAdvanceCashEvent', {
  employeeAdvanceId: { type: DataTypes.INTEGER, allowNull: false },
  employeeId: { type: DataTypes.INTEGER, allowNull: false },
  stage: { type: DataTypes.STRING(30), allowNull: false }, // received | handed_over
  amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
  paymentMode: { type: DataTypes.STRING(30), allowNull: true },
  actorName: { type: DataTypes.STRING(120), allowNull: true },
  occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  sourceNote: { type: DataTypes.STRING(250), allowNull: true },
  receiptNumber: { type: DataTypes.STRING(60), allowNull: true },
  handedOverToEmployeeId: { type: DataTypes.INTEGER, allowNull: true },
  ackRef: { type: DataTypes.STRING(120), allowNull: true },
  ackConfirmed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  note: { type: DataTypes.STRING(250), allowNull: true },
  voucherId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'employee_advance_cash_events',
  timestamps: true,
});

module.exports = EmployeeAdvanceCashEvent;
