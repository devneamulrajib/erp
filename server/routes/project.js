const router = require('express').Router();
const auth = require('../middleware/auth');
const { Op } = require('sequelize');
const Project = require('../models/Project');
const Site = require('../models/Site');
const Expense = require('../models/Expense');
const Voucher = require('../models/Voucher');
const Sale = require('../models/Sale');
const ProjectManager = require('../models/ProjectManager');
const Area = require('../models/Area');
const { saveDeal, validateDeal } = require('../utils/landDeal');
const { getDeletePreview, deleteProject } = require('../utils/projectDelete');
const { autoGenerateUnitsForProject } = require('../utils/flatInventoryBoard');

const CATEGORIES = ['Building', 'Land'];

function normalizeCategory(value) {
  return String(value || '').trim().toLowerCase() === 'land' ? 'Land' : 'Building';
}

// Short readable codes: B-01, B-02 for buildings and L-01, L-02 for land.
// Existing long codes (P1234567 and similar) are left untouched.
async function generateShortCode(category) {
  const prefix = category === 'Land' ? 'L' : 'B';
  const rows = await Project.findAll({
    attributes: ['code'],
    where: { code: { [Op.like]: `${prefix}-%` } },
  });
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  rows.forEach((row) => {
    const match = String(row.code || '').trim().match(re);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  });
  let n = max + 1;
  let code = `${prefix}-${String(n).padStart(2, '0')}`;
  while (await Project.findOne({ where: { code }, attributes: ['id'] })) {
    n += 1;
    code = `${prefix}-${String(n).padStart(2, '0')}`;
    if (n > max + 1000) break;
  }
  return code;
}

function cleanCode(code) {
  const value = String(code || '').trim();
  if (!value) return '';
  if (value.length > 16) {
    const err = new Error('Project code is too long. Use a short code such as B-01 or L-03.');
    err.status = 400;
    throw err;
  }
  return value;
}

function formatDuration(startDate, endDate) {
  const from = startDate
    ? new Date(startDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'N/A';
  const to = endDate
    ? new Date(endDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'TBD (Ongoing)';
  return `From: ${from} To: ${to}`;
}

function withDuration(p) {
  const plain = p.toJSON ? p.toJSON() : p;
  return {
    ...plain,
    category: plain.category === 'Land' ? 'Land' : 'Building',
    duration: formatDuration(plain.startDate, plain.endDate),
  };
}

router.get('/next-code', auth, async (req, res) => {
  try {
    const category = normalizeCategory(req.query.category);
    res.json({ code: await generateShortCode(category), category });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/options', auth, async (req, res) => {
  try {
    const [managers, areaRows, projectRows] = await Promise.all([
      ProjectManager.findAll({ order: [['name', 'ASC']] }),
      Area.findAll().catch(() => []),
      Project.findAll({ attributes: ['area'] }).catch(() => []),
    ]);

    const areaSet = new Set();
    areaRows.forEach((a) => {
      const label = (a.name || a.areaName || a.title || a.area || '').trim();
      if (label) areaSet.add(label);
    });
    projectRows.forEach((p) => {
      const label = (p.area || '').trim();
      if (label) areaSet.add(label);
    });

    res.json({
      statuses: ['Active', 'Inactive', 'Complete', 'On Proposed'],
      categories: CATEGORIES,
      areas: Array.from(areaSet).sort((a, b) => a.localeCompare(b)),
      projectManagers: managers.map((m) => ({ id: m.id, name: m.name })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const { status, area, search, category } = req.query;
    const where = {};
    if (status && status !== 'All Status') where.status = status;
    if (area) where.area = area;
    if (category === 'Building' || category === 'Land') where.category = category;
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { code: { [Op.like]: `%${search}%` } },
      ];
    }

    const projects = await Project.findAll({ where });
    res.json(projects.map(withDuration));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const {
      name, code, projectManager, description, category,
      budget, location, status, area, assignUser, startDate, endDate, image,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Project Name is required' });
    }

    const projectCategory = normalizeCategory(category);
    if (req.body.dealForm) await validateDeal({ ...req.body, category: projectCategory }, null);
    const newProject = await Project.create({
      code: cleanCode(code) || await generateShortCode(projectCategory),
      name: name.trim(),
      category: projectCategory,
      projectManager: projectManager || '',
      description: description || '',
      budget: budget || null,
      location: location || '',
      status: status || 'Active',
      area: area || '',
      assignUser: assignUser || '',
      startDate: startDate || '',
      endDate: endDate || '',
      image: image || null,
    });

    let accountingError = null;
    if (req.body.dealForm) {
      const extra = await saveDeal(newProject, req.body, req.user);
      accountingError = extra.accountingError;
      await newProject.reload();
    }
    let autoGeneratedCount = 0;
    let autoGenerateError = null;
    try {
      const generated = await autoGenerateUnitsForProject(newProject, req.body);
      autoGeneratedCount = generated.created;
    } catch (err) {
      console.error('POST /api/projects auto-generate units failed:', err);
      autoGenerateError = err.message;
    }
    res.status(201).json({
      ...withDuration(newProject),
      accountingError,
      autoGeneratedCount,
      autoGenerateError,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ message: 'That project code is already used. Pick another short code.' });
    }
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id/delete-preview', auth, async (req, res) => {
  try {
    res.json(await getDeletePreview(req.params.id));
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('GET /api/projects/:id/delete-preview failed:', err);
    res.status(status).json(err.payload || { message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const item = await Project.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });
    res.json(withDuration(item));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const item = await Project.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Not found' });

    const fields = [
      'name', 'projectManager', 'description',
      'budget', 'location', 'status', 'area', 'assignUser', 'startDate', 'endDate', 'image',
    ];
    fields.forEach((f) => {
      if (req.body[f] !== undefined) item[f] = req.body[f];
    });
    // Category can change. The stored code is not rewritten, so older references stay valid.
    if (req.body.category !== undefined) item.category = normalizeCategory(req.body.category);

    await item.save();
    res.json(withDuration(item));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const force = String(req.query.force || '').toLowerCase() === 'true';
    res.json(await deleteProject(req.params.id, { force }));
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('DELETE /api/projects/:id failed:', err);
    res.status(status).json(err.payload || { message: err.message });
  }
});

// ------------------------------------------------------------------
// Reports
// ------------------------------------------------------------------

// Sums a model's `amount`-like field grouped by a real projectId FK column.
// Use this for any model that has projectId (Voucher, Sale, ContractorBill, etc).
async function sumByProjectId(Model, projectIdField, amountFields, where = {}) {
  const rows = await Model.findAll({ where });
  const totals = {};
  for (const r of rows) {
    const key = r[projectIdField];
    if (key == null) continue;
    let amount = 0;
    for (const f of amountFields) {
      if (r[f] != null) { amount = Number(r[f]) || 0; break; }
    }
    totals[key] = (totals[key] || 0) + amount;
  }
  return totals;
}

// Sums a model's `amount` field grouped by a plain string `project` name column.
// Only needed for models like Expense that don't have a real projectId FK yet.
async function sumByProjectName(Model, where = {}) {
  const rows = await Model.findAll({ where });
  const totals = {};
  for (const r of rows) {
    const key = (r.project || '').trim();
    totals[key] = (totals[key] || 0) + (Number(r.amount) || 0);
  }
  return totals;
}

const {
  projectSummary,
  projectProgress,
  projectWiseIncome,
  siteWiseIncome,
  amountUsage,
} = require('../utils/projectReports');

router.get('/reports/project-summary', auth, async (req, res) => {
  try {
    res.json(await projectSummary(req.query));
  } catch (err) {
    console.error('GET /api/projects/reports/project-summary failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/reports/project-progress', auth, async (req, res) => {
  try {
    res.json(await projectProgress(req.query));
  } catch (err) {
    console.error('GET /api/projects/reports/project-progress failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/reports/project-wise-income', auth, async (req, res) => {
  try {
    res.json(await projectWiseIncome(req.query));
  } catch (err) {
    console.error('GET /api/projects/reports/project-wise-income failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/reports/site-wise-income', auth, async (req, res) => {
  try {
    res.json(await siteWiseIncome(req.query));
  } catch (err) {
    console.error('GET /api/projects/reports/site-wise-income failed:', err);
    res.status(500).json({ message: err.message });
  }
});

router.get('/reports/amount-usage', auth, async (req, res) => {
  try {
    res.json(await amountUsage(req.query));
  } catch (err) {
    console.error('GET /api/projects/reports/amount-usage failed:', err);
    res.status(500).json({ message: err.message });
  }
});

// ===== Project P&L (read-only; see utils/projectFinancials.js for the source map) =====
const { projectFinancials, projectsFinancialOverview } = require('../utils/projectFinancials');
const { projectsTrackingSummary, projectOverview } = require('../utils/projectOverview');
const { isAdminUser, canAccessAnyModule } = require('../config/permissions');

// Money view: admins, or users holding the Project or Accounts section.
function financeAccess(req, res, next) {
  if (isAdminUser(req.user) || canAccessAnyModule(req.user, ['project', 'accounts'])) return next();
  return res.status(403).json({ message: 'Project financials need Project or Accounts access' });
}

// GET /api/projects/financials/overview?from=&to= — every project's totals.
router.get('/financials/overview', auth, financeAccess, async (req, res) => {
  try {
    res.json(await projectsFinancialOverview(req.query));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/projects/:id/financials?from=&to= — one project's full P&L.
router.get('/:id/financials', auth, financeAccess, async (req, res) => {
  try {
    const data = await projectFinancials(req.params.id, req.query);
    if (!data) return res.status(404).json({ message: 'Project not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/projects/:id/costing?from=&to= — line-level cost detail (utils/projectCosting.js).
const { projectCosting } = require('../utils/projectCosting');
router.get('/:id/costing', auth, financeAccess, async (req, res) => {
  try {
    const data = await projectCosting(req.params.id, req.query);
    if (!data) return res.status(404).json({ message: 'Project not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});


// GET /api/projects/tracking/summary — list cards (P&L totals + units, dues, attention).
router.get('/tracking/summary', auth, financeAccess, async (req, res) => {
  try {
    res.json(await projectsTrackingSummary(req.query));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/projects/:id/overview — Project 360 payload; money matches /:id/financials.
router.get('/:id/overview', auth, financeAccess, async (req, res) => {
  try {
    const data = await projectOverview(req.params.id, req.query);
    if (!data) return res.status(404).json({ message: 'Project not found' });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

const {
  projectSettlement, saveProfitShare, payInvestor, closeProject,
} = require('../utils/projectSettlement');
const { closeoutPdfBuffer, closeoutXlsxBuffer } = require('../utils/projectCloseoutReport');

function sendCloseoutError(res, err) {
  res.status(err.status || 500).json({ message: err.message });
}

// GET /api/projects/:id/settlement — investor closeout worksheet.
router.get('/:id/settlement', auth, financeAccess, async (req, res) => {
  try {
    res.json(await projectSettlement(req.params.id, req.query));
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

// PUT /api/projects/:id/settlement/profit-share — edit one investor's profit share.
router.put('/:id/settlement/profit-share', auth, financeAccess, async (req, res) => {
  try {
    res.json(await saveProfitShare(req.params.id, req.body.investmentId, req.body.profitShare));
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

// POST /api/projects/:id/settlement/pay — pay one investor from Bank / Cash.
router.post('/:id/settlement/pay', auth, financeAccess, async (req, res) => {
  try {
    const who = req.user?.name || req.user?.username || req.user?.email || 'Admin';
    res.status(201).json(await payInvestor(req.params.id, req.body, who));
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

const {
  getMilestones, markWorkFinished, reopenWork, markSellingFinished, reopenSelling,
} = require('../utils/projectMilestones');

function sendMilestoneError(res, err) {
  res.status(err.status || 500).json({ message: err.message, ...(err.extra || {}) });
}

router.get('/:id/milestones', auth, financeAccess, async (req, res) => {
  try {
    res.json(await getMilestones(req.params.id));
  } catch (err) {
    sendMilestoneError(res, err);
  }
});

router.post('/:id/work-finished', auth, financeAccess, async (req, res) => {
  try {
    res.json(await markWorkFinished(req.params.id, req.body?.date));
  } catch (err) {
    sendMilestoneError(res, err);
  }
});

router.post('/:id/work-reopen', auth, financeAccess, async (req, res) => {
  try {
    res.json(await reopenWork(req.params.id));
  } catch (err) {
    sendMilestoneError(res, err);
  }
});

router.post('/:id/selling-finished', auth, financeAccess, async (req, res) => {
  try {
    res.json(await markSellingFinished(req.params.id, req.body?.date, {
      confirmUnsold: req.body?.confirmUnsold === true || req.body?.confirmUnsold === 'true',
    }));
  } catch (err) {
    sendMilestoneError(res, err);
  }
});

router.post('/:id/selling-reopen', auth, financeAccess, async (req, res) => {
  try {
    res.json(await reopenSelling(req.params.id));
  } catch (err) {
    sendMilestoneError(res, err);
  }
});

// POST /api/projects/:id/close — mark Completed after every investor is settled.
router.post('/:id/close', auth, financeAccess, async (req, res) => {
  try {
    res.json(await closeProject(req.params.id));
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

function fileSlug(name) {
  return String(name || 'project').replace(/[^\w\-]+/g, '-').replace(/-+/g, '-').slice(0, 60);
}

// GET /api/projects/:id/closeout-report.pdf?from=&to=
router.get('/:id/closeout-report.pdf', auth, financeAccess, async (req, res) => {
  try {
    const out = await closeoutPdfBuffer(req.params.id, req.query);
    if (!out) return res.status(404).json({ message: 'Project not found' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileSlug(out.report.project.name)}-closeout.pdf"`);
    res.send(out.buffer);
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

// GET /api/projects/:id/closeout-report.xlsx?from=&to=
router.get('/:id/closeout-report.xlsx', auth, financeAccess, async (req, res) => {
  try {
    const out = await closeoutXlsxBuffer(req.params.id, req.query);
    if (!out) return res.status(404).json({ message: 'Project not found' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileSlug(out.report.project.name)}-closeout.xlsx"`);
    res.send(out.buffer);
  } catch (err) {
    sendCloseoutError(res, err);
  }
});

module.exports = router;