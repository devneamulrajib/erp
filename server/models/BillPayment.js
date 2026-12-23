const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const BillPayment = sequelize.define('BillPayment', {
  transactionId: DataTypes.STRING,
  paymentMethod: DataTypes.STRING,
  isCheque: { type: DataTypes.BOOLEAN, defaultValue: false },
  chequeReceiptNo: DataTypes.STRING,
  amount: { type: DataTypes.FLOAT, defaultValue: 0 },
  date: DataTypes.STRING,
  // Listed Bank / Cash in Hand account this payment was paid from.
  bankAccountId: { type: DataTypes.INTEGER, allowNull: true },
}, { timestamps: false });

module.exports = BillPayment;