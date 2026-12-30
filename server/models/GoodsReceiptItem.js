const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const GoodsReceiptItem = sequelize.define('GoodsReceiptItem', {
  goodsReceiptId: { type: DataTypes.INTEGER, allowNull: false },
  purchaseOrderItemId: { type: DataTypes.INTEGER, allowNull: false },
  itemId: { type: DataTypes.INTEGER, allowNull: true },
  itemName: { type: DataTypes.STRING(255), allowNull: true },
  unit: { type: DataTypes.STRING(40), allowNull: true },
  orderedQty: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  previouslyReceivedQty: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  receivedQty: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  acceptedQty: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  rejectedQty: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  rejectReason: { type: DataTypes.STRING(255), allowNull: true },
  notes: { type: DataTypes.STRING(255), allowNull: true },
  rate: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
}, {
  tableName: 'goods_receipt_items',
  timestamps: true,
});

module.exports = GoodsReceiptItem;
