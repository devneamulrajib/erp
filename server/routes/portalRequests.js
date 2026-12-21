const router = require('express').Router();
const { portalAuth, requireRole } = require('../middleware/portalAuth');
const { PortalRequest } = require('../models/associations');
const { portalRequestScope } = require('../utils/portalSecurity');
const { notifyAdmin } = require('../utils/notify');

function generateCode() {
  return 'PRQ' + Math.floor(1000000 + Math.random() * 9000000);
}

router.use(portalAuth, requireRole('customer'));

router.get('/', async (req, res) => {
  try {
    const items = await PortalRequest.findAll({
      where: portalRequestScope(req.portalUser),
      order: [['createdAt', 'DESC']],
    });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const item = await PortalRequest.findOne({
      where: { id: req.params.id, ...portalRequestScope(req.portalUser) },
    });
    if (!item) return res.status(404).json({ message: 'Not found' });
    res.json(item);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { subject, details } = req.body;
    if (!subject || !details) {
      return res.status(400).json({ message: 'Subject and details are required' });
    }
    const scope = portalRequestScope(req.portalUser);
    const created = await PortalRequest.create({
      code: generateCode(),
      customerId: scope.customerId,
      accountType: scope.accountType,
      subject,
      details,
      status: 'Pending',
    });
    await notifyAdmin(
      'PortalRequest',
      `${req.portalUser.name || 'A customer'} submitted portal request ${created.code}: ${subject}`.slice(0, 250),
      'PortalRequest',
      created.id,
    );
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
