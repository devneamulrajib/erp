const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const FlatSaleInstallmentPayment = sequelize.define('FlatSaleInstallmentPayment', {
  date: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  amount: { type: DataTypes.FLOAT, defaultValue: 0 },
  method: { type: DataTypes.STRING, defaultValue: 'Cash' },
  receiptNo: DataTypes.STRING,
  chequeDate: { type: DataTypes.STRING(10), allowNull: true },
  bankAccountId: { type: DataTypes.INTEGER, allowNull: true },
  comment: DataTypes.STRING,
  receivedBy: DataTypes.STRING, // staff user who recorded the collection (money receipt)
}, { timestamps: false });

module.exports = FlatSaleInstallmentPayment;
