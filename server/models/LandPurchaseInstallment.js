const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// One date we still have to pay the land seller. Marking it paid posts a
// payment voucher (Project P&L) and a ledger voucher (Accounting).
const LandPurchaseInstallment = sequelize.define('LandPurchaseInstallment', {
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  dueDate: { type: DataTypes.STRING(10), allowNull: false },
  amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  paidAmount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' },
  remindDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  remindedBefore: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  remindedDue: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  paidOn: { type: DataTypes.STRING(10), allowNull: true },
  note: { type: DataTypes.TEXT, allowNull: true },
  debitAccountId: { type: DataTypes.INTEGER, allowNull: true },
  creditAccountId: { type: DataTypes.INTEGER, allowNull: true },
  voucherId: { type: DataTypes.INTEGER, allowNull: true },
  paymentVoucherId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'land_purchase_installments',
  timestamps: true,
});

module.exports = LandPurchaseInstallment;
