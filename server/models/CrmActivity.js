const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Timeline row: note, call, status change, assignment, conversion, import.
const CrmActivity = sequelize.define('CrmActivity', {
  clientId: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING, allowNull: false, defaultValue: 'note' },
  body: DataTypes.TEXT,
  meta: DataTypes.TEXT,
  userId: DataTypes.INTEGER,
  userName: DataTypes.STRING,
}, {
  tableName: 'crm_activities',
  timestamps: true,
  updatedAt: false,
});

module.exports = CrmActivity;
