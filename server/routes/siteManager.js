const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { passwordProblem } = require('../utils/passwordPolicy');
const {
  SiteManager, SiteManagerAssignment, Project, Site,
} = require('../models/associations');
const { nextCode } = require('../utils/grnService');

const PHOTO_DIR = path.join(__dirname, '..', 'uploads', 'site-manager-photos');
fs.mkdirSync(PHOTO_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, PHOTO_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return cb(null, true);
    cb(new Error('Photo must be a JPG, PNG or WEBP image'));
  },
});

const assignmentInclude = [
  {
    model: SiteManagerAssignment,
    as: 'assignments',
    include: [
      { model: Project, as: 'project', attributes: ['id', 'name'] },
      { model: Site, as: 'site', attributes: ['id', 'name'] },
    ],
  },
];

function publicManager(row) {
  const plain = typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
  delete plain.portalPassword;
  delete plain.portal_password;
  plain.hasPassword = Boolean(row.portalPassword || row.portal_password);
  return plain;
}

async function replaceAssignments(siteManagerId, assignments, transaction) {
  await SiteManagerAssignment.destroy({ where: { siteManagerId }, transaction });
  const rows = (Array.isArray(assignments) ? assignments : [])
    .map((a) => ({
      siteManagerId,
      projectId: Number(a.projectId),
      siteId: a.siteId ? Number(a.siteId) : null,
    }))
    .filter((a) => a.projectId);
  if (rows.length) await SiteManagerAssignment.bulkCreate(rows, { transaction });
}

router.get('/', auth, async (req, res) => {
  try {
    const { search, status } = req.query;
    const where = {};
    if (status) where.status = status;
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
        { code: { [Op.like]: `%${search}%` } },
        { portalUsername: { [Op.like]: `%${search}%` } },
      ];
    }
    const rows = await SiteManager.findAll({
      where,
      include: assignmentInclude,
      order: [['createdAt', 'DESC']],
    });
    res.json(rows.map(publicManager));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/lookups', auth, async (req, res) => {
  try {
    const [projects, sites] = await Promise.all([
      Project.findAll({ attributes: ['id', 'name', 'code'], order: [['name', 'ASC']] }),
      Site.findAll({ attributes: ['id', 'name', 'projectId'], order: [['name', 'ASC']] }),
    ]);
    res.json({ projects, sites });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const row = await SiteManager.findByPk(req.params.id, { include: assignmentInclude });
    if (!row) return res.status(404).json({ message: 'Site manager not found' });
    res.json(publicManager(row));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, upload.single('photo'), async (req, res) => {
  const sequelize = require('../config/db');
  const t = await sequelize.transaction();
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const username = String(body.portalUsername || body.username || '').trim().toLowerCase();
    const password = String(body.password || body.portalPassword || '');
    if (!name) {
      await t.rollback();
      return res.status(400).json({ message: 'Name is required' });
    }
    if (!username) {
      await t.rollback();
      return res.status(400).json({ message: 'Login username is required' });
    }
    const pwProblem = passwordProblem(password);
    if (pwProblem) {
      await t.rollback();
      return res.status(400).json({ message: pwProblem });
    }

    const assignments = typeof body.assignments === 'string'
      ? JSON.parse(body.assignments || '[]')
      : (body.assignments || []);

    const manager = await SiteManager.create({
      code: body.code || nextCode('SM'),
      name,
      phone: body.phone || null,
      email: body.email ? String(body.email).trim().toLowerCase() : null,
      nid: body.nid || null,
      address: body.address || null,
      joiningDate: body.joiningDate || null,
      emergencyContactName: body.emergencyContactName || null,
      emergencyContactPhone: body.emergencyContactPhone || null,
      status: body.status === 'inactive' ? 'inactive' : 'active',
      notes: body.notes || null,
      photo: req.file ? `/uploads/site-manager-photos/${req.file.filename}` : null,
      portalAccess: body.status === 'inactive' ? false : true,
      portalUsername: username,
      portalPassword: await bcrypt.hash(password, 10),
    }, { transaction: t });

    await replaceAssignments(manager.id, assignments, t);
    await t.commit();
    const populated = await SiteManager.findByPk(manager.id, { include: assignmentInclude });
    res.status(201).json(publicManager(populated));
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, upload.single('photo'), async (req, res) => {
  const sequelize = require('../config/db');
  const t = await sequelize.transaction();
  try {
    const manager = await SiteManager.findByPk(req.params.id, { transaction: t });
    if (!manager) {
      await t.rollback();
      return res.status(404).json({ message: 'Site manager not found' });
    }
    const body = req.body || {};
    const fields = [
      'name', 'phone', 'email', 'nid', 'address', 'joiningDate',
      'emergencyContactName', 'emergencyContactPhone', 'notes',
    ];
    fields.forEach((key) => {
      if (body[key] !== undefined) manager[key] = body[key] || null;
    });
    if (body.name !== undefined) manager.name = String(body.name).trim();
    if (body.portalUsername !== undefined || body.username !== undefined) {
      manager.portalUsername = String(body.portalUsername || body.username || '').trim().toLowerCase();
    }
    if (body.status !== undefined) {
      manager.status = body.status === 'inactive' ? 'inactive' : 'active';
      manager.portalAccess = manager.status === 'active';
    }
    if (body.portalAccess !== undefined) {
      manager.portalAccess = !(body.portalAccess === false || body.portalAccess === 'false' || body.portalAccess === 0);
    }
    if (req.file) manager.photo = `/uploads/site-manager-photos/${req.file.filename}`;
    const password = body.password || body.portalPassword;
    if (password) {
      const pwProblem = passwordProblem(password);
      if (pwProblem) {
        await t.rollback();
        return res.status(400).json({ message: pwProblem });
      }
      manager.portalPassword = await bcrypt.hash(password, 10);
    }
    await manager.save({ transaction: t });
    if (body.assignments !== undefined) {
      const assignments = typeof body.assignments === 'string'
        ? JSON.parse(body.assignments || '[]')
        : body.assignments;
      await replaceAssignments(manager.id, assignments, t);
    }
    await t.commit();
    const populated = await SiteManager.findByPk(manager.id, { include: assignmentInclude });
    res.json(publicManager(populated));
  } catch (err) {
    await t.rollback();
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/status', auth, async (req, res) => {
  try {
    const manager = await SiteManager.findByPk(req.params.id);
    if (!manager) return res.status(404).json({ message: 'Site manager not found' });
    const status = req.body.status === 'inactive' ? 'inactive' : 'active';
    manager.status = status;
    manager.portalAccess = status === 'active';
    await manager.save();
    res.json(publicManager(manager));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
