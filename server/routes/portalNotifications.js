const router = require('express').Router();
const { Op } = require('sequelize');
const { portalAuth } = require('../middleware/portalAuth');
const { Notification } = require('../models/associations');
const { notificationScope } = require('../utils/portalSecurity');

const scope = (req) => {
  const base = notificationScope(req.portalUser);
  return {
    audience: base.audience,
    audienceId: base.audienceId,
    [Op.or]: [
      { accountType: base.accountType },
      { accountType: null },
      { accountType: '' },
    ],
  };
};

router.use(portalAuth);

router.get('/', async (req, res) => {
  try {
    const items = await Notification.findAll({
      where: scope(req),
      order: [['createdAt', 'DESC']],
      limit: 50,
    });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/unread-count', async (req, res) => {
  try {
    const count = await Notification.count({ where: { ...scope(req), read: false } });
    res.json({ count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/read-all', async (req, res) => {
  try {
    await Notification.update({ read: true }, { where: { ...scope(req), read: false } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/read', async (req, res) => {
  try {
    const n = await Notification.findOne({ where: { id: req.params.id, ...scope(req) } });
    if (!n) return res.status(404).json({ message: 'Not found' });
    n.read = true;
    await n.save();
    res.json(n);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
