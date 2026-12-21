const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const FundRequisition = sequelize.define('FundRequisition', {
  date: DataTypes.STRING,
  projectId: DataTypes.INTEGER,
  task: DataTypes.STRING,
  subTask: DataTypes.STRING,
  siteId: DataTypes.INTEGER,
  fromUserId: DataTypes.INTEGER, // "Requested By"
  amount: { type: DataTypes.FLOAT, defaultValue: 0 },
  approvedAmount: { type: DataTypes.FLOAT, defaultValue: 0 },
  paidAmount: { type: DataTypes.FLOAT, defaultValue: 0 },
  purpose: DataTypes.STRING,
  reference: DataTypes.STRING, // system number: REQ-0001
  paymentStatus: { type: DataTypes.ENUM('Payment Left', 'Done'), defaultValue: 'Payment Left' },
  addedBy: DataTypes.STRING,
  requestedByEmployeeId: { type: DataTypes.INTEGER, allowNull: true },

  category: DataTypes.STRING,
  payTo: DataTypes.STRING,
  priority: { type: DataTypes.STRING, defaultValue: 'Normal' }, // Normal | Urgent
  requiredBy: DataTypes.STRING,
  remarks: DataTypes.TEXT,
  linkedReference: DataTypes.STRING,
  cancelled: { type: DataTypes.BOOLEAN, defaultValue: false },
  cancelReason: DataTypes.STRING,

  // --- NEW (v3) ---
  rejected: { type: DataTypes.BOOLEAN, defaultValue: false },
  rejectReason: DataTypes.STRING,
  approvalNote: DataTypes.TEXT,

  // --- Attachments (bill / receipt photos, PDFs) ---
  // JSON list: [{ id, name, file, size, mime, uploadedBy, uploadedAt }]
  // Files live in server/private-uploads/fund-requisitions (not public).
  attachments: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
      const raw = this.getDataValue('attachments');
      if (!raw) return [];
      if (Array.isArray(raw)) return raw;
      try {
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    set(val) {
      this.setDataValue('attachments', Array.isArray(val) && val.length ? JSON.stringify(val) : null);
    },
  },
}, { timestamps: true });

module.exports = FundRequisition;