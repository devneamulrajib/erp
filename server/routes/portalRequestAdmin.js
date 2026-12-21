const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { PortalRequest, ChartOfAccount } = require('../models/associations');
const { OFFICE_REQUEST_STATUSES, officeStatusOf, normalizeOfficeStatus } = require('../utils/portalSecurity');

router.use(auth);

router.get('/', async (req, res) => {
  try {
    const { status, q } = req.query;
    const where = {};
    if (status && status !== 'all') {
      const office = normalizeOfficeStatus(status) || status;
      if (office === 'Pending') where.status = { [Op.in]: ['Pending', 'Submitted'] };
      else if (office === 'In Progress') where.status = { [Op.in]: ['In Progress', 'Under Review', 'Processing'] };
      else if (office === 'Resolved') where.status = { [Op.in]: ['Resolved', 'Completed', 'Approved'] };
      else where.status = status;
    }
    if (q) {
      where[Op.or] = [
        { subject: { [Op.like]: `%${q}%` } },
        { details: { [Op.like]: `%${q}%` } },
        { code: { [Op.like]: `%${q}%` } },
      ];
    }
    const items = await PortalRequest.findAll({
      where,
      include: [{ model: ChartOfAccount, as: 'customer', attributes: ['id', 'name', 'mobile', 'email'] }],
      order: [['createdAt', 'DESC']],
    });
    res.json(items.map((row) => {
      const json = row.toJSON();
      json.officeStatus = officeStatusOf(json.status);
      return json;
    }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const item = await PortalRequest.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });
    if (req.body.status !== undefined) {
      const next = normalizeOfficeStatus(req.body.status);
      if (!next) {
        return res.status(400).json({ message: `Status must be one of: ${OFFICE_REQUEST_STATUSES.join(', ')}` });
      }
      item.status = next;
    }
    if (req.body.adminNote !== undefined) item.adminNote = req.body.adminNote;
    await item.save();
    const populated = await PortalRequest.findByPk(item.id, {
      include: [{ model: ChartOfAccount, as: 'customer', attributes: ['id', 'name', 'mobile', 'email'] }],
    });
    const json = populated.toJSON();
    json.officeStatus = officeStatusOf(json.status);
    res.json(json);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
