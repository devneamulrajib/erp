const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Selling a land project, whole or part. The sale price is revenue on the
// project P&L. Cash received is a receipt voucher with installment set, so
// the same money is not counted a second time as "other receipts".
const LandSale = sequelize.define('LandSale', {
  code: { type: DataTypes.STRING, unique: true },
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  date: { type: DataTypes.STRING(10), allowNull: true },
  buyerId: { type: DataTypes.INTEGER, allowNull: true },
  buyerName: { type: DataTypes.STRING, allowNull: true },
  saleArea: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
  areaUnit: { type: DataTypes.STRING(16), allowNull: true },
  whole: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  salePrice: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  received: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  due: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'agreed' },
  nextCollectionDate: { type: DataTypes.STRING(10), allowNull: true },
  note: { type: DataTypes.TEXT, allowNull: true },
  crmClientId: { type: DataTypes.INTEGER, allowNull: true },
  paymentMethod: { type: DataTypes.STRING(20), allowNull: true, defaultValue: 'Cash' },
  bankAccountId: { type: DataTypes.INTEGER, allowNull: true },
  chequeReceiptNo: { type: DataTypes.STRING, allowNull: true },
  chequeDate: { type: DataTypes.STRING(10), allowNull: true },
}, {
  tableName: 'land_sales',
  timestamps: true,
});

module.exports = LandSale;
