const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const CrmVisit = sequelize.define('CrmVisit', {
  clientId: { type: DataTypes.INTEGER, allowNull: false },
  followUpId: DataTypes.INTEGER,
  visitDate: { type: DataTypes.STRING(10), allowNull: false },
  visitTime: DataTypes.STRING,
  location: DataTypes.STRING,
  propertyType: DataTypes.STRING,
  notes: DataTypes.TEXT,
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'upcoming' },
  assignedUserId: DataTypes.INTEGER,
  assignedUserName: DataTypes.STRING,
  createdById: DataTypes.INTEGER,
  createdByName: DataTypes.STRING,
}, {
  tableName: 'crm_visits',
  timestamps: true,
});

module.exports = CrmVisit;
