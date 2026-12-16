// server/migrate-crm.js
// CRM clients (pipeline), activity, follow-ups, call logs, visits, transfers.
// Also links a land sale or flat sale to a CRM client.
// Adds tables and columns only. Never drops or rewrites existing data.
// Safe to run more than once. The deploy cron runs each new migrate-*.js once.
//   node migrate-crm.js
require('dotenv').config();
const { DataTypes } = require('sequelize');
const sequelize = require('./config/db');
const LandSale = require('./models/LandSale');
const FlatSale = require('./models/FlatSale');

function tableNameOf(model) {
  const raw = model.getTableName();
  return typeof raw === 'string' ? raw : raw.tableName;
}

async function tableExists(qi, table) {
  try {
    await qi.describeTable(table);
    return true;
  } catch {
    return false;
  }
}

async function addMissingColumns(qi, table, columns) {
  const existing = await qi.describeTable(table);
  for (const [name, spec] of Object.entries(columns)) {
    if (!existing[name]) {
      await qi.addColumn(table, name, spec);
      console.log(`Added ${table}.${name}`);
    } else {
      console.log(`${table}.${name} already exists`);
    }
  }
}

async function ensureIndex(qi, table, name, fields) {
  const indexes = await qi.showIndex(table);
  if (!indexes.some((idx) => idx.name === name)) {
    await qi.addIndex(table, fields, { name });
    console.log(`Indexed ${table}.${fields.join(',')}`);
  }
}

const CLIENT_COLUMNS = {
  code: { type: DataTypes.STRING, allowNull: true, unique: true },
  name: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
  profession: { type: DataTypes.STRING, allowNull: true },
  designation: { type: DataTypes.STRING, allowNull: true },
  company: { type: DataTypes.STRING, allowNull: true },
  phone: { type: DataTypes.STRING, allowNull: true },
  altPhone: { type: DataTypes.STRING, allowNull: true },
  email: { type: DataTypes.STRING, allowNull: true },
  type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Buyer' },
  purpose: { type: DataTypes.STRING, allowNull: true },
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'New Lead' },
  priority: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Medium' },
  source: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Referral' },
  propertyType: { type: DataTypes.STRING, allowNull: true },
  projectInterest: { type: DataTypes.STRING, allowNull: true },
  budgetMin: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  budgetMax: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  location: { type: DataTypes.STRING, allowNull: true },
  address: { type: DataTypes.STRING, allowNull: true },
  reqLand: { type: DataTypes.STRING, allowNull: true },
  reqFlat: { type: DataTypes.STRING, allowNull: true },
  reqFacing: { type: DataTypes.STRING, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  tags: { type: DataTypes.STRING, allowNull: true },
  calledAt: { type: DataTypes.DATE, allowNull: true },
  assignedUserId: { type: DataTypes.INTEGER, allowNull: true },
  assignedUserName: { type: DataTypes.STRING, allowNull: true },
  assignedAt: { type: DataTypes.DATE, allowNull: true },
  customerId: { type: DataTypes.INTEGER, allowNull: true },
  createdById: { type: DataTypes.INTEGER, allowNull: true },
  createdByName: { type: DataTypes.STRING, allowNull: true },
  createdAt: { type: DataTypes.DATE, allowNull: true },
  updatedAt: { type: DataTypes.DATE, allowNull: true },
};

async function ensureClients(qi) {
  const table = 'crm_clients';
  if (!(await tableExists(qi, table))) {
    await qi.createTable(table, {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      ...CLIENT_COLUMNS,
    });
    console.log(`Created ${table}`);
  } else {
    console.log(`${table} already exists`);
  }
  await addMissingColumns(qi, table, CLIENT_COLUMNS);
  await ensureIndex(qi, table, 'crm_clients_status', ['status']);
  await ensureIndex(qi, table, 'crm_clients_assigned', ['assignedUserId']);
  await ensureIndex(qi, table, 'crm_clients_customer', ['customerId']);
}

async function ensureSimple(qi, table, extra, indexes) {
  if (!(await tableExists(qi, table))) {
    await qi.createTable(table, {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      ...extra,
    });
    console.log(`Created ${table}`);
  } else {
    console.log(`${table} already exists`);
  }
  await addMissingColumns(qi, table, extra);
  for (const [name, fields] of indexes) {
    await ensureIndex(qi, table, name, fields);
  }
}

async function linkSale(qi, model) {
  const table = tableNameOf(model);
  if (!(await tableExists(qi, table))) {
    console.log(`${table} does not exist yet (server start creates it). crmClientId will be added once it does.`);
    return;
  }
  await addMissingColumns(qi, table, {
    crmClientId: { type: DataTypes.INTEGER, allowNull: true },
  });
  await ensureIndex(qi, table, `${table}_crm_client`, ['crmClientId']);
}

async function run() {
  const qi = sequelize.getQueryInterface();
  await ensureClients(qi);
  await ensureSimple(qi, 'crm_activities', {
    clientId: { type: DataTypes.INTEGER, allowNull: false },
    kind: { type: DataTypes.STRING, allowNull: false, defaultValue: 'note' },
    body: { type: DataTypes.TEXT, allowNull: true },
    meta: { type: DataTypes.TEXT, allowNull: true },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    userName: { type: DataTypes.STRING, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true },
  }, [['crm_activities_client', ['clientId']]]);
  await ensureSimple(qi, 'crm_follow_ups', {
    clientId: { type: DataTypes.INTEGER, allowNull: false },
    dueDate: { type: DataTypes.STRING(10), allowNull: false, defaultValue: '' },
    priority: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Medium' },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    followUpType: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Regular' },
    callOutcome: { type: DataTypes.STRING, allowNull: true },
    callMethod: { type: DataTypes.STRING, allowNull: true },
    leadStatus: { type: DataTypes.STRING, allowNull: true },
    offer: { type: DataTypes.STRING, allowNull: true },
    assignedUserId: { type: DataTypes.INTEGER, allowNull: true },
    assignedUserName: { type: DataTypes.STRING, allowNull: true },
    completedAt: { type: DataTypes.DATE, allowNull: true },
    createdById: { type: DataTypes.INTEGER, allowNull: true },
    createdByName: { type: DataTypes.STRING, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true },
    updatedAt: { type: DataTypes.DATE, allowNull: true },
  }, [
    ['crm_follow_ups_client', ['clientId']],
    ['crm_follow_ups_due', ['dueDate']],
    ['crm_follow_ups_status', ['status']],
  ]);
  await ensureSimple(qi, 'crm_call_logs', {
    clientId: { type: DataTypes.INTEGER, allowNull: false },
    direction: { type: DataTypes.STRING, allowNull: false, defaultValue: 'outgoing' },
    outcome: { type: DataTypes.STRING, allowNull: true },
    method: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Call' },
    leadStatus: { type: DataTypes.STRING, allowNull: true },
    offer: { type: DataTypes.STRING, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'completed' },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    userName: { type: DataTypes.STRING, allowNull: true },
    calledAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true },
  }, [['crm_call_logs_client', ['clientId']]]);
  await ensureSimple(qi, 'crm_visits', {
    clientId: { type: DataTypes.INTEGER, allowNull: false },
    followUpId: { type: DataTypes.INTEGER, allowNull: true },
    visitDate: { type: DataTypes.STRING(10), allowNull: false, defaultValue: '' },
    visitTime: { type: DataTypes.STRING, allowNull: true },
    location: { type: DataTypes.STRING, allowNull: true },
    propertyType: { type: DataTypes.STRING, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'upcoming' },
    assignedUserId: { type: DataTypes.INTEGER, allowNull: true },
    assignedUserName: { type: DataTypes.STRING, allowNull: true },
    createdById: { type: DataTypes.INTEGER, allowNull: true },
    createdByName: { type: DataTypes.STRING, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true },
    updatedAt: { type: DataTypes.DATE, allowNull: true },
  }, [
    ['crm_visits_client', ['clientId']],
    ['crm_visits_date', ['visitDate']],
  ]);
  await ensureSimple(qi, 'crm_transfers', {
    clientId: { type: DataTypes.INTEGER, allowNull: false },
    fromUserId: { type: DataTypes.INTEGER, allowNull: true },
    fromUserName: { type: DataTypes.STRING, allowNull: true },
    toUserId: { type: DataTypes.INTEGER, allowNull: false },
    toUserName: { type: DataTypes.STRING, allowNull: true },
    reason: { type: DataTypes.TEXT, allowNull: true },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'pending' },
    decidedById: { type: DataTypes.INTEGER, allowNull: true },
    decidedByName: { type: DataTypes.STRING, allowNull: true },
    decidedAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true },
    updatedAt: { type: DataTypes.DATE, allowNull: true },
  }, [
    ['crm_transfers_client', ['clientId']],
    ['crm_transfers_status', ['status']],
  ]);
  await linkSale(qi, LandSale);
  await linkSale(qi, FlatSale);
  console.log('Done.');
}

module.exports = { run };

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
