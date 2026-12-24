const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const ChartOfGroup = sequelize.define('ChartOfGroup', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  code: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  underId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null,
  },
  section: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  // Project cost bucket this expense group rolls up to: contractor, labour,
  // site, or other. Added by migrate-project-cost-categories.js.
  costCategory: {
    type: DataTypes.STRING(32),
    allowNull: true,
  },
}, {
  tableName: 'chart_of_groups',
  timestamps: true,
});

module.exports = ChartOfGroup;