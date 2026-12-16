const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const CrmTransfer = sequelize.define('CrmTransfer', {
  clientId: { type: DataTypes.INTEGER, allowNull: false },
  fromUserId: DataTypes.INTEGER,
  fromUserName: DataTypes.STRING,
  toUserId: { type: DataTypes.INTEGER, allowNull: false },
  toUserName: DataTypes.STRING,
  reason: DataTypes.TEXT,
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
  decidedById: DataTypes.INTEGER,
  decidedByName: DataTypes.STRING,
  decidedAt: DataTypes.DATE,
}, {
  tableName: 'crm_transfers',
  timestamps: true,
});

module.exports = CrmTransfer;
