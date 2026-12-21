// server/routes/employee.js
const router = require('express').Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const { monthMatrix, WEEKLY_OFF_DAYS } = require('../utils/attendanceMatrix');
const { syncDraftPaySlip, syncEmployeeDrafts } = require('../utils/payroll');
const dues = require('../utils/dues');
const {
  Employee,
  EmployeeAdvance,
  LeaveRequest,
  Attendance,
  OfficeExpense,
  Voucher,
  VoucherEntry,
  ChartOfAccount,
} = require('../models/associations');
const { notifyEmployee } = require('../utils/notify');
const { resolveTargetPeriod, resolveRequestDate } = require('../utils/advanceRequest');
const cashHandover = require('../utils/cashHandover');
const EmployeeAdvanceCashEvent = require('../models/EmployeeAdvanceCashEvent');
const sequelize = require('../config/db');

function generateCode() {
  return 'EMP' + Math.floor(100000 + Math.random() * 900000);
}

function parseValidDate(dateVal) {
  if (!dateVal || dateVal === '' || isNaN(new Date(dateVal).getTime())) {
    return null;
  }
  return dateVal;
}

async function generateOfficeExpRef() {
  const count = await OfficeExpense.count();
  return `OEXP${String(count + 1).padStart(5, '0')}`;
}

async function generateVoucherNo() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const fullPrefix = `OE${yy}${mm}${dd}`;
  const count = await Voucher.count({ where: { voucherNo: { [Op.like]: `${fullPrefix}%` } } });
  return `${fullPrefix}-${String(count + 1).padStart(4, '0')}`;
}

async function resolveAccountId(name) {
  if (!name) return null;
  const acc = await ChartOfAccount.findOne({ where: { name } });
  return acc ? acc.id : null;
}

async function markLeaveDays(employeeId, fromDate, toDate, markedBy) {
  const start = new Date(`${fromDate}T00:00:00Z`).getTime();
  const end = new Date(`${toDate}T00:00:00Z`).getTime();
  for (let t = start, n = 0; t <= end && n < 62; t += 86400000, n += 1) {
    const date = new Date(t).toISOString().slice(0, 10);
    const existing = await Attendance.findOne({ where: { employeeId, date } });
    if (existing?.status === 'Present') continue;
    await Attendance.upsert({ employeeId, date, status: 'Leave', markedBy });
  }
}

// ---------------- EMPLOYEE ROUTES ---------------- //

router.get('/next-code', auth, async (req, res) => {
  res.json({ code: generateCode() });
});

router.get('/board', auth, async (req, res) => {
  try {
    const { hrmBoard } = require('../utils/moduleDash');
    res.json(await hrmBoard());
  } catch (err) {
    console.error('GET /api/employee/board failed:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---- Bulk delete / wipe (must come before the "/:id" routes below,
// otherwise Express matches "/bulk" and "/all" as an :id param) ----

router.delete('/bulk', auth, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids[] is required' });
    }
    const count = await Employee.destroy({ where: { id: ids } });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/all', auth, async (req, res) => {
  try {
    const count = await Employee.destroy({ where: {} });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    const { search } = req.query;
    const where = {};
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { code: { [Op.like]: `%${search}%` } },
        { department: { [Op.like]: `%${search}%` } },
        { designation: { [Op.like]: `%${search}%` } },
      ];
    }

    const employees = await Employee.findAll({
      where,
      include: [{ model: EmployeeAdvance, as: 'advances' }],
      order: [['createdAt', 'DESC']],
    });
    res.json(employees);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const {
      name, code, designation, department, phone, email, status,
      joiningDate, basicSalary, houseRent, medicalAllowance, otherAllowance,
      bankName, bankAccountNo,
    } = req.body;

    if (!name) return res.status(400).json({ message: 'Name is required' });

    const basic = Number(basicSalary) || 0;
    const rent = Number(houseRent) || 0;
    const med = Number(medicalAllowance) || 0;
    const other = Number(otherAllowance) || 0;
    const gross = basic + rent + med + other;

    const employee = await Employee.create({
      name,
      code: code || generateCode(),
      designation,
      department,
      phone,
      email: email ? String(email).trim() : null,
      joiningDate: parseValidDate(joiningDate),
      basicSalary: basic,
      houseRent: rent,
      medicalAllowance: med,
      otherAllowance: other,
      grossSalary: gross,
      bankName,
      bankAccountNo,
      status: status || 'Active',
    });

    res.status(201).json(employee);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const employee = await Employee.findByPk(req.params.id);
    if (!employee) return res.status(404).json({ message: 'Not found' });

    const fields = [
      'name', 'code', 'designation', 'department', 'phone', 'status',
      'basicSalary', 'houseRent', 'medicalAllowance', 'otherAllowance',
      'bankName', 'bankAccountNo',
    ];

    fields.forEach((key) => {
      if (req.body[key] !== undefined) employee[key] = req.body[key];
    });

    if (req.body.email !== undefined) {
      employee.email = req.body.email ? String(req.body.email).trim() : null;
    }

    if (req.body.joiningDate !== undefined) {
      employee.joiningDate = parseValidDate(req.body.joiningDate);
    }

    employee.grossSalary =
      (Number(employee.basicSalary) || 0) +
      (Number(employee.houseRent) || 0) +
      (Number(employee.medicalAllowance) || 0) +
      (Number(employee.otherAllowance) || 0);

    await employee.save();
    res.json(employee);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const deleted = await Employee.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------------- ADVANCE SALARY / LOAN ROUTES ---------------- //

router.get('/advances/summary', auth, async (req, res) => {
  try {
    const advances = await EmployeeAdvance.findAll({
      where: { status: 'Disbursed' },
      include: [{ model: Employee, as: 'employee' }],
    });

    const byEmployee = {};
    advances.forEach((a) => {
      const empId = a.employeeId;
      if (!byEmployee[empId]) {
        byEmployee[empId] = {
          employeeId: empId,
          employee: a.employee,
          totalTaken: 0,
          totalRepaid: 0,
          requestCount: 0,
          requests: [],
        };
      }
      byEmployee[empId].totalTaken += Number(a.amount) || 0;
      byEmployee[empId].totalRepaid += Number(a.paidAmount) || 0;
      byEmployee[empId].requestCount += 1;
      byEmployee[empId].requests.push({
        id: a.id,
        type: a.type,
        amount: Number(a.amount) || 0,
        requestDate: a.requestDate || a.createdAt || null,
      });
    });

    const rows = Object.values(byEmployee).map((r) => ({
      ...r,
      remaining: r.totalTaken - r.totalRepaid,
    }));

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/advances/all', auth, async (req, res) => {
  try {
    const advances = await EmployeeAdvance.findAll({
      include: [
        { model: Employee, as: 'employee' },
        { model: OfficeExpense, as: 'officeExpense' },
        { model: EmployeeAdvanceCashEvent, as: 'cashEvents' },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json(advances);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/advances/request', auth, async (req, res) => {
  try {
    const { employeeId, type, amount, repaymentMonths, reason, targetMonth, targetYear, requestDate } = req.body;
    if (!employeeId || !amount) {
      return res.status(400).json({ message: 'Employee and Amount are required' });
    }

    const period = resolveTargetPeriod(targetMonth, targetYear);
    if (period.error) return res.status(400).json({ message: period.error });
    const askedOn = resolveRequestDate(requestDate);
    if (askedOn.error) return res.status(400).json({ message: askedOn.error });

    const months = Number(repaymentMonths) || 1;
    const deduction = Number(amount) / months;

    const advance = await EmployeeAdvance.create({
      employeeId,
      type: type || 'Advance Salary',
      amount: Number(amount),
      requestDate: askedOn,
      repaymentMonths: months,
      monthlyDeduction: deduction,
      reason: reason || '',
      targetMonth: period.month,
      targetYear: period.year,
      status: 'Pending',
    });

    res.status(201).json(advance);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Reject a pending advance/loan request — no accounting impact, just closes it out.
router.post('/advances/:id/reject', auth, async (req, res) => {
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id);
    if (!advance) return res.status(404).json({ message: 'Request not found' });
    if (advance.status !== 'Pending') {
      return res.status(400).json({ message: 'Only pending requests can be rejected' });
    }
    advance.status = 'Rejected';
    advance.approvedBy = req.user?.name || 'Admin';
    await advance.save();

    await notifyEmployee(
      advance.employeeId, 'AdvanceRejected',
      `Your ${advance.type} request of ৳${Number(advance.amount).toLocaleString()} was rejected`,
      'EmployeeAdvance', advance.id,
    );

    res.json(advance);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/advances/cash-log', auth, async (req, res) => {
  try {
    const { custody, from, to } = req.query;
    const where = {};
    if (custody === 'pending') where.cashCustodyStatus = cashHandover.CUSTODY_PENDING;
    if (custody === 'handed') where.cashCustodyStatus = cashHandover.CUSTODY_HANDED;
    if (from || to) {
      where.cashReceivedAt = {};
      if (from) where.cashReceivedAt[Op.gte] = new Date(`${from}T00:00:00+06:00`);
      if (to) where.cashReceivedAt[Op.lte] = new Date(`${to}T23:59:59+06:00`);
    }
    const rows = await EmployeeAdvance.findAll({
      where: { ...where, paymentMode: { [Op.in]: ['Hard Cash', 'Cash'] } },
      include: [
        { model: Employee, as: 'employee' },
        { model: EmployeeAdvanceCashEvent, as: 'cashEvents' },
      ],
      order: [['cashReceivedAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/advances/:id/cash-received', auth, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id, {
      include: [{ model: Employee, as: 'employee' }],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!advance) {
      await t.rollback();
      return res.status(404).json({ message: 'Request not found' });
    }
    const result = await cashHandover.recordCashReceived({
      advance,
      employee: advance.employee,
      amount: req.body.amount,
      paymentMode: req.body.paymentMode || 'Hard Cash',
      sourceNote: req.body.sourceNote || req.body.cashSourceNote,
      receiptNumber: req.body.receiptNumber || req.body.cashReceiptNumber,
      actorName: req.user?.name || 'Admin',
      transaction: t,
    });
    await t.commit();
    res.json({
      message: 'Hard cash recorded. Status: Cash Received (Pending Handover).',
      advance: result.advance,
      event: result.event,
    });
  } catch (err) {
    await t.rollback();
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post('/advances/:id/handover', auth, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id, {
      include: [{ model: Employee, as: 'employee' }],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!advance) {
      await t.rollback();
      return res.status(404).json({ message: 'Request not found' });
    }
    const result = await cashHandover.confirmHandover({
      advance,
      employee: advance.employee,
      handedOverToEmployeeId: req.body.handedOverToEmployeeId || advance.employeeId,
      handoverNote: req.body.handoverNote,
      ackRef: req.body.ackRef || req.body.handoverAckRef,
      ackConfirmed: req.body.ackConfirmed !== false,
      actorName: req.user?.name || 'Admin',
      transaction: t,
    });
    await t.commit();
    try {
      const year = result.advance.targetYear || new Date().getFullYear();
      const month = result.advance.targetMonth || (new Date().getMonth() + 1);
      await syncDraftPaySlip(result.advance.employeeId, year, month, req.user?.name);
    } catch { /* payroll sync must not block handover */ }
    await notifyEmployee(
      result.advance.employeeId, 'AdvanceDisbursed',
      `Your ${result.advance.type} of ৳${Number(result.advance.amount).toLocaleString()} was handed over in hard cash`,
      'EmployeeAdvance', result.advance.id,
    );
    res.json({
      message: 'Hard cash handed over to the employee and posted to accounts.',
      advance: result.advance,
      event: result.event,
    });
  } catch (err) {
    await t.rollback();
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get('/advances/:id/handover-slip', auth, async (req, res) => {
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id, {
      include: [
        { model: Employee, as: 'employee' },
        { model: EmployeeAdvanceCashEvent, as: 'cashEvents' },
      ],
    });
    if (!advance) return res.status(404).json({ message: 'Request not found' });
    res.json({
      receiptNumber: advance.cashReceiptNumber,
      employee: advance.employee,
      type: advance.type,
      amount: advance.cashReceivedAmount || advance.amount,
      paymentMode: advance.paymentMode,
      cashReceivedBy: advance.cashReceivedBy,
      cashReceivedAt: advance.cashReceivedAt,
      cashSourceNote: advance.cashSourceNote,
      handedOverBy: advance.handedOverBy,
      handedOverAt: advance.handedOverAt,
      handoverNote: advance.handoverNote,
      handoverAckRef: advance.handoverAckRef,
      handoverAckConfirmed: advance.handoverAckConfirmed,
      cashCustodyStatus: advance.cashCustodyStatus,
      events: advance.cashEvents || [],
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approve & Disburse Advance / Loan: Directly creates Office Expense & Accounting Voucher
router.post('/advances/:id/disburse', auth, async (req, res) => {
  try {
    const { budgetCategoryId, drAccount, crAccount, paymentMode } = req.body;
    if (cashHandover.isHardCashMode(paymentMode)) {
      return res.status(400).json({
        message: 'Hard cash uses Record Cash Received, then Confirm Handover to Employee.',
      });
    }
    if (!budgetCategoryId || !drAccount || !crAccount) {
      return res.status(400).json({
        message: 'Office Budget Category, Debit Account, and Credit Account (Cash/Bank) are required to disburse',
      });
    }

    const advance = await EmployeeAdvance.findByPk(req.params.id, {
      include: [{ model: Employee, as: 'employee' }],
    });
    if (!advance) return res.status(404).json({ message: 'Request not found' });
    if (advance.status === 'Disbursed') {
      return res.status(400).json({ message: 'This request has already been disbursed' });
    }

    // 1. Create Office Expense (hits Office Budget)
    const title = `${advance.type} Disbursed to ${advance.employee?.name} (${advance.employee?.code})`;
    const ref = await generateOfficeExpRef();

    const officeExpense = await OfficeExpense.create({
      date: new Date(),
      budgetCategoryId,
      title,
      drAccount,
      crAccount,
      amount: Number(advance.amount),
      reference: ref,
      status: 'approved',
      addedBy: req.user?.name || 'Admin',
    });

    // 2. Post to Accounting Voucher
    const drAccountId = await resolveAccountId(drAccount);
    const crAccountId = await resolveAccountId(crAccount);

    if (drAccountId && crAccountId) {
      const voucher = await Voucher.create({
        voucherNo: await generateVoucherNo(),
        type: 'Expense',
        date: new Date(),
        narration: title,
        reference: ref,
        amount: Number(advance.amount),
        addedBy: req.user?.name || 'Admin',
      });

      await VoucherEntry.create({ accountId: drAccountId, debit: Number(advance.amount), credit: 0, voucherId: voucher.id });
      await VoucherEntry.create({ accountId: crAccountId, debit: 0, credit: Number(advance.amount), voucherId: voucher.id });

      officeExpense.voucherId = voucher.id;
      await officeExpense.save();
    }

    // 3. Update Advance status
    advance.status = 'Disbursed';
    advance.disbursementDate = new Date();
    advance.officeExpenseId = officeExpense.id;
    advance.approvedBy = req.user?.name || 'Admin';
    await advance.save();

    // 4. Keep the TARGET month's Draft payslip in sync if one already
    // exists — this is the fix: previously this always synced "now",
    // so an advance targeted at a different payroll month than the
    // current calendar month never showed up on Payroll Processing for
    // that month until the admin manually regenerated it. Fall back to
    // the current month only if no target period was set (legacy rows).
    try {
      const year = advance.targetYear || new Date().getFullYear();
      const month = advance.targetMonth || (new Date().getMonth() + 1);
      await syncDraftPaySlip(advance.employeeId, year, month, req.user?.name);
    } catch { /* non-critical, payroll sync failure must not block disbursement */ }

    await notifyEmployee(
      advance.employeeId, 'AdvanceDisbursed',
      `Your ${advance.type} of ৳${Number(advance.amount).toLocaleString()} was approved and disbursed`,
      'EmployeeAdvance', advance.id,
    );

    res.json({ message: 'Disbursed and recorded in Office Budget & Accounts successfully', advance, officeExpense });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Pause a disbursed advance or loan so the next salary does not deduct it.
// Paused months are not treated as missed installments. Resume puts it back.
router.post('/advances/:id/pause', auth, async (req, res) => {
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id);
    if (!advance) return res.status(404).json({ message: 'Request not found' });
    if (advance.status !== 'Disbursed') {
      return res.status(400).json({ message: 'Only a disbursed advance or loan can be paused' });
    }
    const remaining = Number(advance.amount) - Number(advance.paidAmount || 0);
    if (remaining <= 0.005) return res.status(400).json({ message: 'This advance is already cleared' });

    const note = String(req.body?.note || '').trim().slice(0, 250);
    const today = dues.todayStr();
    const fromKey = dues.periodKey(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
    const periods = dues.pauseAdvancePeriods(dues.parsePausePeriods(advance.pausePeriods), fromKey, note);
    advance.paused = true;
    advance.pauseNote = note;
    advance.pausePeriods = JSON.stringify(periods);
    await advance.save();
    try { await syncEmployeeDrafts(advance.employeeId, req.user?.name); } catch { /* payroll sync must not block the pause */ }
    res.json(advance);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/advances/:id/resume', auth, async (req, res) => {
  try {
    const advance = await EmployeeAdvance.findByPk(req.params.id);
    if (!advance) return res.status(404).json({ message: 'Request not found' });
    if (advance.status !== 'Disbursed') {
      return res.status(400).json({ message: 'Only a disbursed advance or loan can be resumed' });
    }
    if (!advance.paused) return res.status(400).json({ message: 'This advance is not paused' });

    const today = dues.todayStr();
    const resumeKey = dues.periodKey(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
    const periods = dues.resumeAdvancePeriods(dues.parsePausePeriods(advance.pausePeriods), resumeKey);
    advance.paused = false;
    advance.pauseNote = '';
    advance.pausePeriods = JSON.stringify(periods);
    await advance.save();
    try { await syncEmployeeDrafts(advance.employeeId, req.user?.name); } catch { /* non-critical */ }
    res.json(advance);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Bulk delete / wipe for Advances ----

router.delete('/advances/bulk', auth, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids[] is required' });
    }
    const count = await EmployeeAdvance.destroy({ where: { id: ids } });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/advances/all', auth, async (req, res) => {
  try {
    const count = await EmployeeAdvance.destroy({ where: {} });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------------- ATTENDANCE (admin marks daily) ---------------- //

router.get('/attendance', auth, async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ message: 'date is required' });
    const records = await Attendance.findAll({ where: { date } });
    res.json(records);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/attendance/mark', auth, async (req, res) => {
  try {
    const { date, records } = req.body;
    if (!date || !Array.isArray(records)) {
      return res.status(400).json({ message: 'date and records[] are required' });
    }
    const markedBy = req.user?.name || 'Admin';
    for (const r of records) {
      if (!r.employeeId || !r.status) continue;
      // Update the latest row for that day (keeps check-in/out times); create only if none exists.
      const existing = await Attendance.findOne({ where: { employeeId: r.employeeId, date }, order: [['id', 'DESC']] });
      if (existing) await existing.update({ status: r.status, markedBy });
      else await Attendance.create({ employeeId: r.employeeId, date, status: r.status, markedBy });
    }
    res.json({ message: 'Attendance saved' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Bulk delete / wipe for Attendance (scoped to a single date) ----

router.delete('/attendance/bulk', auth, async (req, res) => {
  try {
    const { date, employeeIds } = req.body;
    if (!date || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(400).json({ message: 'date and employeeIds[] are required' });
    }
    const count = await Attendance.destroy({ where: { date, employeeId: employeeIds } });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/attendance/by-date', auth, async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ message: 'date is required' });
    const count = await Attendance.destroy({ where: { date } });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Monthly attendance log for all employees
router.get('/attendance/log', auth, async (req, res) => {
  try {
    const now = new Date();
    const year = parseInt(req.query.year, 10) || now.getFullYear();
    const month = parseInt(req.query.month, 10) || now.getMonth() + 1;
    if (month < 1 || month > 12 || year < 2000 || year > 2100) {
      return res.status(400).json({ message: 'Invalid year or month' });
    }

    const employees = await Employee.findAll({
      attributes: ['id', 'code', 'name', 'department', 'designation', 'joiningDate'],
      order: [['name', 'ASC']],
    });

    const result = await monthMatrix(employees, year, month);
    res.json({ year, month, weeklyOffDays: WEEKLY_OFF_DAYS, ...result });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------------- LEAVE REQUESTS (admin approves/rejects) ---------------- //

router.get('/leave-requests', auth, async (req, res) => {
  try {
    const requests = await LeaveRequest.findAll({
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
      order: [['createdAt', 'DESC']],
    });
    res.json(requests);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/leave-requests/:id/approve', auth, async (req, res) => {
  try {
    const request = await LeaveRequest.findByPk(req.params.id);
    if (!request) return res.status(404).json({ message: 'Not found' });
    if (request.status !== 'Pending') {
      return res.status(400).json({ message: 'Only pending requests can be approved' });
    }
    const admin = req.user?.name || 'Admin';
    request.status = 'Approved';
    request.approvedBy = admin;
    if (req.body.adminNote) request.adminNote = req.body.adminNote;
    await request.save();

    await markLeaveDays(request.employeeId, request.fromDate, request.toDate, admin);

    await notifyEmployee(
      request.employeeId, 'LeaveApproved',
      `Your leave request (${request.fromDate} to ${request.toDate}) was approved`,
      'LeaveRequest', request.id,
    );

    res.json(request);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/leave-requests/:id/reject', auth, async (req, res) => {
  try {
    const request = await LeaveRequest.findByPk(req.params.id);
    if (!request) return res.status(404).json({ message: 'Not found' });
    if (request.status !== 'Pending') {
      return res.status(400).json({ message: 'Only pending requests can be rejected' });
    }
    request.status = 'Rejected';
    request.approvedBy = req.user?.name || 'Admin';
    if (req.body.adminNote) request.adminNote = req.body.adminNote;
    await request.save();

    const note = request.adminNote ? ` — ${request.adminNote}` : '';
    await notifyEmployee(
      request.employeeId, 'LeaveRejected',
      `Your leave request (${request.fromDate} to ${request.toDate}) was rejected${note}`.slice(0, 250),
      'LeaveRequest', request.id,
    );

    res.json(request);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---- Bulk delete / wipe for Leave Requests ----

router.delete('/leave-requests/bulk', auth, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'ids[] is required' });
    }
    const count = await LeaveRequest.destroy({ where: { id: ids } });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/leave-requests/all', auth, async (req, res) => {
  try {
    const count = await LeaveRequest.destroy({ where: {} });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;