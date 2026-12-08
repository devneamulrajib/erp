// server/models/PushToken.js
// Expo push tokens of staff devices (the Trikon ERP app). Admin/superadmin
// devices get a loud push when something new needs approval.
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const PushToken = sequelize.define('PushToken', {
  userId: { type: DataTypes.INTEGER, allowNull: false },
  token: { type: DataTypes.STRING(255), allowNull: false, unique: true },
  platform: { type: DataTypes.STRING(20), allowNull: true },
  deviceName: { type: DataTypes.STRING(120), allowNull: true },
  active: { type: DataTypes.BOOLEAN, defaultValue: true },
  lastSeenAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'push_tokens',
  timestamps: true,
  indexes: [{ fields: ['userId'] }],
});

module.exports = PushToken;
