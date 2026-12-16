// CRM clients, follow-ups, calls, visits, transfers, and reports.
// Staff with the CRM section can use it. Sales staff see unassigned clients
// and the ones they created or own. Admins and managers see everyone.
const router = require('express').Router();
const { Op } = require('sequelize');
const multer = require('multer');
const auth = require('../middleware/auth');
const { requireModule } = require('../middleware/permissions');
const { isAdminUser } = require('../config/permissions');
const sequelize = require('../config/db');
const User = require('../models/User');
const Customer = require('../models/Customer');
const CrmClient = require('../models/CrmClient');
const CrmActivity = require('../models/CrmActivity');
const CrmFollowUp = require('../models/CrmFollowUp');
const CrmCallLog = require('../models/CrmCallLog');
const CrmVisit = require('../models/CrmVisit');
const CrmTransfer = require('../models/CrmTransfer');
const LandSale = require('../models/LandSale');
const FlatSale = require('../models/FlatSale');
const T = require('../utils/dhakaTime');
const crm = require('../utils/crm');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const STAFF_ROLES = ['superadmin', 'admin', 'manager', 'sales'];

router.use(auth, requireModule('crm'));

function privileged(user) {
  return isAdminUser(user) || user.role === 'manager';
}

function scopeWhere(user) {
  if (privileged(user)) return {};
  return {
    [Op.or]: [
      { assignedUserId: null },
      { assignedUserId: user.id },
      { createdById: user.id },
    ],
  };
}

function canTouch(user, client) {
  if (!client) return false;
  if (privileged(user)) return true;
  return Number(client.assignedUserId) === Number(user.id)
    || Number(client.createdById) === Number(user.id);
}

function sendErr(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error('CRM error:', err);
  res.status(status).json({ message: err.message || 'Something went wrong' });
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function findVisible(user, id) {
  const client = await CrmClient.findByPk(id);
  if (!client) return null;
  if (privileged(user)) return client;
  const visible = client.assignedUserId == null
    || Number(client.assignedUserId) === Number(user.id)
    || Number(client.createdById) === Number(user.id);
  return visible ? client : null;
}

async function logActivity(clientId, user, kind, body, meta) {
  return CrmActivity.create({
    clientId,
    kind,
    body: body || '',
    meta: meta ? JSON.stringify(meta) : null,
    userId: user?.id || null,
    userName: user?.name || '',
  });
}

function stampCode(row) {
  if (row.code) return row;
  row.code = `CL-${String(row.id).padStart(4, '0')}`;
  return row.save();
}

function generateCustomerCode() {
  return `CUS${Math.floor(1000000 + Math.random() * 9000000)}`;
}

function plainList(rows) {
  return rows.map((row) => (row.get ? row.get({ plain: true }) : row));
}

function parseMeta(row) {
  const plain = row.get ? row.get({ plain: true }) : { ...row };
  if (plain.meta) {
    try { plain.meta = JSON.parse(plain.meta); } catch { /* keep the string */ }
  }
  return plain;
}

router.get('/options', (req, res) => {
  res.json({
    statuses: crm.STATUSES,
    types: crm.TYPES,
    purposes: crm.PURPOSES,
    sources: crm.SOURCES,
    propertyTypes: crm.PROPERTY_TYPES,
    priorities: crm.PRIORITIES,
    callOutcomes: crm.CALL_OUTCOMES,
    callMethods: crm.CALL_METHODS,
    leadStatuses: crm.LEAD_STATUSES,
    followStatuses: crm.FOLLOW_STATUSES,
    visitStatuses: crm.VISIT_STATUSES,
  });
});

router.get('/staff', async (req, res) => {
  try {
    const users = await User.findAll({
      where: { role: { [Op.in]: STAFF_ROLES }, isActive: { [Op.ne]: false } },
      attributes: ['id', 'name', 'email', 'role'],
      order: [['name', 'ASC']],
    });
    res.json(users);
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/summary', async (req, res) => {
  try {
    const where = scopeWhere(req.user);
    const today = T.todayStr();
    const monthStart = `${today.slice(0, 7)}-01`;
    const { start } = T.monthToDateBounds(today);
    const clients = await CrmClient.findAll({
      where,
      attributes: ['id', 'code', 'name', 'phone', 'status', 'source', 'priority', 'assignedUserId', 'assignedUserName', 'customerId', 'createdAt'],
      order: [['createdAt', 'DESC']],
    });
    const ids = clients.map((c) => c.id);
    const dueWhere = {
      status: 'pending',
      dueDate: { [Op.lte]: today },
      ...(ids.length ? { clientId: { [Op.in]: ids } } : { clientId: -1 }),
    };
    const [followUpsDue, due] = ids.length
      ? await Promise.all([
        CrmFollowUp.count({ where: dueWhere }),
        CrmFollowUp.findAll({ where: dueWhere, order: [['dueDate', 'ASC']], limit: 8 }),
      ])
      : [0, []];
    const byStatus = {};
    const bySource = {};
    crm.STATUSES.forEach((s) => { byStatus[s] = 0; });
    let converted = 0;
    let unassigned = 0;
    let newThisMonth = 0;
    const trendMap = {};
    const [year, month] = today.split('-').map(Number);
    for (let i = 5; i >= 0; i -= 1) {
      const key = new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7);
      trendMap[key] = 0;
    }
    clients.forEach((c) => {
      const status = c.status || 'New Lead';
      byStatus[status] = (byStatus[status] || 0) + 1;
      const source = c.source || 'Other';
      bySource[source] = (bySource[source] || 0) + 1;
      if (c.customerId) converted += 1;
      if (!c.assignedUserId) unassigned += 1;
      if (c.createdAt && new Date(c.createdAt) >= start) newThisMonth += 1;
      const key = c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }).slice(0, 7) : '';
      if (key && Object.prototype.hasOwnProperty.call(trendMap, key)) trendMap[key] += 1;
    });
    const open = clients.filter((c) => c.status !== 'Booking Completed' && c.status !== 'Junk Lead').length;
    res.json({
      total: clients.length,
      open,
      won: byStatus['Booking Completed'] || 0,
      junk: byStatus['Junk Lead'] || 0,
      unassigned,
      newThisMonth,
      converted,
      followUpsDue,
      byStatus: Object.entries(byStatus).map(([name, value]) => ({ name, value })),
      bySource: Object.entries(bySource).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      trend: Object.entries(trendMap).map(([label, clientsCount]) => ({ label: label.slice(5), clients: clientsCount })),
      followUps: due.map((f) => {
        const owner = clients.find((c) => c.id === f.clientId);
        return {
          id: f.id,
          clientId: f.clientId,
          name: owner?.name || 'Client',
          code: owner?.code || '',
          phone: owner?.phone || '',
          date: f.dueDate,
          status: f.status,
          priority: f.priority,
        };
      }),
      recent: clients.slice(0, 8).map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        status: c.status,
        source: c.source,
        owner: c.assignedUserName || '',
        phone: c.phone || '',
      })),
      monthStart,
    });
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/reports', async (req, res) => {
  try {
    const where = scopeWhere(req.user);
    const today = T.todayStr();
    const { start } = T.monthToDateBounds(today);
    const clients = await CrmClient.findAll({
      where,
      attributes: ['id', 'status', 'source', 'type', 'priority', 'assignedUserId', 'assignedUserName', 'customerId', 'createdAt'],
    });
    const ids = clients.map((c) => c.id);
    const childWhere = ids.length ? { clientId: { [Op.in]: ids } } : { clientId: -1 };
    const [calls, visits, followUps] = await Promise.all([
      CrmCallLog.count({ where: { ...childWhere, createdAt: { [Op.gte]: start } } }),
      CrmVisit.count({ where: { ...childWhere, status: 'upcoming', visitDate: { [Op.gte]: today } } }),
      CrmFollowUp.count({ where: { ...childWhere, status: 'pending', dueDate: { [Op.lte]: today } } }),
    ]);
    const bucket = (keyFn) => {
      const map = {};
      clients.forEach((c) => {
        const key = keyFn(c) || '—';
        map[key] = (map[key] || 0) + 1;
      });
      return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    };
    res.json({
      total: clients.length,
      converted: clients.filter((c) => c.customerId).length,
      callsThisMonth: calls,
      visitsUpcoming: visits,
      followUpsDue: followUps,
      byStatus: bucket((c) => c.status),
      bySource: bucket((c) => c.source),
      byType: bucket((c) => c.type),
      byPriority: bucket((c) => c.priority),
      byAssignee: bucket((c) => c.assignedUserName || 'Unassigned'),
    });
  } catch (err) {
    sendErr(res, err);
  }
});

function listFilters(query, user) {
  const where = { ...scopeWhere(user) };
  const and = [];
  if (query.status) and.push({ status: crm.normStatus(query.status) });
  if (query.source) and.push({ source: String(query.source).trim() });
  if (query.type) and.push({ type: crm.normType(query.type) });
  if (query.priority) and.push({ priority: crm.normPriority(query.priority) });
  if (query.tag) and.push({ tags: { [Op.like]: `%${String(query.tag).replace(/[%_]/g, '').trim()}%` } });
  if (query.assigned === 'me') and.push({ assignedUserId: user.id });
  else if (query.assigned === 'none') and.push({ assignedUserId: null });
  else if (query.assigned && /^\d+$/.test(String(query.assigned))) and.push({ assignedUserId: Number(query.assigned) });
  const q = String(query.q || query.search || '').replace(/[%_]/g, '').trim();
  if (q) {
    and.push({
      [Op.or]: ['name', 'phone', 'altPhone', 'email', 'code', 'company', 'tags', 'location'].map((field) => ({
        [field]: { [Op.like]: `%${q}%` },
      })),
    });
  }
  if (and.length) where[Op.and] = and;
  return where;
}

router.get('/clients', async (req, res) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const where = listFilters(req.query, req.user);
    const rows = await CrmClient.findAll({ where, order: [['createdAt', 'DESC']], limit });
    const total = await CrmClient.count({ where });
    res.json({ rows: rows.map(crm.shapeClient), total });
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/clients', async (req, res) => {
  try {
    const data = crm.clientPayload(req.body);
    if (!data.name) return res.status(400).json({ message: 'Add the client’s name' });
    const row = await CrmClient.create({
      ...data,
      createdById: req.user.id,
      createdByName: req.user.name || '',
    });
    await stampCode(row);
    await logActivity(row.id, req.user, 'created', `Added ${row.name}`, { status: row.status, source: row.source });
    res.status(201).json(crm.shapeClient(row));
  } catch (err) {
    sendErr(res, err);
  }
});

async function importRows(rows, user) {
  const list = Array.isArray(rows) ? rows.slice(0, 500) : [];
  const errors = [];
  let imported = 0;
  for (let i = 0; i < list.length; i += 1) {
    const data = crm.clientPayload(list[i]);
    if (!data.name) {
      errors.push({ row: i + 2, message: 'Name is missing' });
      continue;
    }
    const row = await CrmClient.create({
      ...data,
      createdById: user.id,
      createdByName: user.name || '',
    });
    await stampCode(row);
    await logActivity(row.id, user, 'import', `Imported ${row.name}`);
    imported += 1;
  }
  return { imported, skipped: errors.length, errors: errors.slice(0, 20) };
}

router.post('/clients/import', upload.single('file'), async (req, res) => {
  try {
    let rows = [];
    if (req.file) {
      const name = String(req.file.originalname || '').toLowerCase();
      rows = name.endsWith('.xlsx') || name.endsWith('.xls')
        ? crm.rowsFromSheet(req.file.buffer)
        : crm.parseCsv(req.file.buffer.toString('utf8'));
    } else if (req.body && req.body.csv) {
      rows = crm.parseCsv(req.body.csv);
    } else if (Array.isArray(req.body?.clients)) {
      rows = req.body.clients;
    }
    if (!rows.length) return res.status(400).json({ message: 'No clients to import. Use a CSV or Excel file with a name column.' });
    const result = await importRows(rows, req.user);
    res.status(201).json(result);
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/clients/:id', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    const id = client.id;
    const [activities, followUps, calls, visits, transfers, customer, landSales, flatSales] = await Promise.all([
      CrmActivity.findAll({ where: { clientId: id }, order: [['createdAt', 'DESC']], limit: 80 }),
      CrmFollowUp.findAll({ where: { clientId: id }, order: [['dueDate', 'ASC']] }),
      CrmCallLog.findAll({ where: { clientId: id }, order: [['createdAt', 'DESC']], limit: 50 }),
      CrmVisit.findAll({ where: { clientId: id }, order: [['visitDate', 'DESC']] }),
      CrmTransfer.findAll({ where: { clientId: id }, order: [['createdAt', 'DESC']], limit: 20 }),
      client.customerId ? Customer.findByPk(client.customerId, { attributes: ['id', 'code', 'name', 'mobile'] }) : null,
      LandSale.findAll({ where: { crmClientId: id }, attributes: ['id', 'code', 'buyerName', 'salePrice', 'status', 'date'], limit: 20 }),
      FlatSale.findAll({ where: { crmClientId: id }, attributes: ['id', 'code', 'grandTotal', 'status', 'date'], limit: 20 }),
    ]);
    res.json({
      client: { ...crm.shapeClient(client), customer: customer ? customer.get({ plain: true }) : null },
      activities: activities.map(parseMeta),
      followUps: plainList(followUps),
      calls: plainList(calls),
      visits: plainList(visits),
      transfers: plainList(transfers),
      landSales: plainList(landSales),
      flatSales: plainList(flatSales),
    });
  } catch (err) {
    sendErr(res, err);
  }
});

router.put('/clients/:id', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!canTouch(req.user, client)) {
      return res.status(403).json({ message: 'Claim this client before editing it' });
    }
    const prev = client.status;
    const data = crm.clientPayload(req.body, { partial: true });
    if (data.name !== undefined && !data.name) return res.status(400).json({ message: 'The name cannot be empty' });
    Object.assign(client, data);
    await client.save();
    if (data.status && data.status !== prev) {
      await logActivity(client.id, req.user, 'status', `Stage changed from ${prev} to ${data.status}`);
    } else {
      await logActivity(client.id, req.user, 'edit', `Updated ${client.name}`);
    }
    res.json(crm.shapeClient(client));
  } catch (err) {
    sendErr(res, err);
  }
});

router.delete('/clients/:id', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!canTouch(req.user, client)) {
      return res.status(403).json({ message: 'You can only delete a client assigned to you' });
    }
    const id = client.id;
    await sequelize.transaction(async (t) => {
      await CrmActivity.destroy({ where: { clientId: id }, transaction: t });
      await CrmFollowUp.destroy({ where: { clientId: id }, transaction: t });
      await CrmCallLog.destroy({ where: { clientId: id }, transaction: t });
      await CrmVisit.destroy({ where: { clientId: id }, transaction: t });
      await CrmTransfer.destroy({ where: { clientId: id }, transaction: t });
      await LandSale.update({ crmClientId: null }, { where: { crmClientId: id }, transaction: t });
      await FlatSale.update({ crmClientId: null }, { where: { crmClientId: id }, transaction: t });
      await client.destroy({ transaction: t });
    });
    res.json({ message: 'Deleted' });
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/clients/:id/claim', async (req, res) => {
  try {
    const [count] = await CrmClient.update({
      assignedUserId: req.user.id,
      assignedUserName: req.user.name || '',
      assignedAt: new Date(),
    }, { where: { id: req.params.id, assignedUserId: null } });
    if (!count) {
      const existing = await CrmClient.findByPk(req.params.id, { attributes: ['id', 'assignedUserName'] });
      if (!existing) return res.status(404).json({ message: 'Client not found' });
      return res.status(409).json({
        message: 'Already claimed',
        assignedUserName: existing.assignedUserName || 'someone else',
      });
    }
    const client = await findVisible(req.user, req.params.id);
    await logActivity(client.id, req.user, 'claim', `${req.user.name || 'Staff'} claimed this client`);
    res.json(crm.shapeClient(client));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/clients/:id/assign', async (req, res) => {
  try {
    if (!privileged(req.user)) {
      return res.status(403).json({ message: 'Only a manager or admin can assign a client to someone else' });
    }
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    const userId = Number(req.body.userId);
    if (!userId) return res.status(400).json({ message: 'Choose a staff member' });
    const staff = await User.findByPk(userId, { attributes: ['id', 'name', 'role', 'isActive'] });
    if (!staff || staff.isActive === false || !STAFF_ROLES.includes(staff.role)) {
      return res.status(400).json({ message: 'That person cannot take CRM clients' });
    }
    client.assignedUserId = staff.id;
    client.assignedUserName = staff.name || '';
    client.assignedAt = new Date();
    await client.save();
    await logActivity(client.id, req.user, 'assign', `Assigned to ${staff.name}`);
    res.json(crm.shapeClient(client));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/clients/:id/convert', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!canTouch(req.user, client)) {
      return res.status(403).json({ message: 'Claim this client before converting it' });
    }
    if (client.customerId) {
      const existing = await Customer.findByPk(client.customerId);
      return res.json({ client: crm.shapeClient(client), customer: existing, already: true });
    }
    if (!client.phone) return res.status(400).json({ message: 'Add a phone number before converting to a customer' });
    const customer = await Customer.create({
      code: generateCustomerCode(),
      name: client.name,
      mobile: client.phone,
      email: client.email || null,
      address: client.address || client.location || null,
      nid: crm.text(req.body.nid, 40) || null,
    });
    client.customerId = customer.id;
    client.status = 'Booking Completed';
    await client.save();
    await logActivity(client.id, req.user, 'convert', `Converted to customer ${customer.code}`, { customerId: customer.id });
    res.status(201).json({ client: crm.shapeClient(client), customer, already: false });
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/clients/:id/notes', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.params.id);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    const body = crm.text(req.body.body || req.body.note || req.body.text, 4000);
    if (!body) return res.status(400).json({ message: 'Write a note first' });
    const row = await logActivity(client.id, req.user, 'note', body);
    res.status(201).json(parseMeta(row));
  } catch (err) {
    sendErr(res, err);
  }
});

function followPayload(body, user, client) {
  const dueDate = String(body.dueDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw httpError(400, 'Add a due date');
  const status = crm.FOLLOW_STATUSES.includes(body.status) ? body.status : 'pending';
  return {
    clientId: client.id,
    dueDate,
    priority: crm.normPriority(body.priority),
    status,
    notes: crm.text(body.notes, 4000),
    followUpType: crm.text(body.followUpType, 40) || 'Regular',
    callOutcome: crm.text(body.callOutcome, 40),
    callMethod: crm.text(body.callMethod, 40),
    leadStatus: crm.text(body.leadStatus, 40),
    offer: crm.text(body.offer, 80),
    assignedUserId: client.assignedUserId || user.id,
    assignedUserName: client.assignedUserName || user.name || '',
    completedAt: status === 'completed' ? new Date() : null,
    createdById: user.id,
    createdByName: user.name || '',
  };
}

router.get('/follow-ups', async (req, res) => {
  try {
    const clients = await CrmClient.findAll({ where: scopeWhere(req.user), attributes: ['id', 'name', 'code', 'phone'] });
    const ids = clients.map((c) => c.id);
    if (!ids.length) return res.json([]);
    const where = { clientId: { [Op.in]: ids } };
    if (req.query.status && crm.FOLLOW_STATUSES.includes(req.query.status)) where.status = req.query.status;
    if (req.query.clientId) {
      const id = Number(req.query.clientId);
      if (!ids.includes(id)) return res.json([]);
      where.clientId = id;
    }
    const today = T.todayStr();
    if (req.query.due === 'overdue') {
      where.status = 'pending';
      where.dueDate = { [Op.lt]: today };
    } else if (req.query.due === 'today') {
      where.dueDate = today;
    } else if (req.query.due === 'upcoming') {
      where.dueDate = { [Op.gt]: today };
    }
    const rows = await CrmFollowUp.findAll({ where, order: [['dueDate', 'ASC']], limit: 300 });
    const byId = new Map(clients.map((c) => [c.id, c]));
    res.json(rows.map((row) => {
      const client = byId.get(row.clientId);
      return { ...row.get({ plain: true }), clientName: client?.name || '', clientCode: client?.code || '', clientPhone: client?.phone || '' };
    }));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/follow-ups', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.body.clientId);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!canTouch(req.user, client) && client.assignedUserId != null) {
      return res.status(403).json({ message: 'This client is assigned to someone else' });
    }
    const row = await CrmFollowUp.create(followPayload(req.body, req.user, client));
    if (client.status === 'New Lead') {
      client.status = 'Follow Up';
      await client.save();
    }
    await logActivity(client.id, req.user, 'followup', `Follow-up on ${row.dueDate}`, { followUpId: row.id });
    res.status(201).json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

router.put('/follow-ups/:id', async (req, res) => {
  try {
    const row = await CrmFollowUp.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Follow-up not found' });
    const client = await findVisible(req.user, row.clientId);
    if (!client || !canTouch(req.user, client)) return res.status(403).json({ message: 'You cannot change this follow-up' });
    if (req.body.dueDate) {
      const dueDate = String(req.body.dueDate).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return res.status(400).json({ message: 'Add a due date' });
      row.dueDate = dueDate;
    }
    if (req.body.priority) row.priority = crm.normPriority(req.body.priority);
    if (req.body.notes !== undefined) row.notes = crm.text(req.body.notes, 4000);
    if (req.body.followUpType) row.followUpType = crm.text(req.body.followUpType, 40);
    if (req.body.status && crm.FOLLOW_STATUSES.includes(req.body.status)) {
      row.status = req.body.status;
      row.completedAt = req.body.status === 'completed' ? new Date() : null;
    }
    await row.save();
    res.json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

router.delete('/follow-ups/:id', async (req, res) => {
  try {
    const row = await CrmFollowUp.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Follow-up not found' });
    const client = await findVisible(req.user, row.clientId);
    if (!client || !canTouch(req.user, client)) return res.status(403).json({ message: 'You cannot delete this follow-up' });
    await row.destroy();
    res.json({ message: 'Deleted' });
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/calls', async (req, res) => {
  try {
    const clients = await CrmClient.findAll({ where: scopeWhere(req.user), attributes: ['id', 'name', 'code', 'phone'] });
    const ids = clients.map((c) => c.id);
    if (!ids.length) return res.json([]);
    const where = { clientId: { [Op.in]: ids } };
    if (req.query.outcome) where.outcome = String(req.query.outcome);
    if (req.query.clientId) {
      const id = Number(req.query.clientId);
      if (!ids.includes(id)) return res.json([]);
      where.clientId = id;
    }
    const q = String(req.query.q || '').replace(/[%_]/g, '').trim();
    const rows = await CrmCallLog.findAll({ where, order: [['createdAt', 'DESC']], limit: 300 });
    const byId = new Map(clients.map((c) => [c.id, c]));
    let list = rows.map((row) => {
      const client = byId.get(row.clientId);
      return { ...row.get({ plain: true }), clientName: client?.name || '', clientCode: client?.code || '', clientPhone: client?.phone || '' };
    });
    if (q) {
      const needle = q.toLowerCase();
      list = list.filter((row) => [row.clientName, row.clientPhone, row.notes, row.outcome, row.userName]
        .some((v) => String(v || '').toLowerCase().includes(needle)));
    }
    res.json(list);
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/calls', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.body.clientId);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    const outcome = crm.CALL_OUTCOMES.includes(req.body.outcome) ? req.body.outcome : crm.text(req.body.outcome, 40);
    if (!outcome) return res.status(400).json({ message: 'Choose how the call went' });
    const leadStatus = crm.LEAD_STATUSES.includes(req.body.leadStatus) ? req.body.leadStatus : '';
    const method = crm.CALL_METHODS.includes(req.body.method) ? req.body.method : 'Call';
    const direction = req.body.direction === 'incoming' ? 'incoming' : 'outgoing';
    const notes = crm.text(req.body.notes, 4000);
    let status = 'completed';
    if (req.body.scheduleFollowUp || leadStatus === 'Followup') status = 'follow-up';
    if (leadStatus === 'Dropped') status = 'dropped';
    const row = await CrmCallLog.create({
      clientId: client.id,
      direction,
      outcome,
      method,
      leadStatus,
      offer: crm.text(req.body.offer, 80),
      notes,
      status,
      userId: req.user.id,
      userName: req.user.name || '',
      calledAt: new Date(),
    });
    client.calledAt = new Date();
    if (leadStatus === 'Interested' && client.status === 'New Lead') client.status = 'Follow Up';
    if (leadStatus === 'Dropped') client.status = 'Junk Lead';
    if (leadStatus === 'Not Interested' && client.status === 'New Lead') client.status = 'Follow Up';
    await client.save();
    await logActivity(client.id, req.user, 'call', `${method}: ${outcome}${leadStatus ? ` · ${leadStatus}` : ''}`, { callId: row.id });
    let followUp = null;
    if (req.body.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.dueDate).slice(0, 10))) {
      followUp = await CrmFollowUp.create(followPayload({
        dueDate: req.body.dueDate,
        priority: req.body.priority,
        notes: notes || `Call: ${outcome}`,
        callOutcome: outcome,
        callMethod: method,
        leadStatus,
        offer: req.body.offer,
      }, req.user, client));
    }
    res.status(201).json({ call: row, followUp, client: crm.shapeClient(client) });
  } catch (err) {
    sendErr(res, err);
  }
});

router.delete('/calls/:id', async (req, res) => {
  try {
    const row = await CrmCallLog.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Call not found' });
    const client = await findVisible(req.user, row.clientId);
    if (!client || !canTouch(req.user, client)) return res.status(403).json({ message: 'You cannot delete this call' });
    await row.destroy();
    res.json({ message: 'Deleted' });
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/visits', async (req, res) => {
  try {
    const clients = await CrmClient.findAll({ where: scopeWhere(req.user), attributes: ['id', 'name', 'code', 'phone'] });
    const ids = clients.map((c) => c.id);
    if (!ids.length) return res.json([]);
    const where = { clientId: { [Op.in]: ids } };
    if (req.query.status && crm.VISIT_STATUSES.includes(req.query.status)) where.status = req.query.status;
    const rows = await CrmVisit.findAll({ where, order: [['visitDate', 'ASC']], limit: 300 });
    const byId = new Map(clients.map((c) => [c.id, c]));
    res.json(rows.map((row) => {
      const client = byId.get(row.clientId);
      return { ...row.get({ plain: true }), clientName: client?.name || '', clientCode: client?.code || '', clientPhone: client?.phone || '' };
    }));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/visits', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.body.clientId);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    const visitDate = String(req.body.visitDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) return res.status(400).json({ message: 'Add the visit date' });
    const status = crm.VISIT_STATUSES.includes(req.body.status) ? req.body.status : 'upcoming';
    const row = await CrmVisit.create({
      clientId: client.id,
      followUpId: req.body.followUpId || null,
      visitDate,
      visitTime: crm.text(req.body.visitTime, 20),
      location: crm.text(req.body.location, 150),
      propertyType: crm.text(req.body.propertyType, 50),
      notes: crm.text(req.body.notes, 4000),
      status,
      assignedUserId: client.assignedUserId || req.user.id,
      assignedUserName: client.assignedUserName || req.user.name || '',
      createdById: req.user.id,
      createdByName: req.user.name || '',
    });
    if (status === 'upcoming' && client.status !== 'Booking Completed' && client.status !== 'Junk Lead') {
      client.status = 'Visit';
      await client.save();
    }
    await logActivity(client.id, req.user, 'visit', `Visit on ${visitDate}${row.location ? ` · ${row.location}` : ''}`);
    res.status(201).json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

router.put('/visits/:id', async (req, res) => {
  try {
    const row = await CrmVisit.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Visit not found' });
    const client = await findVisible(req.user, row.clientId);
    if (!client || !canTouch(req.user, client)) return res.status(403).json({ message: 'You cannot change this visit' });
    if (req.body.visitDate) {
      const visitDate = String(req.body.visitDate).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) return res.status(400).json({ message: 'Add the visit date' });
      row.visitDate = visitDate;
    }
    ['visitTime', 'location', 'propertyType', 'notes'].forEach((key) => {
      if (req.body[key] !== undefined) row[key] = crm.text(req.body[key], key === 'notes' ? 4000 : 150);
    });
    if (req.body.status && crm.VISIT_STATUSES.includes(req.body.status)) row.status = req.body.status;
    await row.save();
    res.json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

router.delete('/visits/:id', async (req, res) => {
  try {
    const row = await CrmVisit.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Visit not found' });
    const client = await findVisible(req.user, row.clientId);
    if (!client || !canTouch(req.user, client)) return res.status(403).json({ message: 'You cannot delete this visit' });
    await row.destroy();
    res.json({ message: 'Deleted' });
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/transfers', async (req, res) => {
  try {
    const where = {};
    if (!privileged(req.user)) {
      where[Op.or] = [{ fromUserId: req.user.id }, { toUserId: req.user.id }];
    }
    if (req.query.status) where.status = String(req.query.status);
    const rows = await CrmTransfer.findAll({ where, order: [['createdAt', 'DESC']], limit: 200 });
    const ids = [...new Set(rows.map((r) => r.clientId))];
    const clients = ids.length ? await CrmClient.findAll({ where: { id: ids }, attributes: ['id', 'name', 'code'] }) : [];
    const byId = new Map(clients.map((c) => [c.id, c]));
    res.json(rows.map((row) => {
      const client = byId.get(row.clientId);
      return { ...row.get({ plain: true }), clientName: client?.name || '', clientCode: client?.code || '' };
    }));
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/transfers', async (req, res) => {
  try {
    const client = await findVisible(req.user, req.body.clientId);
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!canTouch(req.user, client)) return res.status(403).json({ message: 'You can only transfer a client you own' });
    const toUserId = Number(req.body.toUserId);
    const staff = await User.findByPk(toUserId, { attributes: ['id', 'name', 'role', 'isActive'] });
    if (!staff || staff.isActive === false || !STAFF_ROLES.includes(staff.role)) {
      return res.status(400).json({ message: 'Choose a staff member who can take CRM clients' });
    }
    if (Number(staff.id) === Number(client.assignedUserId)) {
      return res.status(400).json({ message: 'That person already owns this client' });
    }
    const row = await CrmTransfer.create({
      clientId: client.id,
      fromUserId: req.user.id,
      fromUserName: req.user.name || '',
      toUserId: staff.id,
      toUserName: staff.name || '',
      reason: crm.text(req.body.reason, 1000),
      status: 'pending',
    });
    await logActivity(client.id, req.user, 'transfer', `Transfer requested to ${staff.name}`);
    res.status(201).json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/transfers/:id/decide', async (req, res) => {
  try {
    if (!privileged(req.user)) {
      return res.status(403).json({ message: 'Only a manager or admin can approve a transfer' });
    }
    const row = await CrmTransfer.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Transfer not found' });
    if (row.status !== 'pending') return res.status(400).json({ message: 'This transfer is already decided' });
    const decision = req.body.decision === 'approved' || req.body.status === 'approved' ? 'approved' : 'rejected';
    if (req.body.decision !== 'approved' && req.body.decision !== 'rejected' && req.body.status !== 'approved' && req.body.status !== 'rejected') {
      return res.status(400).json({ message: 'Choose approved or rejected' });
    }
    row.status = decision;
    row.decidedById = req.user.id;
    row.decidedByName = req.user.name || '';
    row.decidedAt = new Date();
    await row.save();
    const client = await CrmClient.findByPk(row.clientId);
    if (client && decision === 'approved') {
      client.assignedUserId = row.toUserId;
      client.assignedUserName = row.toUserName;
      client.assignedAt = new Date();
      await client.save();
      await logActivity(client.id, req.user, 'assign', `Transfer approved. Now with ${row.toUserName}`);
    } else if (client) {
      await logActivity(client.id, req.user, 'transfer', 'Transfer rejected');
    }
    res.json(row);
  } catch (err) {
    sendErr(res, err);
  }
});

module.exports = router;
