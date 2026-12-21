// Employee / site-staff submissions: material, service, fund requisitions
// and site expenses. Records land in the same ERP tables the office already
// uses, then wait in Approval Center. Ledger posting happens only after
// approval (Phase 1 auto-sync).
const router = require('express').Router();
const {
  Project, Site, Employee,
  MaterialRequisition, MaterialRequisitionItem, MaterialRequisitionApproval,
  ServiceRequisition, ServiceRequisitionItem, ServiceRequisitionApproval,
  FundRequisition, FundRequisitionApproval,
  Expense,
} = require('../models/associations');
const { notifyAdmin } = require('../utils/notify');
const {
  validateMaterialRequisitionPayload,
  validateServiceRequisitionPayload,
  validateFundRequisitionPayload,
  validateSiteExpensePayload,
} = require('../utils/portalSecurity');
const { resolveProjectLink } = require('../utils/projectLink');

const today = () => new Date().toISOString().slice(0, 10);

async function employeeLabel(employeeId) {
  const emp = await Employee.findByPk(employeeId, { attributes: ['id', 'name', 'code'] });
  const name = emp?.name || 'Employee';
  const code = emp?.code ? ` (${emp.code})` : '';
  return { emp, addedBy: `Employee Portal: ${name}${code}` };
}

router.get('/projects', async (req, res) => {
  try {
    const projects = await Project.findAll({
      attributes: ['id', 'name', 'code', 'status'],
      order: [['name', 'ASC']],
    });
    const sites = await Site.findAll({
      attributes: ['id', 'name', 'projectId'],
      order: [['name', 'ASC']],
    });
    res.json({ projects, sites });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/material-requisitions', async (req, res) => {
  try {
    const rows = await MaterialRequisition.findAll({
      where: { requestedByEmployeeId: req.portalUser.customerId },
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: MaterialRequisitionItem, as: 'items' },
        { model: MaterialRequisitionApproval, as: 'approvals' },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/material-requisitions', async (req, res) => {
  try {
    const parsed = validateMaterialRequisitionPayload(req.body);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const project = await Project.findByPk(parsed.projectId);
    if (!project) return res.status(400).json({ message: 'Project not found' });

    const { addedBy } = await employeeLabel(req.portalUser.customerId);
    const requisition = await MaterialRequisition.create({
      code: 'REQ-' + Math.floor(100000 + Math.random() * 900000),
      date: today(),
      demandDate: parsed.demandDate,
      projectId: parsed.projectId,
      siteId: parsed.siteId,
      titleOfWork: parsed.titleOfWork,
      task: parsed.task,
      note: parsed.note,
      status: 'Open',
      addedBy,
      requestedByEmployeeId: req.portalUser.customerId,
    });
    await MaterialRequisitionItem.bulkCreate(
      parsed.items.map((it) => ({ ...it, materialRequisitionId: requisition.id })),
    );
    await MaterialRequisitionApproval.create({
      name: 'Admin', approved: false, materialRequisitionId: requisition.id,
    });
    await notifyAdmin(
      'MaterialRequisitionRequest',
      `${addedBy} submitted material requisition ${requisition.code} for ${project.name}`.slice(0, 250),
      'MaterialRequisition',
      requisition.id,
    );
    const populated = await MaterialRequisition.findByPk(requisition.id, {
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: MaterialRequisitionItem, as: 'items' },
        { model: MaterialRequisitionApproval, as: 'approvals' },
      ],
    });
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/service-requisitions', async (req, res) => {
  try {
    const rows = await ServiceRequisition.findAll({
      where: { requestedByEmployeeId: req.portalUser.customerId },
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: ServiceRequisitionItem, as: 'items' },
        { model: ServiceRequisitionApproval, as: 'approvals' },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/service-requisitions', async (req, res) => {
  try {
    const parsed = validateServiceRequisitionPayload(req.body);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const project = await Project.findByPk(parsed.projectId);
    if (!project) return res.status(400).json({ message: 'Project not found' });

    const { addedBy } = await employeeLabel(req.portalUser.customerId);
    const subtotal = parsed.items.reduce((sum, it) => sum + (Number(it.rate) || 0) * (Number(it.qtyDays) || 0), 0);
    const requisition = await ServiceRequisition.create({
      code: 'SR' + Math.floor(1000000 + Math.random() * 9000000),
      date: today(),
      projectId: parsed.projectId,
      siteId: parsed.siteId,
      titleOfWork: parsed.titleOfWork,
      task: parsed.task,
      requiredByDate: parsed.requiredByDate,
      remarks: parsed.remarks,
      subtotal,
      grandTotal: subtotal,
      status: 'submitted',
      addedBy,
      requestedByEmployeeId: req.portalUser.customerId,
    });
    await ServiceRequisitionItem.bulkCreate(
      parsed.items.map((it) => ({
        ...it,
        amount: (Number(it.rate) || 0) * (Number(it.qtyDays) || 0),
        date: requisition.date,
        serviceRequisitionId: requisition.id,
      })),
    );
    await ServiceRequisitionApproval.create({
      name: 'Admin', approved: false, serviceRequisitionId: requisition.id,
    });
    await notifyAdmin(
      'ServiceRequisitionRequest',
      `${addedBy} submitted service requisition ${requisition.code} for ${project.name}`.slice(0, 250),
      'ServiceRequisition',
      requisition.id,
    );
    const populated = await ServiceRequisition.findByPk(requisition.id, {
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: ServiceRequisitionItem, as: 'items' },
        { model: ServiceRequisitionApproval, as: 'approvals' },
      ],
    });
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/fund-requisitions', async (req, res) => {
  try {
    const rows = await FundRequisition.findAll({
      where: { requestedByEmployeeId: req.portalUser.customerId },
      include: [
        { model: Project, as: 'project', attributes: ['name'] },
        { model: FundRequisitionApproval, as: 'approvals' },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/fund-requisitions', async (req, res) => {
  try {
    const parsed = validateFundRequisitionPayload(req.body);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const project = await Project.findByPk(parsed.projectId);
    if (!project) return res.status(400).json({ message: 'Project not found' });

    const { addedBy } = await employeeLabel(req.portalUser.customerId);
    const requisition = await FundRequisition.create({
      date: today(),
      projectId: parsed.projectId,
      siteId: parsed.siteId,
      category: parsed.category,
      payTo: parsed.payTo || null,
      amount: parsed.amount,
      approvedAmount: 0,
      paidAmount: 0,
      priority: parsed.priority,
      requiredBy: parsed.requiredBy,
      purpose: parsed.purpose,
      remarks: parsed.remarks || null,
      paymentStatus: 'Payment Left',
      addedBy,
      requestedByEmployeeId: req.portalUser.customerId,
    });
    requisition.reference = 'REQ-' + String(requisition.id).padStart(4, '0');
    await requisition.save();
    await FundRequisitionApproval.create({
      name: 'Admin', approved: false, fundRequisitionId: requisition.id,
    });
    await notifyAdmin(
      'FundRequisitionRequest',
      `${addedBy} requested ৳${Number(requisition.amount).toLocaleString()} (${requisition.reference}) for "${requisition.purpose}"`.slice(0, 250),
      'FundRequisition',
      requisition.id,
      { urgent: requisition.priority === 'Urgent' },
    );
    res.status(201).json(requisition);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/site-expenses', async (req, res) => {
  try {
    const rows = await Expense.findAll({
      where: { requestedByEmployeeId: req.portalUser.customerId },
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/site-expenses', async (req, res) => {
  try {
    const parsed = validateSiteExpensePayload(req.body);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const link = await resolveProjectLink({ projectId: parsed.projectId });
    if (!link.projectId) return res.status(400).json({ message: 'Project not found' });

    const { addedBy } = await employeeLabel(req.portalUser.customerId);
    const count = await Expense.count();
    const expense = await Expense.create({
      project: link.project || '',
      projectId: link.projectId,
      category: parsed.category,
      drAccount: parsed.drAccount,
      crAccount: parsed.crAccount,
      amount: parsed.amount,
      status: 'pending',
      reference: `EXP${String(count + 1).padStart(5, '0')}`,
      date: parsed.date || Date.now(),
      addedBy,
      requestedByEmployeeId: req.portalUser.customerId,
    });
    await notifyAdmin(
      'ExpenseRequest',
      `${addedBy} submitted site expense ${expense.reference}: ৳${Number(expense.amount).toLocaleString()} (${expense.category})`.slice(0, 250),
      'Expense',
      expense.id,
    );
    res.status(201).json(expense);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
