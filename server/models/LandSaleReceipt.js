const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// One collection against a land sale. Points at the ledger voucher and the
// receipt voucher created for that cash.
const LandSaleReceipt = sequelize.define('LandSaleReceipt', {
  landSaleId: { type: DataTypes.INTEGER, allowNull: false },
  date: { type: DataTypes.STRING(10), allowNull: true },
  amount: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  voucherId: { type: DataTypes.INTEGER, allowNull: true },
  receiptVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  note: { type: DataTypes.TEXT, allowNull: true },
  paymentMethod: { type: DataTypes.STRING(20), allowNull: true, defaultValue: 'Cash' },
  bankAccountId: { type: DataTypes.INTEGER, allowNull: true },
  chequeReceiptNo: { type: DataTypes.STRING, allowNull: true },
  chequeDate: { type: DataTypes.STRING(10), allowNull: true },
}, {
  tableName: 'land_sale_receipts',
  timestamps: true,
});

module.exports = LandSaleReceipt;
