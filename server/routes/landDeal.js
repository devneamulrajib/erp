// Deal routes mounted on /api/projects ahead of the main project router.
// Paths here are specific (/deal-options, /:id/deal, /:id/installments/:id/pay).
const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const auth = require('../middleware/auth');
const { isAdminUser, canAccessAnyModule } = require('../config/permissions');
const {
  dealOptions, dealSnapshot, saveDeal, payInstallment, validateDeal,
} = require('../utils/landDeal');
const Project = require('../models/Project');

const uploadDir = path.join(__dirname, '..', 'uploads', 'land-deeds');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${unique}${path.extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function canDeal(req, res, next) {
  if (isAdminUser(req.user) || canAccessAnyModule(req.user, ['project', 'accounts', 'sell'])) return next();
  return res.status(403).json({ message: 'You need Project access to change a land or building' });
}

function sendErr(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: err.message });
}

router.get('/deal-options', auth, async (req, res) => {
  try {
    res.json(await dealOptions(req.query.buildingId || null));
  } catch (err) {
    sendErr(res, err);
  }
});

router.get('/:id/deal', auth, async (req, res) => {
  try {
    const data = await dealSnapshot(req.params.id);
    if (!data) return res.status(404).json({ message: 'Project not found' });
    res.json(data);
  } catch (err) {
    sendErr(res, err);
  }
});

router.put('/:id/deal', auth, canDeal, async (req, res) => {
  try {
    const project = await Project.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found' });
    if (req.body.category) project.category = req.body.category === 'Land' ? 'Land' : 'Building';
    ['name', 'location', 'status', 'projectManager', 'description', 'budget', 'startDate', 'endDate', 'area'].forEach((key) => {
      if (req.body[key] !== undefined) project[key] = req.body[key];
    });
    if (!String(project.name || '').trim()) return res.status(400).json({ message: 'Add a name' });
    const body = { ...req.body, dealForm: true, category: project.category };
    await validateDeal(body, project.id);
    const extra = await saveDeal(project, body, req.user);
    const data = await dealSnapshot(project.id);
    res.json({ ...data, accountingError: extra.accountingError });
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/:id/installments/:installmentId/pay', auth, canDeal, async (req, res) => {
  try {
    const result = await payInstallment(req.params.id, req.params.installmentId, req.body || {}, req.user);
    res.status(201).json(result);
  } catch (err) {
    sendErr(res, err);
  }
});

router.post('/:id/deed', auth, canDeal, upload.single('file'), async (req, res) => {
  try {
    const project = await Project.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Project not found' });
    if (!req.file) return res.status(400).json({ message: 'Choose a file' });
    project.deedFile = `/uploads/land-deeds/${req.file.filename}`;
    await project.save();
    res.json({ deedFile: project.deedFile });
  } catch (err) {
    sendErr(res, err);
  }
});

module.exports = router;
