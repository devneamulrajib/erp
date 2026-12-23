const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const BankAccount = sequelize.define('BankAccount', {
  name: DataTypes.STRING,
  balance: DataTypes.FLOAT,
  lastUpdated: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  // bank | cash | mfs. Legacy rows are classified from the account name.
  accountType: { type: DataTypes.STRING, allowNull: true, defaultValue: 'bank' },
  bankName: { type: DataTypes.STRING, allowNull: true },
  accountHolder: { type: DataTypes.STRING, allowNull: true },
  accountNumber: { type: DataTypes.STRING, allowNull: true },
  branch: { type: DataTypes.STRING, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  status: { type: DataTypes.STRING, allowNull: true, defaultValue: 'active' },
  custodian: { type: DataTypes.STRING, allowNull: true },
  location: { type: DataTypes.STRING, allowNull: true },
  chartOfAccountId: { type: DataTypes.INTEGER, allowNull: true },
}, { timestamps: false });

module.exports = BankAccount;
