const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Project = sequelize.define('Project', {
  code: { type: DataTypes.STRING, unique: true },
  name: { type: DataTypes.STRING, allowNull: false },
  // Building or Land. Existing rows are backfilled to Building by migrate-project-category.js.
  category: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'Building' },
  projectManager: DataTypes.STRING,
  description: DataTypes.TEXT,
  budget: DataTypes.FLOAT,
  location: DataTypes.STRING,
  status: { type: DataTypes.STRING, defaultValue: 'Active' },
  // Set when the project is closed after investor settlement. Added by migrate-project-closeout.js.
  closedAt: { type: DataTypes.DATE, allowNull: true },
  // Construction/work complete. Added by migrate-project-closeout.js.
  workFinishedAt: { type: DataTypes.DATE, allowNull: true },
  // Sales closed for new bookings. Added by migrate-project-closeout.js.
  sellingFinishedAt: { type: DataTypes.DATE, allowNull: true },
  area: DataTypes.STRING,
  assignUser: DataTypes.STRING,
  startDate: DataTypes.STRING,
  endDate: DataTypes.STRING,
  totalTask: { type: DataTypes.INTEGER, defaultValue: 0 },
  completeTask: { type: DataTypes.INTEGER, defaultValue: 0 },
  sales: { type: DataTypes.FLOAT, defaultValue: 0 },
  image: { type: DataTypes.TEXT('long') },

  // Land purchase (category Land). Added by migrate-land-building.js.
  // Money already paid is posted as a payment voucher, not stored as a second ledger.
  areaValue: { type: DataTypes.DECIMAL(14, 4), allowNull: true },
  areaUnit: { type: DataTypes.STRING(16), allowNull: true },
  sellerId: { type: DataTypes.INTEGER, allowNull: true },
  sellerName: { type: DataTypes.STRING, allowNull: true },
  purchasePrice: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingPaid: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingPosted: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  openingVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  openingPaymentVoucherId: { type: DataTypes.INTEGER, allowNull: true },
  deedStatus: { type: DataTypes.STRING(32), allowNull: true },
  deedDate: { type: DataTypes.STRING(16), allowNull: true },
  deedFile: { type: DataTypes.STRING, allowNull: true },
  dealNote: { type: DataTypes.TEXT, allowNull: true },

  // Building (category Building). own_land links a land project; customer_land does not buy land.
  landSource: { type: DataTypes.STRING(32), allowNull: true },
  linkedLandId: { type: DataTypes.INTEGER, allowNull: true },
  landownerId: { type: DataTypes.INTEGER, allowNull: true },
  landownerName: { type: DataTypes.STRING, allowNull: true },
  floors: { type: DataTypes.INTEGER, allowNull: true },
  parkingNote: { type: DataTypes.STRING, allowNull: true },
  parkingSpaces: { type: DataTypes.INTEGER, allowNull: true },
  totalUnits: { type: DataTypes.INTEGER, allowNull: true },
  landownerShareUnits: { type: DataTypes.INTEGER, allowNull: true },

  // Inventory structure used to auto-create flats/plots. Added by migrate-flat-inventory-board.js.
  unitsPerFloor: { type: DataTypes.INTEGER, allowNull: true },
  blocks: { type: DataTypes.STRING(128), allowNull: true },
  totalPlots: { type: DataTypes.INTEGER, allowNull: true },
  roads: { type: DataTypes.INTEGER, allowNull: true },
  defaultSize: { type: DataTypes.FLOAT, allowNull: true },
  defaultRate: { type: DataTypes.FLOAT, allowNull: true },
  defaultParkingCharge: { type: DataTypes.FLOAT, allowNull: true },
  defaultUtilityCharge: { type: DataTypes.FLOAT, allowNull: true },
  plotSizeUnit: { type: DataTypes.STRING(16), allowNull: true },
}, { timestamps: true });

module.exports = Project;