// server/routes/approvals.js
const router = require('express').Router();
const { Op } = require('sequelize');

const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const {
  OfficeExpense,
  Expense,
  PaymentVoucher,
  ReceiptVoucher,
  JournalVoucher,
  ContraVoucher,
  MonthlyBudget,
  BudgetCategory,
  Sale,
  SaleApproval,
  Project,
  ChartOfAccount,
  MaterialRequisition,
  MaterialRequisitionApproval,
  ServiceRequisition,
  ServiceRequisitionApproval,
  FundRequisition,
  FundRequisitionApproval,
  EmployeeAdvance,
  Employee,
  GoodsReceipt,
  GoodsReceiptItem,
  PurchaseOrder,
  SiteManager,
} = require('../models/associations');
const T = require('../utils/dhakaTime');
const sequelize = require('../config/db');
const logActivity = require('../utils/activityLog');
const { syncLedger } = require('../utils/officeExpensePosting');
const { notifyAccountant } = require('../utils/notify');

// Voucher-style modules that share the same approval behaviour.
// `amount` picks the right amount field per model; `details` feeds the drawer.
const VOUCHER_MODULES = {
  PaymentVoucher: {
    Model: PaymentVoucher,
    label: 'Payment Voucher',
    prefix: 'PV',
    fallbackTitle: 'Payment Voucher',
    fallbackCategory: 'Project Payment',
    amount: (v) => v.amount,
    title: (v) => v.titleOfWork || v.item,
    details: (v) => ({ debitAccount: v.debitAccount, creditAccount: v.creditAccount, comment: v.comment }),
  },
  ReceiptVoucher: {
    Model: ReceiptVoucher,
    label: 'Receipt Voucher',
    prefix: 'RV',
    fallbackTitle: 'Receipt Voucher',
    fallbackCategory: 'Project Receipt',
    amount: (v) => v.amount,
    title: (v) => v.titleOfWork || v.paymentType,
    details: (v) => ({ debitAccount: v.debitAccount, creditAccount: v.creditAccount, comment: v.comment }),
  },
  JournalVoucher: {
    Model: JournalVoucher,
    label: 'Journal Voucher',
    prefix: 'JV',
    fallbackTitle: 'Journal Voucher',
    fallbackCategory: 'Journal Entry',
    amount: (v) => v.totalDebit,
    title: (v) => v.titleOfWork,
    details: (v) => ({ comment: v.comment }),
  },
  ContraVoucher: {
    Model: ContraVoucher,
    label: 'Contra Voucher',
    prefix: 'CV',
    fallbackTitle: 'Contra Voucher',
    fallbackCategory: 'Contra Entry',
    amount: (v) => v.totalDebit,
    title: (v) => v.titleOfWork,
    details: (v) => ({ comment: v.comment }),
  },
};

// Notifications / activity log must never block an approval decision.
async function safeNotify(...args) {
  try {
    await notifyAccountant(...args);
  } catch (err) {
    console.error('Approvals notify error:', err.message);
  }
}
async function safeLog(payload) {
  try {
    await logActivity(payload);
  } catch (err) {
    console.error('Approvals activity-log error:', err.message);
  }
}

// GET /api/approvals — Fetch financial requests across all modules
// Unified approval list (also used by the Admin Live Control Center and the
// daily report through router.listApprovals).
async function listApprovals({ status = 'pending', type } = {}) {
  {
    const results = [];
    const targetStatus = String(status).toLowerCase();

    // 1. Module: Office Expenses (OfficeExpense)
    if (!type || type === 'OfficeExpense') {
      try {
        const officeExpenses = await OfficeExpense.findAll({ order: [['createdAt', 'DESC']] });
        const categories = await BudgetCategory.findAll();
        const catMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));

        officeExpenses.forEach((e) => {
          const itemStatus = (e.status || 'pending').toLowerCase();
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: e.id,
              requestType: 'OfficeExpense',
              typeLabel: 'Office Expense',
              reference: e.reference || `OE-${e.id}`,
              title: e.title || 'Office Expense',
              category: catMap[e.budgetCategoryId] || 'Office Budget',
              amount: Number(e.amount || 0),
              requestedBy: e.addedBy || 'Accountant',
              date: e.date || e.createdAt,
              status: itemStatus,
              attachment: e.attachment,
              details: {
                drAccount: e.drAccount,
                crAccount: e.crAccount,
              },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (OfficeExpense):', err.message);
      }
    }

    // 2. Module: General Voucher Expenses (Expense)
    if (!type || type === 'Expense') {
      try {
        if (Expense) {
          const expenses = await Expense.findAll({ order: [['createdAt', 'DESC']] });
          expenses.forEach((e) => {
            const itemStatus = (e.status || 'pending').toLowerCase();
            if (targetStatus === 'all' || itemStatus === targetStatus) {
              results.push({
                id: e.id,
                requestType: 'Expense',
                typeLabel: 'General Expense',
                reference: e.reference || `EXP-${e.id}`,
                title: e.category ? `${e.category} Expense` : (e.project || 'General Expense'),
                category: e.project || e.category || 'General',
                amount: Number(e.amount || 0),
                requestedBy: e.addedBy || 'Accountant',
                date: e.date || e.createdAt,
                status: itemStatus,
                attachment: e.attachment,
                details: {
                  drAccount: e.drAccount,
                  crAccount: e.crAccount,
                  project: e.project,
                },
              });
            }
          });
        }
      } catch (err) {
        console.error('Approvals fetch error (Expense):', err.message);
      }
    }

    // 3. Voucher modules: Payment / Receipt / Journal / Contra
    for (const [requestType, cfg] of Object.entries(VOUCHER_MODULES)) {
      if (type && type !== requestType) continue;
      try {
        if (!cfg.Model) continue;
        const vouchers = await cfg.Model.findAll({ order: [['createdAt', 'DESC']] });
        vouchers.forEach((v) => {
          const itemStatus = (v.status || 'pending').toLowerCase();
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: v.id,
              requestType,
              typeLabel: cfg.label,
              reference: v.voucherNo || `${cfg.prefix}-${v.id}`,
              title: cfg.title(v) || cfg.fallbackTitle,
              category: v.project || cfg.fallbackCategory,
              amount: Number(cfg.amount(v) || 0),
              requestedBy: v.addedBy || 'Accountant',
              date: v.date || v.createdAt,
              status: itemStatus,
              attachment: v.attachment,
              details: cfg.details(v),
            });
          }
        });
      } catch (err) {
        console.error(`Approvals fetch error (${requestType}):`, err.message);
      }
    }

    // 4. Module: Monthly Budget Requests
    if (!type || type === 'MonthlyBudget') {
      try {
        const budgets = await MonthlyBudget.findAll({
          where: { requestedAmount: { [Op.gt]: 0 } },
          order: [['createdAt', 'DESC']],
        });
        const categories = await BudgetCategory.findAll();
        const catMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));

        budgets.forEach((b) => {
          const itemStatus = (b.status || 'Pending').toLowerCase();
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: b.id,
              requestType: 'MonthlyBudget',
              typeLabel: 'Budget Allocation',
              reference: `BUD-${b.year}-${String(b.month).padStart(2, '0')}`,
              title: `${catMap[b.budgetCategoryId] || 'Budget'} (${b.month}/${b.year})`,
              category: catMap[b.budgetCategoryId] || 'Budget Category',
              amount: Number(b.requestedAmount || 0),
              requestedBy: b.requestedBy || b.addedBy || 'Accountant',
              date: b.createdAt,
              status: itemStatus,
              remarks: b.rejectionReason || b.note,
              details: {
                year: b.year,
                month: b.month,
                note: b.note,
                rejectionReason: b.rejectionReason,
              },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (MonthlyBudget):', err.message);
      }
    }

    // Salary payslips are paid from Payroll (Pay Slip Process), not decided here,
    // so they are not part of this queue. A monthly Salary budget allocation is
    // a MonthlyBudget request and still appears above.

    // 6. Module: Item Sales (status is derived from SaleApproval rows; no Sale.status column)
    if (!type || type === 'Sale') {
      try {
        const sales = await Sale.findAll({
          include: [
            { model: SaleApproval },
            { model: Project, attributes: ['id', 'name'] },
            { model: ChartOfAccount, attributes: ['id', 'name'] },
          ],
          order: [['createdAt', 'DESC']],
        });
        sales.forEach((s) => {
          const apps = s.SaleApprovals || [];
          const itemStatus = (apps.length === 0 || apps.every((x) => x.approved)) ? 'approved' : 'pending';
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: s.id,
              requestType: 'Sale',
              typeLabel: 'Item Sale',
              reference: s.code || `SAL-${s.id}`,
              title: s.titleOfWork || s.code || 'Item Sale',
              category: s.Project?.name || 'Sales',
              amount: Number(s.grandTotal || 0),
              requestedBy: s.addedBy || 'Staff',
              date: s.date || s.createdAt,
              status: itemStatus,
              attachment: s.attachment,
              details: {
                customer: s.ChartOfAccount?.name,
                paid: s.paid,
                due: s.due,
              },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (Sale):', err.message);
      }
    }

    const approvalState = (rows, rejected) => {
      if (rejected) return 'rejected';
      const apps = rows || [];
      if (!apps.length) return 'pending';
      if (apps.every((x) => x.approved)) return 'approved';
      return 'pending';
    };

    if (!type || type === 'MaterialRequisition') {
      try {
        const rows = await MaterialRequisition.findAll({
          include: [
            { model: MaterialRequisitionApproval, as: 'approvals' },
            { model: Project, as: 'project', attributes: ['name'] },
          ],
          order: [['createdAt', 'DESC']],
        });
        rows.forEach((r) => {
          const itemStatus = approvalState(r.approvals, r.rejected);
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: r.id,
              requestType: 'MaterialRequisition',
              typeLabel: 'Material Requisition',
              reference: r.code || `MR-${r.id}`,
              title: r.titleOfWork || r.code || 'Material Requisition',
              category: r.project?.name || 'Requisition',
              amount: Number(r.subtotal || 0),
              requestedBy: r.addedBy || 'Staff',
              date: r.date || r.createdAt,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              decidedAt: itemStatus === 'pending' ? null : r.updatedAt,
              status: itemStatus,
              details: { project: r.project?.name, note: r.note, reason: r.rejectReason },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (MaterialRequisition):', err.message);
      }
    }

    if (!type || type === 'ServiceRequisition') {
      try {
        const rows = await ServiceRequisition.findAll({
          where: { status: 'submitted' },
          include: [
            { model: ServiceRequisitionApproval, as: 'approvals' },
            { model: Project, as: 'project', attributes: ['name'] },
          ],
          order: [['createdAt', 'DESC']],
        });
        rows.forEach((r) => {
          const itemStatus = approvalState(r.approvals, r.rejected);
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: r.id,
              requestType: 'ServiceRequisition',
              typeLabel: 'Service Requisition',
              reference: r.code || `SR-${r.id}`,
              title: r.titleOfWork || r.code || 'Service Requisition',
              category: r.project?.name || 'Requisition',
              amount: Number(r.grandTotal || r.subtotal || 0),
              requestedBy: r.addedBy || 'Staff',
              date: r.date || r.createdAt,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              decidedAt: itemStatus === 'pending' ? null : r.updatedAt,
              status: itemStatus,
              details: { project: r.project?.name, remarks: r.remarks, reason: r.rejectReason },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (ServiceRequisition):', err.message);
      }
    }

    if (!type || type === 'FundRequisition') {
      try {
        const rows = await FundRequisition.findAll({
          include: [
            { model: FundRequisitionApproval, as: 'approvals' },
            { model: Project, as: 'project', attributes: ['name'] },
          ],
          order: [['createdAt', 'DESC']],
        });
        rows.forEach((r) => {
          let itemStatus = 'pending';
          if (r.cancelled || r.rejected) itemStatus = 'rejected';
          else if (Number(r.approvedAmount) > 0 || (r.approvals || []).some((a) => a.approved)) itemStatus = 'approved';
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: r.id,
              requestType: 'FundRequisition',
              typeLabel: 'Fund Requisition',
              reference: r.reference || `FR-${r.id}`,
              title: r.purpose || r.reference || 'Fund Requisition',
              category: r.project?.name || r.category || 'Fund',
              amount: Number(r.amount || 0),
              requestedBy: r.addedBy || 'Staff',
              date: r.date || r.createdAt,
              status: itemStatus,
              details: { project: r.project?.name, category: r.category },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (FundRequisition):', err.message);
      }
    }

    if (!type || type === 'EmployeeAdvance') {
      try {
        const rows = await EmployeeAdvance.findAll({
          include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
          order: [['createdAt', 'DESC']],
        });
        rows.forEach((r) => {
          let itemStatus = 'pending';
          if (r.status === 'Rejected') itemStatus = 'rejected';
          else if (r.status !== 'Pending') itemStatus = 'approved';
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            results.push({
              id: r.id,
              requestType: 'EmployeeAdvance',
              typeLabel: r.type || 'Advance / Loan',
              reference: `ADV-${r.id}`,
              title: `${r.type || 'Advance'}: ${r.employee?.name || 'Employee'}`,
              category: r.employee?.name || 'HRM',
              amount: Number(r.amount || 0),
              requestedBy: r.employee?.name || 'Employee',
              date: r.requestDate || r.createdAt,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              decidedAt: itemStatus === 'pending' ? null : r.updatedAt,
              approvedBy: r.approvedBy,
              status: itemStatus,
              details: {
                reason: r.reason,
                repaymentMonths: r.repaymentMonths,
                cashCustodyStatus: r.cashCustodyStatus,
                paymentMode: r.paymentMode,
                project: r.employee?.name,
              },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (EmployeeAdvance):', err.message);
      }
    }

    if (!type || type === 'GoodsReceipt') {
      try {
        const rows = await GoodsReceipt.findAll({
          include: [
            { model: GoodsReceiptItem, as: 'items' },
            { model: PurchaseOrder, as: 'purchaseOrder', attributes: ['id', 'code'] },
            { model: SiteManager, as: 'siteManager', attributes: ['id', 'name'] },
            { model: Project, as: 'project', attributes: ['id', 'name'] },
          ],
          order: [['createdAt', 'DESC']],
        });
        rows.forEach((r) => {
          const raw = String(r.status || 'Pending').toLowerCase();
          const itemStatus = raw === 'approved' ? 'approved' : raw === 'rejected' ? 'rejected' : 'pending';
          if (targetStatus === 'all' || itemStatus === targetStatus) {
            const acceptedAmount = (r.items || []).reduce(
              (sum, line) => sum + (Number(line.acceptedQty) || 0) * (Number(line.rate) || 0),
              0,
            );
            results.push({
              id: r.id,
              requestType: 'GoodsReceipt',
              typeLabel: 'Goods Receipt',
              reference: r.code || `GRN-${r.id}`,
              title: `${r.purchaseOrder?.code || 'PO'} goods receipt`,
              category: r.project?.name || 'Goods receipt',
              amount: acceptedAmount,
              requestedBy: r.addedBy || r.siteManager?.name || 'Site Manager',
              date: r.receivedDate || r.createdAt,
              createdAt: r.createdAt,
              updatedAt: r.updatedAt,
              decidedAt: itemStatus === 'pending' ? null : (r.approvedAt || r.updatedAt),
              status: itemStatus,
              attachment: r.photo,
              details: {
                challanNo: r.challanNo,
                vehicleNo: r.vehicleNo,
                notes: r.notes,
                reason: r.rejectReason,
              },
            });
          }
        });
      } catch (err) {
        console.error('Approvals fetch error (GoodsReceipt):', err.message);
      }
    }

    results.forEach((item) => {
      item.createdAt = item.createdAt || item.date;
      item.updatedAt = item.updatedAt || item.date;
      if (item.status !== 'pending' && !item.decidedAt) item.decidedAt = item.updatedAt || item.date;
    });

    // Sort newest requests first
    results.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    return results;
  }
}

router.get('/', auth, async (req, res) => {
  try {
    const { status = 'pending', type } = req.query;
    res.json(await listApprovals({ status, type }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

const isDhakaDay = (value, dateStr) => {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10) === dateStr;
  return d.toLocaleDateString('en-CA', { timeZone: T.TIMEZONE }) === dateStr;
};

router.get('/summary', auth, async (req, res) => {
  try {
    const today = T.todayStr();
    const all = await listApprovals({ status: 'all' });
    const pending = all.filter((i) => i.status === 'pending');
    const approvedToday = all.filter((i) => i.status === 'approved' && isDhakaDay(i.decidedAt || i.updatedAt, today));
    const rejectedToday = all.filter((i) => i.status === 'rejected' && isDhakaDay(i.decidedAt || i.updatedAt, today));
    const overdue = pending.filter((i) => (Date.now() - new Date(i.createdAt || i.date).getTime()) > 24 * 36e5);
    const sum = (rows) => rows.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const byType = {};
    all.forEach((i) => {
      const key = i.requestType;
      byType[key] = byType[key] || { requestType: key, label: i.typeLabel, pending: 0, approvedToday: 0, total: 0 };
      byType[key].total += 1;
      if (i.status === 'pending') byType[key].pending += 1;
    });
    approvedToday.forEach((i) => {
      if (byType[i.requestType]) byType[i.requestType].approvedToday += 1;
    });
    res.json({
      pendingCount: pending.length,
      pendingAmount: sum(pending),
      approvedTodayCount: approvedToday.length,
      approvedTodayAmount: sum(approvedToday),
      rejectedTodayCount: rejectedToday.length,
      overdueCount: overdue.length,
      byType: Object.values(byType),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/today', auth, async (req, res) => {
  try {
    const today = T.isDateStr(req.query.date) ? req.query.date : T.todayStr();
    const all = await listApprovals({ status: 'all' });
    const approved = all.filter((i) => i.status === 'approved' && isDhakaDay(i.decidedAt || i.updatedAt, today));
    const rejected = all.filter((i) => i.status === 'rejected' && isDhakaDay(i.decidedAt || i.updatedAt, today));
    res.json({
      date: today,
      approved,
      rejected,
      approvedCount: approved.length,
      approvedAmount: approved.reduce((s, i) => s + (Number(i.amount) || 0), 0),
      rejectedCount: rejected.length,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/approvals/action — Admin Approve or Reject
router.post('/action', auth, requireAdmin, async (req, res) => {
  try {
    const { requestType, id, action, remarks } = req.body;
    if (!['approved', 'rejected'].includes(action)) {
      return res.status(400).json({ message: 'Action must be approved or rejected' });
    }

    const adminName = req.user?.name || 'Admin';

    // 1. Office Expense
    if (requestType === 'OfficeExpense') {
      // Same ledger rule as approving from the Daily Expense screen
      // (PATCH /office-expenses/:id/status): approving posts the journal entry
      // (re-approving rebuilds the same voucher, never a second one), rejecting
      // removes it. Status and ledger are saved together or not at all.
      const t = await sequelize.transaction();
      let expense;
      try {
        expense = await OfficeExpense.findByPk(id, { transaction: t });
        if (!expense) {
          await t.rollback();
          return res.status(404).json({ message: 'Record not found' });
        }
        expense.status = action;
        await syncLedger(expense, req.user, t);
        await expense.save({ transaction: t });
        await t.commit();
      } catch (postErr) {
        await t.rollback();
        return res.status(postErr.status || 500).json({ message: postErr.message });
      }

      await safeLog({
        module: 'Expense',
        action: action === 'approved' ? 'Approved' : 'Rejected',
        message: `${action.toUpperCase()} office expense "${expense.title || expense.reference}"${remarks ? ` - Reason: ${remarks}` : ''}`,
        amount: expense.amount,
        budgetCategoryId: expense.budgetCategoryId,
        relatedType: 'OfficeExpense',
        relatedId: expense.id,
        performedBy: adminName,
      });

      const notifType = action === 'approved' ? 'OfficeExpenseApproved' : 'OfficeExpenseRejected';
      const notifMsg = action === 'approved'
        ? `Your Office Expense "${expense.title || expense.reference}" (৳${Number(expense.amount).toLocaleString()}) was approved by Admin.`
        : `Your Office Expense "${expense.title || expense.reference}" was rejected by Admin. Reason: ${remarks || 'Not specified'}`;

      await safeNotify(null, notifType, notifMsg, 'OfficeExpense', expense.id);
      return res.json({ success: true, message: `Office expense ${action}` });
    }

    // 2. General Expense
    if (requestType === 'Expense') {
      const exp = await Expense.findByPk(id);
      if (!exp) return res.status(404).json({ message: 'Record not found' });

      exp.status = action;
      await exp.save();
      try {
        const { syncExpense } = require('../utils/operationalPosting');
        await syncExpense(exp, { addedBy: adminName });
        await exp.save();
      } catch (ledgerErr) {
        console.error('Expense approval ledger sync failed:', ledgerErr.message);
      }

      await safeLog({
        module: 'Expense',
        action: action === 'approved' ? 'Approved' : 'Rejected',
        message: `${action.toUpperCase()} expense "${exp.reference}"${remarks ? ` - Reason: ${remarks}` : ''}`,
        amount: exp.amount,
        relatedType: 'Expense',
        relatedId: exp.id,
        performedBy: adminName,
      });

      const notifType = action === 'approved' ? 'OfficeExpenseApproved' : 'OfficeExpenseRejected';
      const notifMsg = action === 'approved'
        ? `Your Expense "${exp.reference}" (৳${Number(exp.amount).toLocaleString()}) was approved by Admin.`
        : `Your Expense "${exp.reference}" was rejected by Admin. Reason: ${remarks || 'Not specified'}`;

      await safeNotify(null, notifType, notifMsg, 'Expense', exp.id);
      return res.json({ success: true, message: `Expense ${action}` });
    }

    // 3. Vouchers: Payment / Receipt / Journal / Contra
    if (VOUCHER_MODULES[requestType]) {
      const cfg = VOUCHER_MODULES[requestType];
      const voucher = await cfg.Model.findByPk(id);
      if (!voucher) return res.status(404).json({ message: 'Record not found' });

      voucher.status = action;
      if (remarks) voucher.comment = `${voucher.comment ? `${voucher.comment} | ` : ''}Admin: ${remarks}`;
      await voucher.save();
      try {
        const posting = require('../utils/operationalPosting');
        if (requestType === 'PaymentVoucher') await posting.syncPaymentVoucher(voucher, { addedBy: adminName });
        if (requestType === 'ReceiptVoucher') await posting.syncReceiptVoucher(voucher, { addedBy: adminName });
      } catch (ledgerErr) {
        console.error(`${requestType} approval ledger sync failed:`, ledgerErr.message);
      }

      const amount = cfg.amount(voucher);
      const ref = voucher.voucherNo || `${cfg.prefix}-${voucher.id}`;

      await safeLog({
        module: 'Voucher',
        action: action === 'approved' ? 'Approved' : 'Rejected',
        message: `${action.toUpperCase()} ${cfg.label.toLowerCase()} "${ref}"${remarks ? ` - Note: ${remarks}` : ''}`,
        amount,
        relatedType: requestType,
        relatedId: voucher.id,
        performedBy: adminName,
      });

      const notifType = `${requestType}${action === 'approved' ? 'Approved' : 'Rejected'}`;
      const notifMsg = action === 'approved'
        ? `Your ${cfg.label} "${ref}" (৳${Number(amount || 0).toLocaleString()}) was approved by Admin.`
        : `Your ${cfg.label} "${ref}" was rejected by Admin. Reason: ${remarks || 'Not specified'}`;

      await safeNotify(null, notifType, notifMsg, requestType, voucher.id);
      return res.json({ success: true, message: `${cfg.label} ${action}` });
    }

    // 4. Monthly Budget
    if (requestType === 'MonthlyBudget') {
      const budget = await MonthlyBudget.findByPk(id);
      if (!budget) return res.status(404).json({ message: 'Record not found' });

      if (action === 'approved') {
        budget.status = 'Approved';
        budget.allocatedAmount = Number(budget.requestedAmount) || 0;
        budget.approvedBy = adminName;
        budget.approvedAt = new Date();
      } else {
        budget.status = 'Rejected';
        budget.rejectedBy = adminName;
        budget.rejectedAt = new Date();
        budget.rejectionReason = remarks || 'Rejected by Admin';
      }
      await budget.save();

      await safeLog({
        module: 'Budget',
        action: action === 'approved' ? 'Approved' : 'Rejected',
        message: `${action.toUpperCase()} budget request for ${budget.month}/${budget.year}${remarks ? ` - Note: ${remarks}` : ''}`,
        amount: budget.requestedAmount,
        budgetCategoryId: budget.budgetCategoryId,
        relatedType: 'MonthlyBudget',
        relatedId: budget.id,
        performedBy: adminName,
      });

      const notifType = action === 'approved' ? 'BudgetApproved' : 'BudgetRejected';
      const notifMsg = action === 'approved'
        ? `Budget request for ${budget.month}/${budget.year} (৳${Number(budget.requestedAmount).toLocaleString()}) was approved by Admin.`
        : `Budget request for ${budget.month}/${budget.year} was rejected by Admin. Reason: ${remarks || 'Not specified'}`;

      await safeNotify(null, notifType, notifMsg, 'MonthlyBudget', budget.id);
      return res.json({ success: true, message: `Budget request ${action}` });
    }

    // Payslips are not in this queue. Refuse a direct call so this endpoint
    // cannot mark a salary paid; payment stays on the payroll routes.
    if (requestType === 'PaySlip') {
      return res.status(400).json({ message: 'Salary is paid from Payroll (Pay Slip Process), not from the Approval Center.' });
    }


    if (requestType === 'Sale') {
      const sale = await Sale.findByPk(id, { include: [{ model: SaleApproval }] });
      if (!sale) return res.status(404).json({ message: 'Record not found' });

      const apps = sale.SaleApprovals || [];
      if (apps.length === 0) {
        await SaleApproval.create({
          name: adminName,
          approved: action === 'approved',
          saleId: sale.id,
        });
      } else {
        for (const a of apps) {
          a.approved = action === 'approved';
          await a.save();
        }
      }
      try {
        const { syncSale, unpost } = require('../utils/operationalPosting');
        if (action === 'approved') await syncSale(sale, { addedBy: adminName });
        else await unpost('sale', sale.id);
      } catch (ledgerErr) {
        console.error('Sale approval ledger sync failed:', ledgerErr.message);
      }

      await safeLog({
        module: 'Sale',
        action: action === 'approved' ? 'Approved' : 'Rejected',
        message: `${action.toUpperCase()} item sale "${sale.code || sale.id}"${remarks ? ` - Note: ${remarks}` : ''}`,
        amount: sale.grandTotal,
        relatedType: 'Sale',
        relatedId: sale.id,
        performedBy: adminName,
      });

      const notifType = action === 'approved' ? 'SaleApproved' : 'SaleRejected';
      const notifMsg = action === 'approved'
        ? `Item sale "${sale.code || sale.id}" (৳${Number(sale.grandTotal || 0).toLocaleString()}) was approved by Admin.`
        : `Item sale "${sale.code || sale.id}" was rejected by Admin. Reason: ${remarks || 'Not specified'}`;
      await safeNotify(null, notifType, notifMsg, 'Sale', sale.id);
      return res.json({ success: true, message: `Item sale ${action}` });
    }

    if (requestType === 'GoodsReceipt') {
      const { applyApprovedReceipt } = require('../utils/grnService');
      const row = await GoodsReceipt.findByPk(id);
      if (!row) return res.status(404).json({ message: 'Record not found' });
      if (row.status === 'Rejected' && action === 'approved') {
        return res.status(400).json({ message: 'This goods receipt was rejected and cannot be approved' });
      }
      if (action === 'approved') {
        row.status = 'Approved';
        row.approvedBy = adminName;
        row.approvedAt = new Date();
        row.rejectReason = null;
        await row.save();
        await applyApprovedReceipt(row, adminName);
      } else {
        if (row.status === 'Approved') {
          return res.status(400).json({ message: 'An approved goods receipt cannot be rejected here' });
        }
        row.status = 'Rejected';
        row.rejectReason = String(remarks || 'Rejected by Admin').slice(0, 255);
        row.approvedBy = adminName;
        row.approvedAt = new Date();
        await row.save();
      }
      return res.json({ success: true, message: `Goods receipt ${action}` });
    }

    if (requestType === 'MaterialRequisition') {
      const row = await MaterialRequisition.findByPk(id, { include: [{ model: MaterialRequisitionApproval, as: 'approvals' }] });
      if (!row) return res.status(404).json({ message: 'Record not found' });
      if (row.rejected && action === 'approved') {
        return res.status(400).json({ message: 'This material requisition was rejected and cannot be approved' });
      }
      if (!(row.approvals || []).length) {
        await MaterialRequisitionApproval.create({ name: adminName, approved: action === 'approved', materialRequisitionId: row.id });
      } else {
        await MaterialRequisitionApproval.update(
          { approved: action === 'approved' },
          { where: { materialRequisitionId: row.id } },
        );
      }
      if (action === 'approved') {
        row.rejected = false;
        row.rejectReason = null;
      } else {
        row.rejected = true;
        row.rejectReason = String(remarks || 'Rejected by Admin').slice(0, 255);
        row.note = `${row.note ? `${row.note} | ` : ''}Rejected: ${row.rejectReason}`;
      }
      await row.save();
      return res.json({ success: true, message: `Material requisition ${action}` });
    }

    if (requestType === 'ServiceRequisition') {
      const row = await ServiceRequisition.findByPk(id, { include: [{ model: ServiceRequisitionApproval, as: 'approvals' }] });
      if (!row) return res.status(404).json({ message: 'Record not found' });
      if (row.status === 'draft') return res.status(400).json({ message: 'Submit the requisition before approving it' });
      if (row.rejected && action === 'approved') {
        return res.status(400).json({ message: 'This service requisition was rejected and cannot be approved' });
      }
      if (!(row.approvals || []).length) {
        await ServiceRequisitionApproval.create({ name: adminName, approved: action === 'approved', serviceRequisitionId: row.id });
      } else {
        await ServiceRequisitionApproval.update(
          { approved: action === 'approved' },
          { where: { serviceRequisitionId: row.id } },
        );
      }
      if (action === 'approved') {
        row.rejected = false;
        row.rejectReason = null;
      } else {
        row.rejected = true;
        row.rejectReason = String(remarks || 'Rejected by Admin').slice(0, 255);
        row.remarks = `${row.remarks ? `${row.remarks} | ` : ''}Rejected: ${row.rejectReason}`;
      }
      await row.save();
      return res.json({ success: true, message: `Service requisition ${action}` });
    }

    if (requestType === 'EmployeeAdvance') {
      const advance = await EmployeeAdvance.findByPk(id);
      if (!advance) return res.status(404).json({ message: 'Record not found' });
      if (advance.status !== 'Pending' && advance.status !== 'Approved') {
        return res.status(400).json({ message: 'Only a pending advance or loan can be decided here' });
      }
      if (action === 'approved') {
        advance.status = 'Approved';
        advance.approvedBy = adminName;
      } else {
        advance.status = 'Rejected';
        advance.approvedBy = adminName;
      }
      await advance.save();
      return res.json({ success: true, message: `Advance / loan ${action}` });
    }

    if (requestType === 'FundRequisition') {
      const row = await FundRequisition.findByPk(id, { include: [{ model: FundRequisitionApproval, as: 'approvals' }] });
      if (!row) return res.status(404).json({ message: 'Record not found' });
      if (row.cancelled) return res.status(409).json({ message: 'This requisition is cancelled' });
      if (action === 'approved') {
        const pending = (row.approvals || []).filter((a) => !a.approved);
        if (pending.length) {
          await FundRequisitionApproval.update({ approved: true }, { where: { id: pending[0].id } });
        } else {
          await FundRequisitionApproval.create({ name: adminName, approved: true, fundRequisitionId: row.id });
        }
        row.approvedAmount = Number(row.amount) || 0;
        row.rejected = false;
        row.approvalNote = remarks || row.approvalNote;
      } else {
        row.rejected = true;
        row.rejectReason = remarks || 'Rejected by Admin';
      }
      await row.save();
      return res.json({ success: true, message: `Fund requisition ${action}` });
    }

    res.status(400).json({ message: 'Unsupported request type' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/bulk-action', auth, requireAdmin, async (req, res) => {
  try {
    const { items, action, remarks } = req.body || {};
    if (!['approved', 'rejected'].includes(action)) {
      return res.status(400).json({ message: 'Action must be approved or rejected' });
    }
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ message: 'items[] is required' });
    }
    if (action === 'rejected' && !String(remarks || '').trim()) {
      return res.status(400).json({ message: 'A rejection reason is required' });
    }
    const results = [];
    for (const item of items) {
      try {
        const fakeReq = {
          user: req.user,
          body: { requestType: item.requestType, id: item.id, action, remarks },
        };
        const fakeRes = {
          statusCode: 200,
          status(code) { this.statusCode = code; return this; },
          json(payload) { this.payload = payload; return this; },
        };
        // Reuse the single-item handler by calling the same route logic through an internal POST.
        await new Promise((resolve, reject) => {
          const layer = router.stack.find((l) => l.route && l.route.path === '/action' && l.route.methods.post);
          if (!layer) return reject(new Error('Approval action handler missing'));
          const handle = layer.route.stack[layer.route.stack.length - 1].handle;
          Promise.resolve(handle(fakeReq, fakeRes, (err) => (err ? reject(err) : resolve())))
            .then(() => resolve())
            .catch(reject);
        });
        results.push({
          requestType: item.requestType,
          id: item.id,
          ok: fakeRes.statusCode < 400,
          message: fakeRes.payload?.message,
        });
      } catch (err) {
        results.push({ requestType: item.requestType, id: item.id, ok: false, message: err.message });
      }
    }
    const ok = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok).length;
    const payload = { action, ok, failed, results };
    if (failed && !ok) {
      return res.status(400).json({ ...payload, message: results[0]?.message || 'Bulk action failed' });
    }
    if (failed) {
      return res.status(207).json({ ...payload, message: `${ok} succeeded, ${failed} failed` });
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/approvals/accountant-metrics — Metrics for Accountant Dashboard
router.get('/accountant-metrics', auth, async (req, res) => {
  try {
    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let totalRequested = 0;
    let totalApproved = 0;

    const tally = (items, getAmount) => {
      items.forEach((item) => {
        const s = (item.status || 'pending').toLowerCase();
        const amt = Number(getAmount(item)) || 0;
        totalRequested += amt;
        if (s === 'approved') {
          approvedCount += 1;
          totalApproved += amt;
        } else if (s === 'rejected') {
          rejectedCount += 1;
        } else {
          pendingCount += 1;
        }
      });
    };

    try {
      const officeExpenses = await OfficeExpense.findAll();
      tally(officeExpenses, (e) => e.amount);
    } catch {}

    try {
      if (Expense) {
        const expenses = await Expense.findAll();
        tally(expenses, (e) => e.amount);
      }
    } catch {}

    for (const cfg of Object.values(VOUCHER_MODULES)) {
      try {
        if (!cfg.Model) continue;
        const rows = await cfg.Model.findAll();
        tally(rows, cfg.amount);
      } catch {}
    }

    try {
      const budgets = await MonthlyBudget.findAll({ where: { requestedAmount: { [Op.gt]: 0 } } });
      tally(budgets, (b) => b.requestedAmount);
    } catch {}

    res.json({
      pendingCount,
      approvedCount,
      rejectedCount,
      totalCount: pendingCount + approvedCount + rejectedCount,
      totalRequested,
      totalApproved,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
module.exports.listApprovals = listApprovals;