const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const CrmCallLog = sequelize.define('CrmCallLog', {
  clientId: { type: DataTypes.INTEGER, allowNull: false },
  direction: { type: DataTypes.STRING, allowNull: false, defaultValue: 'outgoing' },
  outcome: DataTypes.STRING,
  method: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Call' },
  leadStatus: DataTypes.STRING,
  offer: DataTypes.STRING,
  notes: DataTypes.TEXT,
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'completed' },
  userId: DataTypes.INTEGER,
  userName: DataTypes.STRING,
  calledAt: DataTypes.DATE,
}, {
  tableName: 'crm_call_logs',
  timestamps: true,
  updatedAt: false,
});

module.exports = CrmCallLog;
