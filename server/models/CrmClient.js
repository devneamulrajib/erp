const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// A person in the CRM pipeline (the office app's "client").
// customerId points at the accounting Customer once they are converted.
// Land sales and flat sales can point back here with crmClientId.
const CrmClient = sequelize.define('CrmClient', {
  code: { type: DataTypes.STRING, unique: true },
  name: { type: DataTypes.STRING, allowNull: false },
  profession: DataTypes.STRING,
  designation: DataTypes.STRING,
  company: DataTypes.STRING,
  phone: DataTypes.STRING,
  altPhone: DataTypes.STRING,
  email: DataTypes.STRING,
  type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Buyer' },
  purpose: DataTypes.STRING,
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'New Lead' },
  priority: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Medium' },
  source: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Referral' },
  propertyType: DataTypes.STRING,
  projectInterest: DataTypes.STRING,
  budgetMin: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  budgetMax: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  location: DataTypes.STRING,
  address: DataTypes.STRING,
  reqLand: DataTypes.STRING,
  reqFlat: DataTypes.STRING,
  reqFacing: DataTypes.STRING,
  notes: DataTypes.TEXT,
  tags: DataTypes.STRING,
  calledAt: DataTypes.DATE,
  assignedUserId: DataTypes.INTEGER,
  assignedUserName: DataTypes.STRING,
  assignedAt: DataTypes.DATE,
  customerId: DataTypes.INTEGER,
  createdById: DataTypes.INTEGER,
  createdByName: DataTypes.STRING,
}, {
  tableName: 'crm_clients',
  timestamps: true,
});

module.exports = CrmClient;
