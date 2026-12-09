// server/routes/officeSupply.js
// Admin side of employee office-supply requests (HRM > Office Supplies).
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { Employee } = require('../models/associations');
const { getEmployeeServiceModels, sendServiceError } = require('../models/EmployeeServices');
const { SUPPLY_CATALOG, SUPPLY_STATUSES, SUPPLY_TRANSITIONS, supplyJson, isValidDateStr } = require('../utils/employeeServices');
const { buildOfficeSupplyPdf, slipNo } = require('../utils/officeSupplyPdf');
const notify = require('../utils/notify');

const notifyEmployee = (...args) =>
  Promise.resolve()
    .then(() => notify.notifyEmployee(...args))
    .catch((e) => console.error('notifyEmployee failed:', e.message));

router.get('/catalog', auth, (req, res) => res.json(SUPPLY_CATALOG));

router.get('/', auth, async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const where = {};
    if (SUPPLY_STATUSES.includes(req.query.status)) where.status = req.query.status;
    if (req.query.employeeId) where.employeeId = req.query.employeeId;
    const { from, to } = req.query;
    if (isValidDateStr(from) || isValidDateStr(to)) {
      where.createdAt = {};
      if (isValidDateStr(from)) where.createdAt[Op.gte] = new Date(`${from}T00:00:00+06:00`);
      if (isValidDateStr(to)) where.createdAt[Op.lte] = new Date(`${to}T23:59:59+06:00`);
    }

    const rows = await OfficeSupplyRequest.findAll({ where, order: [['createdAt', 'DESC']], limit: 500 });
    const ids = [...new Set(rows.map((r) => r.employeeId))];
    const employees = ids.length
      ? await Employee.findAll({ where: { id: ids }, attributes: ['id', 'name', 'code', 'department', 'designation'] })
      : [];
    const byId = Object.fromEntries(employees.map((e) => [e.id, e]));
    res.json(rows.map((r) => supplyJson(r, byId[r.employeeId] || null)));
  } catch (err) {
    sendServiceError(res, err);
  }
});

// Printable A4 slip for one request (hard-copy signature).
router.get('/:id/pdf', auth, async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const row = await OfficeSupplyRequest.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Request not found' });
    const employee = await Employee.findByPk(row.employeeId, {
      attributes: ['id', 'name', 'code', 'department', 'designation'],
    });
    const buf = await buildOfficeSupplyPdf(supplyJson(row, employee));
    const filename = `Office-Supply-${slipNo(row.id)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  } catch (err) {
    if (res.headersSent) return;
    sendServiceError(res, err);
  }
});

// Approve / reject / mark delivered
router.patch('/:id/status', auth, async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const row = await OfficeSupplyRequest.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Request not found' });

    const next = req.body?.status;
    const allowed = SUPPLY_TRANSITIONS[row.status] || [];
    if (!allowed.includes(next)) {
      return res.status(400).json({ message: `A ${row.status.toLowerCase()} request cannot be marked ${String(next || '').toLowerCase()}.` });
    }
    const adminNote = String(req.body?.adminNote || '').trim().slice(0, 500);
    if (next === 'Rejected' && !adminNote) return res.status(400).json({ message: 'Please give a reason for rejecting.' });

    row.status = next;
    if (adminNote) row.adminNote = adminNote;
    row.reviewedBy = req.user?.name || 'Admin';
    row.reviewedAt = new Date();
    if (next === 'Delivered') row.deliveredAt = new Date();
    await row.save();

    const label = { Approved: 'approved', Rejected: 'rejected', Delivered: 'ready / delivered' }[next];
    notifyEmployee(
      row.employeeId,
      'OfficeSupplyRequest',
      `Your office supply request #${row.id} was ${label}${adminNote ? `: ${adminNote}` : ''}`.slice(0, 250),
      'OfficeSupplyRequest',
      row.id,
    );

    const employee = await Employee.findByPk(row.employeeId, { attributes: ['id', 'name', 'code', 'department', 'designation'] });
    res.json(supplyJson(row, employee));
  } catch (err) {
    sendServiceError(res, err);
  }
});

module.exports = router;
