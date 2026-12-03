// server/routes/portalEmployeeSupplies.js
// Office supply requests (tissue, pen, notebook, ...) for the signed-in employee.
// Mounted from portalEmployee.js at /supplies, so portalAuth + requireRole('employee')
// have already run and req.portalUser is available.
const router = require('express').Router();
const { Employee } = require('../models/associations');
const { getEmployeeServiceModels, sendServiceError } = require('../models/EmployeeServices');
const { SUPPLY_CATALOG, cleanSupplyItems, supplyJson, isValidDateStr, todayStr } = require('../utils/employeeServices');
const notify = require('../utils/notify');

const notifyAdmin = (...args) =>
  Promise.resolve()
    .then(() => notify.notifyAdmin(...args))
    .catch((e) => console.error('notifyAdmin failed:', e.message));

const me = (req) => req.portalUser.customerId;

// Catalog + my last 50 requests
router.get('/', async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const rows = await OfficeSupplyRequest.findAll({
      where: { employeeId: me(req) },
      order: [['createdAt', 'DESC']],
      limit: 50,
    });
    res.json({ catalog: SUPPLY_CATALOG, requests: rows.map((r) => supplyJson(r)) });
  } catch (err) {
    sendServiceError(res, err);
  }
});

router.post('/', async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const { items, error } = cleanSupplyItems(req.body?.items);
    if (error) return res.status(400).json({ message: error });

    const neededBy = req.body?.neededBy || null;
    if (neededBy && (!isValidDateStr(neededBy) || neededBy < todayStr())) {
      return res.status(400).json({ message: 'Needed-by date must be today or later.' });
    }
    const note = String(req.body?.note || '').trim().slice(0, 1000) || null;

    const row = await OfficeSupplyRequest.create({
      employeeId: me(req),
      items: JSON.stringify(items),
      note,
      neededBy,
      status: 'Pending',
    });

    const emp = await Employee.findByPk(me(req), { attributes: ['name', 'code'] });
    const summary = items.map((i) => `${i.name} ×${i.qty}`).join(', ');
    notifyAdmin(
      'OfficeSupplyRequest',
      `${emp?.name || 'Employee'} (${emp?.code || '-'}) requested office supplies: ${summary}`.slice(0, 250),
      'OfficeSupplyRequest',
      row.id,
    );

    res.status(201).json(supplyJson(row));
  } catch (err) {
    sendServiceError(res, err);
  }
});

// Cancel my own request while it is still pending
router.delete('/:id', async (req, res) => {
  try {
    const { OfficeSupplyRequest } = getEmployeeServiceModels();
    const row = await OfficeSupplyRequest.findOne({ where: { id: req.params.id, employeeId: me(req) } });
    if (!row) return res.status(404).json({ message: 'Request not found' });
    if (row.status !== 'Pending') return res.status(400).json({ message: 'Only pending requests can be cancelled.' });
    row.status = 'Cancelled';
    await row.save();
    res.json(supplyJson(row));
  } catch (err) {
    sendServiceError(res, err);
  }
});

module.exports = router;
