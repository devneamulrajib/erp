const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const SiteManager = sequelize.define('SiteManager', {
  code: { type: DataTypes.STRING(40), unique: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  photo: { type: DataTypes.STRING(255), allowNull: true },
  phone: { type: DataTypes.STRING(50), allowNull: true },
  email: { type: DataTypes.STRING(120), allowNull: true },
  nid: { type: DataTypes.STRING(80), allowNull: true },
  address: { type: DataTypes.TEXT, allowNull: true },
  joiningDate: { type: DataTypes.DATEONLY, allowNull: true },
  emergencyContactName: { type: DataTypes.STRING(255), allowNull: true },
  emergencyContactPhone: { type: DataTypes.STRING(50), allowNull: true },
  status: { type: DataTypes.STRING(20), defaultValue: 'active' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  portalAccess: { type: DataTypes.BOOLEAN, defaultValue: true, field: 'portal_access' },
  portalUsername: { type: DataTypes.STRING(100), allowNull: true, unique: true, field: 'portal_username' },
  portalPassword: { type: DataTypes.STRING(255), allowNull: true, field: 'portal_password' },
  portalLastLogin: { type: DataTypes.DATE, allowNull: true, field: 'portal_last_login' },
}, {
  tableName: 'site_managers',
  timestamps: true,
});

module.exports = SiteManager;
