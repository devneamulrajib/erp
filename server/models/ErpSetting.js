// Key/value ERP settings (Admin WhatsApp number, daily report time, gateway).
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const ErpSetting = sequelize.define('ErpSetting', {
  key: { type: DataTypes.STRING(80), allowNull: false, unique: true },
  value: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'erp_settings',
  timestamps: true,
});

module.exports = ErpSetting;
