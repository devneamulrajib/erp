const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const CrmFollowUp = sequelize.define('CrmFollowUp', {
  clientId: { type: DataTypes.INTEGER, allowNull: false },
  dueDate: { type: DataTypes.STRING(10), allowNull: false },
  priority: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Medium' },
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
  notes: DataTypes.TEXT,
  followUpType: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Regular' },
  callOutcome: DataTypes.STRING,
  callMethod: DataTypes.STRING,
  leadStatus: DataTypes.STRING,
  offer: DataTypes.STRING,
  assignedUserId: DataTypes.INTEGER,
  assignedUserName: DataTypes.STRING,
  completedAt: DataTypes.DATE,
  createdById: DataTypes.INTEGER,
  createdByName: DataTypes.STRING,
}, {
  tableName: 'crm_follow_ups',
  timestamps: true,
});

module.exports = CrmFollowUp;
