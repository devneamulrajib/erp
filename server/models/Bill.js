const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Bill = sequelize.define('Bill', {
  code: { type: DataTypes.STRING, unique: true },
  date: DataTypes.STRING,

  customerId: DataTypes.INTEGER,
  ledgerId: DataTypes.INTEGER,

  projectId: DataTypes.INTEGER,
  siteId: DataTypes.INTEGER,
  refWoNo: DataTypes.STRING,

  contentBody: DataTypes.TEXT,
  attachment: DataTypes.STRING,

  status: { type: DataTypes.STRING, defaultValue: 'Unpaid' },

  subtotal: { type: DataTypes.FLOAT, defaultValue: 0 },
  vatIncluded: { type: DataTypes.BOOLEAN, defaultValue: false },
  vatPercent: { type: DataTypes.FLOAT, defaultValue: 0 },
  vatAmount: { type: DataTypes.FLOAT, defaultValue: 0 },
  aitIncluded: { type: DataTypes.BOOLEAN, defaultValue: false },
  aitPercent: { type: DataTypes.FLOAT, defaultValue: 0 },
  aitAmount: { type: DataTypes.FLOAT, defaultValue: 0 },
  interestRate: { type: DataTypes.FLOAT, defaultValue: 0 },
  interestAmount: { type: DataTypes.FLOAT, defaultValue: 0 },
  grandTotal: { type: DataTypes.FLOAT, defaultValue: 0 },
  paid: { type: DataTypes.FLOAT, defaultValue: 0 },
  due: { type: DataTypes.FLOAT, defaultValue: 0 },

  addedBy: DataTypes.STRING,
  paymentOverrideReason: { type: DataTypes.STRING, allowNull: true },
  paymentOverrideBy: { type: DataTypes.STRING, allowNull: true },
  paymentOverrideAt: { type: DataTypes.DATE, allowNull: true },
}, { timestamps: true });

module.exports = Bill;