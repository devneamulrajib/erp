const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const GoodsReceipt = sequelize.define('GoodsReceipt', {
  code: { type: DataTypes.STRING(40), unique: true },
  purchaseOrderId: { type: DataTypes.INTEGER, allowNull: false },
  siteManagerId: { type: DataTypes.INTEGER, allowNull: true },
  projectId: { type: DataTypes.INTEGER, allowNull: true },
  siteId: { type: DataTypes.INTEGER, allowNull: true },
  supplierId: { type: DataTypes.INTEGER, allowNull: true },
  receivedDate: { type: DataTypes.DATEONLY, allowNull: false },
  challanNo: { type: DataTypes.STRING(80), allowNull: true },
  vehicleNo: { type: DataTypes.STRING(80), allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  photo: { type: DataTypes.STRING(255), allowNull: true },
  status: { type: DataTypes.STRING(20), defaultValue: 'Pending' },
  overReceipt: { type: DataTypes.BOOLEAN, defaultValue: false },
  rejectReason: { type: DataTypes.STRING(255), allowNull: true },
  approvedBy: { type: DataTypes.STRING(120), allowNull: true },
  approvedAt: { type: DataTypes.DATE, allowNull: true },
  addedBy: { type: DataTypes.STRING(120), allowNull: true },
}, {
  tableName: 'goods_receipts',
  timestamps: true,
});

module.exports = GoodsReceipt;
