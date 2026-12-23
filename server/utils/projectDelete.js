// Safe project delete: preview linked rows, refuse without force, then
// unlink or remove every FK to Project inside one transaction.
const { Op } = require('sequelize');
const sequelize = require('../config/db');
const Project = require('../models/Project');

function loadModel(name) {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
}

function isMissingSchema(err) {
  const code = err?.original?.code || err?.parent?.code || err?.code;
  const msg = String(err?.message || '');
  return (
    code === 'ER_NO_SUCH_TABLE'
    || code === 'ER_BAD_FIELD_ERROR'
    || code === 'ER_BAD_TABLE_ERROR'
    || /doesn't exist|unknown column|no such table|ER_NO_SUCH_TABLE|ER_BAD_FIELD_ERROR/i.test(msg)
  );
}

async function safe(fn, fallback) {
  try {
    return await fn();
  } catch (err) {
    if (isMissingSchema(err)) return fallback;
    throw err;
  }
}

function httpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.payload = { message, ...extra };
  return err;
}

const COUNT_SPECS = [
  { key: 'flats', model: 'Flat', field: 'projectId' },
  { key: 'flatSales', model: 'FlatSale', field: 'projectId' },
  { key: 'investments', model: 'Investment', field: 'projectId' },
  { key: 'purchaseOrders', model: 'PurchaseOrder', field: 'projectId' },
  { key: 'materialRequisitions', model: 'MaterialRequisition', field: 'projectId' },
  { key: 'serviceRequisitions', model: 'ServiceRequisition', field: 'projectId' },
  { key: 'expenses', model: 'Expense', field: 'projectId' },
  { key: 'vouchers', model: 'Voucher', field: 'projectId' },
  { key: 'sites', model: 'Site', field: 'projectId' },
  { key: 'landSales', model: 'LandSale', field: 'projectId' },
  { key: 'purchaseInstallments', model: 'LandPurchaseInstallment', field: 'projectId' },
  { key: 'assignShares', model: 'AssignShare', field: 'projectId' },
  { key: 'purchases', model: 'Purchase', field: 'projectId' },
  { key: 'sales', model: 'Sale', field: 'projectId' },
  { key: 'bills', model: 'Bill', field: 'projectId' },
  { key: 'contractorBills', model: 'ContractorBill', field: 'projectId' },
  { key: 'labourBills', model: 'LabourBill', field: 'projectId' },
  { key: 'fundRequisitions', model: 'FundRequisition', field: 'projectId' },
  { key: 'materialUsages', model: 'MaterialUsage', field: 'projectId' },
  { key: 'quotes', model: 'Quote', field: 'projectId' },
  { key: 'workorders', model: 'Workorder', field: 'projectId' },
  { key: 'contractorWorkorders', model: 'ContractorWorkorder', field: 'projectId' },
  { key: 'periodBills', model: 'PeriodBill', field: 'projectId' },
  { key: 'adjustmentBills', model: 'AdjustmentBill', field: 'projectId' },
  { key: 'assets', model: 'Asset', field: 'projectId' },
  { key: 'agreements', model: 'Agreement', field: 'projectId' },
  { key: 'paymentVouchers', model: 'PaymentVoucher', field: 'projectId' },
  { key: 'receiptVouchers', model: 'ReceiptVoucher', field: 'projectId' },
  { key: 'tasks', model: 'Task', field: 'projectId' },
  { key: 'leads', model: 'Lead', field: 'interestedProjectId' },
  { key: 'stockTransfersFrom', model: 'StockTransfer', field: 'fromProjectId' },
  { key: 'stockTransfersTo', model: 'StockTransfer', field: 'toProjectId' },
];

const UNLINK_SPECS = [
  { model: 'Task', field: 'projectId' },
  { model: 'Voucher', field: 'projectId' },
  { model: 'Expense', field: 'projectId' },
  { model: 'PaymentVoucher', field: 'projectId' },
  { model: 'ReceiptVoucher', field: 'projectId' },
  { model: 'Agreement', field: 'projectId' },
  { model: 'Lead', field: 'interestedProjectId' },
  { model: 'Asset', field: 'projectId' },
  { model: 'Sale', field: 'projectId' },
  { model: 'Purchase', field: 'projectId' },
  { model: 'Bill', field: 'projectId' },
  { model: 'ContractorBill', field: 'projectId' },
  { model: 'ContractorWorkorder', field: 'projectId' },
  { model: 'Workorder', field: 'projectId' },
  { model: 'FundRequisition', field: 'projectId' },
  { model: 'LabourBill', field: 'projectId' },
  { model: 'ServiceRequisition', field: 'projectId' },
  { model: 'MaterialRequisition', field: 'projectId' },
  { model: 'Quote', field: 'projectId' },
  { model: 'PurchaseOrder', field: 'projectId' },
  { model: 'StockTransfer', field: 'fromProjectId' },
  { model: 'StockTransfer', field: 'toProjectId' },
  { model: 'PeriodBill', field: 'projectId' },
  { model: 'AdjustmentBill', field: 'projectId' },
  { model: 'MaterialUsage', field: 'projectId' },
  { model: 'Site', field: 'projectId' },
];

const SITE_UNLINK_SPECS = [
  { model: 'Flat', field: 'siteId' },
  { model: 'FlatSale', field: 'siteId' },
  { model: 'AssignShare', field: 'siteId' },
  { model: 'Sale', field: 'siteId' },
  { model: 'Purchase', field: 'siteId' },
  { model: 'Bill', field: 'siteId' },
  { model: 'ContractorBill', field: 'siteId' },
  { model: 'ContractorWorkorder', field: 'siteId' },
  { model: 'Workorder', field: 'siteId' },
  { model: 'FundRequisition', field: 'siteId' },
  { model: 'LabourBill', field: 'siteId' },
  { model: 'ServiceRequisition', field: 'siteId' },
  { model: 'MaterialRequisition', field: 'siteId' },
  { model: 'Quote', field: 'siteId' },
  { model: 'PurchaseOrder', field: 'siteId' },
  { model: 'PeriodBill', field: 'siteId' },
  { model: 'AdjustmentBill', field: 'siteId' },
  { model: 'MaterialUsage', field: 'siteId' },
  { model: 'StockTransfer', field: 'fromSiteId' },
  { model: 'StockTransfer', field: 'toSiteId' },
];

async function countLinked(projectId, transaction) {
  const linked = {};
  for (const spec of COUNT_SPECS) {
    const Model = loadModel(spec.model);
    linked[spec.key] = Model
      ? await safe(() => Model.count({ where: { [spec.field]: projectId }, transaction }), 0)
      : 0;
  }

  linked.childBuildings = await safe(
    () => Project.count({
      where: { linkedLandId: projectId, id: { [Op.ne]: projectId } },
      transaction,
    }),
    0,
  );

  const extraLand = await safe(async () => {
    const [rows] = await sequelize.query(
      'SELECT COUNT(*) AS n FROM projects WHERE landProjectId = :id AND id <> :id',
      { replacements: { id: projectId }, transaction },
    );
    return Number(rows?.[0]?.n || 0);
  }, 0);
  if (extraLand) linked.childBuildings += extraLand;

  const totalLinked = Object.values(linked).reduce((sum, n) => sum + (Number(n) || 0), 0);
  return { linked, totalLinked };
}

async function idsOf(Model, where, transaction) {
  if (!Model) return [];
  const rows = await safe(
    () => Model.findAll({ attributes: ['id'], where, transaction, raw: true }),
    [],
  );
  return rows.map((r) => r.id).filter((id) => id != null);
}

async function destroyWhere(Model, where, transaction) {
  if (!Model) return 0;
  return safe(() => Model.destroy({ where, transaction }), 0);
}

async function updateWhere(Model, values, where, transaction) {
  if (!Model) return 0;
  return safe(() => Model.update(values, { where, transaction }), 0);
}

async function unlinkChildBuildings(projectId, transaction) {
  await safe(
    () => Project.update(
      { linkedLandId: null },
      { where: { linkedLandId: projectId }, transaction },
    ),
    0,
  );
  await safe(
    () => sequelize.query(
      'UPDATE projects SET landProjectId = NULL WHERE landProjectId = :id',
      { replacements: { id: projectId }, transaction },
    ),
    null,
  );
}

async function deleteOwnedRows(projectId, transaction) {
  const Flat = loadModel('Flat');
  const FlatSale = loadModel('FlatSale');
  const FlatSaleInstallment = loadModel('FlatSaleInstallment');
  const FlatSaleInstallmentPayment = loadModel('FlatSaleInstallmentPayment');
  const LandSale = loadModel('LandSale');
  const LandSaleReceipt = loadModel('LandSaleReceipt');
  const LandPurchaseInstallment = loadModel('LandPurchaseInstallment');
  const Investment = loadModel('Investment');
  const InvestorPayment = loadModel('InvestorPayment');
  const InvestorPaymentLine = loadModel('InvestorPaymentLine');
  const InvestmentReceipt = loadModel('InvestmentReceipt');
  const InvestorDocument = loadModel('InvestorDocument');
  const AssignShare = loadModel('AssignShare');
  const Site = loadModel('Site');
  const LeadDealNegotiation = loadModel('LeadDealNegotiation');

  const saleIds = await idsOf(FlatSale, { projectId }, transaction);
  const installmentIds = saleIds.length
    ? await idsOf(FlatSaleInstallment, { flatSaleId: { [Op.in]: saleIds } }, transaction)
    : [];
  if (installmentIds.length) {
    await destroyWhere(FlatSaleInstallmentPayment, { installmentId: { [Op.in]: installmentIds } }, transaction);
  }
  if (saleIds.length) {
    await destroyWhere(FlatSaleInstallment, { flatSaleId: { [Op.in]: saleIds } }, transaction);
  }
  await destroyWhere(FlatSale, { projectId }, transaction);

  const flatIds = await idsOf(Flat, { projectId }, transaction);
  if (flatIds.length) {
    await updateWhere(LeadDealNegotiation, { flatId: null }, { flatId: { [Op.in]: flatIds } }, transaction);
    await safe(
      () => sequelize.query(
        'DELETE FROM leadassignedflats WHERE flatId IN (:flatIds)',
        { replacements: { flatIds }, transaction },
      ),
      null,
    );
  }
  await destroyWhere(AssignShare, { projectId }, transaction);
  await destroyWhere(Flat, { projectId }, transaction);

  const landSaleIds = await idsOf(LandSale, { projectId }, transaction);
  if (landSaleIds.length) {
    await destroyWhere(LandSaleReceipt, { landSaleId: { [Op.in]: landSaleIds } }, transaction);
  }
  await destroyWhere(LandSale, { projectId }, transaction);
  await destroyWhere(LandPurchaseInstallment, { projectId }, transaction);

  const investmentIds = await idsOf(Investment, { projectId }, transaction);
  if (investmentIds.length) {
    const paymentIds = await idsOf(InvestorPayment, { investmentId: { [Op.in]: investmentIds } }, transaction);
    const receiptIds = await idsOf(InvestmentReceipt, { investmentId: { [Op.in]: investmentIds } }, transaction);
    if (paymentIds.length) {
      await destroyWhere(
        InvestorPaymentLine,
        { parentType: 'payout', parentId: { [Op.in]: paymentIds } },
        transaction,
      );
    }
    if (receiptIds.length) {
      await destroyWhere(
        InvestorPaymentLine,
        { parentType: 'receipt', parentId: { [Op.in]: receiptIds } },
        transaction,
      );
    }
    await destroyWhere(InvestorPayment, { investmentId: { [Op.in]: investmentIds } }, transaction);
    await destroyWhere(InvestmentReceipt, { investmentId: { [Op.in]: investmentIds } }, transaction);
    await updateWhere(InvestorDocument, { investmentId: null }, { investmentId: { [Op.in]: investmentIds } }, transaction);
    await destroyWhere(Investment, { id: { [Op.in]: investmentIds } }, transaction);
  }

  const siteIds = await idsOf(Site, { projectId }, transaction);
  if (siteIds.length) {
    for (const spec of SITE_UNLINK_SPECS) {
      await updateWhere(loadModel(spec.model), { [spec.field]: null }, { [spec.field]: { [Op.in]: siteIds } }, transaction);
    }
    await destroyWhere(Site, { id: { [Op.in]: siteIds } }, transaction);
  }
}

async function unlinkRemaining(projectId, transaction) {
  for (const spec of UNLINK_SPECS) {
    await updateWhere(loadModel(spec.model), { [spec.field]: null }, { [spec.field]: projectId }, transaction);
  }
}

async function sweepProjectForeignKeys(projectId, transaction) {
  const dbName = sequelize.config.database;
  const refs = await safe(async () => {
    const [rows] = await sequelize.query(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE REFERENCED_TABLE_SCHEMA = :db
         AND REFERENCED_TABLE_NAME IN ('projects', 'Projects')
         AND TABLE_NAME NOT IN ('projects', 'Projects')`,
      { replacements: { db: dbName }, transaction },
    );
    return rows || [];
  }, []);

  for (const ref of refs) {
    const table = String(ref.tableName || '').replace(/[^a-zA-Z0-9_]/g, '');
    const column = String(ref.columnName || '').replace(/[^a-zA-Z0-9_]/g, '');
    if (!table || !column) continue;

    const nullable = await safe(async () => {
      const [cols] = await sequelize.query(
        `SELECT IS_NULLABLE AS isNullable
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = :db AND TABLE_NAME = :table AND COLUMN_NAME = :column`,
        { replacements: { db: dbName, table, column }, transaction },
      );
      return String(cols?.[0]?.isNullable || '').toUpperCase() === 'YES';
    }, true);

    if (nullable) {
      await safe(
        () => sequelize.query(
          `UPDATE \`${table}\` SET \`${column}\` = NULL WHERE \`${column}\` = :id`,
          { replacements: { id: projectId }, transaction },
        ),
        null,
      );
    } else {
      await safe(
        () => sequelize.query(
          `DELETE FROM \`${table}\` WHERE \`${column}\` = :id`,
          { replacements: { id: projectId }, transaction },
        ),
        null,
      );
    }
  }
}

async function getDeletePreview(id) {
  const project = await Project.findByPk(id);
  if (!project) throw httpError(404, 'Project not found');
  const { linked, totalLinked } = await countLinked(project.id);
  return {
    project: {
      id: project.id,
      name: project.name,
      code: project.code,
      category: project.category === 'Land' ? 'Land' : 'Building',
    },
    linked,
    totalLinked,
  };
}

async function deleteProject(id, { force = false } = {}) {
  const project = await Project.findByPk(id);
  if (!project) throw httpError(404, 'Project not found');

  const preview = await countLinked(project.id);
  if (!force && preview.totalLinked > 0) {
    throw httpError(409, 'This project still has linked records. Confirm delete to remove or unlink them.', {
      linked: preview.linked,
      totalLinked: preview.totalLinked,
    });
  }

  const name = project.name;
  const projectId = project.id;

  await sequelize.transaction(async (transaction) => {
    await unlinkChildBuildings(projectId, transaction);
    await deleteOwnedRows(projectId, transaction);
    await unlinkRemaining(projectId, transaction);
    await sweepProjectForeignKeys(projectId, transaction);
    const deleted = await Project.destroy({ where: { id: projectId }, transaction });
    if (!deleted) throw httpError(404, 'Project not found');
  });

  return { deleted: true, id: projectId, name };
}

module.exports = {
  getDeletePreview,
  deleteProject,
  countLinked,
};
