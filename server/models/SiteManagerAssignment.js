const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const SiteManagerAssignment = sequelize.define('SiteManagerAssignment', {
  siteManagerId: { type: DataTypes.INTEGER, allowNull: false },
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  siteId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'site_manager_assignments',
  timestamps: true,
});

module.exports = SiteManagerAssignment;
