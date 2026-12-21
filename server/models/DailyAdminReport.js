// One archived 7 PM admin report per Asia/Dhaka date.
const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const DailyAdminReport = sequelize.define('DailyAdminReport', {
  reportDate: { type: DataTypes.DATEONLY, allowNull: false, unique: true },
  formattedText: { type: DataTypes.TEXT('long'), allowNull: true },
  summaryLine: { type: DataTypes.STRING(500), allowNull: true },
  structuredJson: { type: DataTypes.TEXT('long'), allowNull: true },
  whatsappShareUrl: { type: DataTypes.TEXT, allowNull: true },
  deliveryResult: { type: DataTypes.TEXT, allowNull: true },
  generatedAt: { type: DataTypes.DATE, allowNull: true },
  trigger: { type: DataTypes.STRING(20), allowNull: true },
}, {
  tableName: 'daily_admin_reports',
  timestamps: true,
});

module.exports = DailyAdminReport;
