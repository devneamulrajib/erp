// server/models/EmployeeAdvance.js
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const EmployeeAdvance = sequelize.define('EmployeeAdvance', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  employeeId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  type: {
    type: DataTypes.ENUM('Advance Salary', 'Loan'),
    defaultValue: 'Advance Salary',
  },
  amount: {
    type: DataTypes.FLOAT,
    allowNull: false,
  },
  requestDate: {
    type: DataTypes.DATEONLY,
    defaultValue: DataTypes.NOW,
  },
  repaymentMonths: {
    type: DataTypes.INTEGER,
    defaultValue: 1, // e.g. 1 month for advance salary, 6-12 months for loan
  },
  monthlyDeduction: {
    type: DataTypes.FLOAT,
    defaultValue: 0,
  },
  paidAmount: {
    type: DataTypes.FLOAT,
    defaultValue: 0,
  },
  reason: {
    type: DataTypes.STRING,
    defaultValue: '',
  },
  status: {
    type: DataTypes.ENUM('Pending', 'Approved', 'Disbursed', 'Rejected', 'Completed'),
    defaultValue: 'Pending',
  },

  // Which payroll month/year this advance's deduction should start applying
  // from — set by the employee when requesting it (defaults to the month
  // after the request if left blank). Nullable so older rows created
  // before this feature keep working as "applies immediately".
  targetMonth: { type: DataTypes.INTEGER, allowNull: true },
  targetYear: { type: DataTypes.INTEGER, allowNull: true },

  disbursementDate: {
    type: DataTypes.DATEONLY,
  },
  officeExpenseId: {
    type: DataTypes.INTEGER,
  },
  approvedBy: {
    type: DataTypes.STRING,
  },
  // While paused, the next salary does not deduct this advance or loan.
  // pausePeriods is JSON: [{ fromKey, toKey|null, note }]. An open period (toKey null)
  // runs until resume. Paused months do not pile up as missed installments.
  paused: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  pauseNote: { type: DataTypes.STRING(250), allowNull: true },
  pausePeriods: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'employee_advances',
  timestamps: true,
});

module.exports = EmployeeAdvance;