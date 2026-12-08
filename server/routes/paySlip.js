// server/routes/paySlip.js
const router = require('express').Router();
const { Op } = require('sequelize');

const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/permissions');
const sequelize = require('../config/db');
const { notifyEmployee } = require('../utils/notify');
const { buildPaySlipPdf, buildPayrollReportPdf } = require('../utils/payrollPdf');
const logActivity = require('../utils/activityLog');
const { isMailConfigured, sendMail, pdfToBuffer } = require('../utils/mailer');
const {
  buildSlipData,
  grossOf,
  syncDraftPaySlip,
  syncEmployeeDrafts,
} = require('../utils/payroll');
const dues = require('../utils/dues');
const {
  Employee,
  EmployeeAdvance,
  PaySlip,
  SalaryDeduction,
  Voucher,
  VoucherEntry,
  ChartOfAccount,
  OfficeExpense,
  BudgetCategory,
} = require('../models/associations');
const StandingDeduction = require('../models/StandingDeduction');

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Emails the payslip PDF to the employee. Throws a 400-style error when the
// employee has no email or SMTP is not set up; callers that must never fail
// (the Pay step) catch and log.
async function emailPaySlip(slipId) {
  const slip = await PaySlip.findByPk(slipId, { include: [{ model: Employee, as: 'employee' }] });
  if (!slip) throw Object.assign(new Error('Payslip not found'), { status: 404 });
  if (slip.status !== 'Paid') throw Object.assign(new Error('Only a paid payslip can be emailed'), { status: 400 });
  const to = String(slip.employee?.email || '').trim();
  if (!to) throw Object.assign(new Error(`${slip.employee?.name || 'This employee'} has no email address on file`), { status: 400 });
  if (!isMailConfigured()) throw Object.assign(new Error('Email is not set up on the server (SMTP settings missing)'), { status: 400 });

  const slipData = await dues.slipDetail(slip);
  const pdf = await pdfToBuffer((stream) => buildPaySlipPdf(slipData, stream));
  const period = `${MONTH_NAMES[slip.month - 1]} ${slip.year}`;
  const net = Number(slip.netSalary) || 0;
  await sendMail({
    to,
    subject: `Payslip for ${period} - TRIKON`,
    text: `Dear ${slip.employee?.name || 'colleague'},\n\nYour salary for ${period} has been paid (net Tk ${net.toLocaleString('en-IN')}). Your payslip is attached.\n\nTRIKON HOLDINGS`,
    attachments: [{ filename: `Payslip-${slip.employee?.code || slip.employeeId}-${slip.month}-${slip.year}.pdf`, content: pdf }],
  });
  return to;
}

async function generateVoucherNo() {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const fullPrefix = `SAL${yy}${mm}${dd}`;
  const count = await Voucher.count({ where: { voucherNo: { [Op.like]: `${fullPrefix}%` } } });
  return `${fullPrefix}-${String(count + 1).padStart(4, '0')}`;
}

async function resolveAccountId(name) {
  if (!name) return null;
  const acc = await ChartOfAccount.findOne({ where: { name } });
  return acc ? acc.id : null;
}

async function resolveSalaryBudgetCategory() {
  try {
    return await BudgetCategory.findOne({ where: { name: 'Salary', parentId: null } });
  } catch {
    return null;
  }
}

/* ---------------- Standing (recurring) deductions/additions ---------------- */

router.get('/standing-deductions', auth, async (req, res) => {
  try {
    const rows = await StandingDeduction.findAll({ order: [['createdAt', 'DESC']] });
    const employeeIds = [...new Set(rows.filter((r) => r.employeeId).map((r) => r.employeeId))];
    const employees = employeeIds.length
      ? await Employee.findAll({ where: { id: employeeIds }, attributes: ['id', 'name', 'code'] })
      : [];
    const byId = Object.fromEntries(employees.map((e) => [e.id, e]));
    res.json(rows.map((r) => ({ ...r.toJSON(), employee: r.employeeId ? byId[r.employeeId] : null })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/standing-deductions', auth, async (req, res) => {
  try {
    const { title, amount, type, appliesTo, employeeId, startMonth, startYear } = req.body;
    if (!title || !amount) {
      return res.status(400).json({ message: 'Title and amount are required' });
    }
    const scope = appliesTo === 'Employee' ? 'Employee' : 'All';
    if (scope === 'Employee' && !employeeId) {
      return res.status(400).json({ message: 'Select an employee when scope is "Employee"' });
    }

    const row = await StandingDeduction.create({
      title,
      amount: Number(amount),
      type: type === 'Addition' ? 'Addition' : 'Deduction',
      appliesTo: scope,
      employeeId: scope === 'Employee' ? employeeId : null,
      startMonth: startMonth ? Number(startMonth) : null,
      startYear: startYear ? Number(startYear) : null,
      addedBy: req.user?.name || 'Admin',
    });

    res.status(201).json(row);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/standing-deductions/:id/toggle', auth, async (req, res) => {
  try {
    const row = await StandingDeduction.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Not found' });
    row.active = !row.active;
    await row.save();
    res.json(row);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/standing-deductions/:id', auth, async (req, res) => {
  try {
    const deleted = await StandingDeduction.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------------- Preview (no DB writes) ---------------- */

router.get('/preview', auth, async (req, res) => {
  try {
    const year = Number(req.query.year);
    const month = Number(req.query.month);
    if (!year || !month) return res.status(400).json({ message: 'year and month are required' });

    const whereEmp = { status: 'Active' };
    if (req.query.employeeId) whereEmp.id = Number(req.query.employeeId);
    const employees = await Employee.findAll({ where: whereEmp, order: [['name', 'ASC']] });

    const rows = [];
    for (const emp of employees) {
      const existing = await PaySlip.findOne({ where: { employeeId: emp.id, year, month } });
      const f = await dues.computeSlipFigures(
        emp, year, month,
        existing && existing.status !== 'Paid' ? { gross: existing.grossSalary } : {},
      );

      rows.push({
        employeeId: emp.id,
        code: emp.code,
        name: emp.name,
        department: emp.department,
        grossSalary: f.grossSalary,
        advanceDeduction: f.advanceDeduction,
        otherDeduction: f.otherDeduction,
        otherAddition: f.additionTotal,
        totalDeduction: f.totalDeduction,
        netSalary: f.netSalary,
        breakdown: f.breakdown,
        deductionRows: f.settled.filter((l) => l.kind !== 'advance' && l.deducted > 0),
        additionRows: f.additionRows,
        standingRows: f.standingRows,
        duesLines: dues.snapshotLines(f.settled),
        salaryCarry: f.salaryCarry,
        advanceDetails: f.allLines.filter((l) => l.kind === 'advance'),
        monthLedger: f.monthLedger,
      });
    }

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------------- Generate draft payslips ---------------- */

router.post('/generate', auth, async (req, res) => {
  try {
    const { year, month, employeeIds } = req.body;
    if (!year || !month) return res.status(400).json({ message: 'year and month are required' });

    const where = { status: 'Active' };
    if (Array.isArray(employeeIds) && employeeIds.length) where.id = employeeIds;
    const employees = await Employee.findAll({ where });

    const results = [];
    for (const emp of employees) {
      const existing = await PaySlip.findOne({ where: { employeeId: emp.id, year, month } });
      if (existing && existing.status === 'Paid') {
        results.push({ employeeId: emp.id, skipped: true, reason: 'Already paid' });
        continue;
      }

      const data = await buildSlipData(emp, year, month);
      data.generatedBy = req.user?.name || 'Admin';

      let slip;
      let isNew;
      if (existing) {
        Object.assign(existing, data);
        await existing.save();
        slip = existing;
        isNew = false;
      } else {
        slip = await PaySlip.create(data);
        isNew = true;
      }
      results.push({ ...slip.toJSON(), isNew });
    }

    res.json(results);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------------- One-off deductions / bonus ---------------- */

router.post('/deductions', auth, async (req, res) => {
  try {
    const { employeeId, title, amount, month, year, note, type } = req.body;
    if (!employeeId || !title || !amount || !month || !year) {
      return res.status(400).json({ message: 'Employee, title, amount, month and year are required' });
    }
    const kind = type === 'Addition' ? 'Addition' : 'Deduction';

    const paidSlip = await PaySlip.findOne({ where: { employeeId, year, month, status: 'Paid' } });
    if (paidSlip) {
      return res.status(400).json({ message: 'This month is already paid — add it to a future month instead.' });
    }

    const row = await SalaryDeduction.create({
      employeeId,
      title,
      amount: Number(amount),
      month: Number(month),
      year: Number(year),
      note: note || '',
      type: kind,
      addedBy: req.user?.name || 'Admin',
    });

    await syncEmployeeDrafts(employeeId, req.user?.name);

    res.status(201).json(row);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/deductions', auth, async (req, res) => {
  try {
    const { employeeId, month, year, status, type } = req.query;
    const where = {};
    if (employeeId) where.employeeId = employeeId;
    if (month) where.month = month;
    if (year) where.year = year;
    if (status) where.status = status;
    if (type) where.type = type;
    const rows = await SalaryDeduction.findAll({
      where,
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code'] }],
      order: [['createdAt', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/deductions/:id', auth, async (req, res) => {
  try {
    const row = await SalaryDeduction.findByPk(req.params.id);
    if (!row) return res.status(404).json({ message: 'Not found' });
    if (row.status === 'Applied') {
      return res.status(400).json({ message: 'Cannot delete an item already applied to a paid payslip. Undo the salary payment first.' });
    }
    if (row.source === 'SalaryPending' || row.source === 'PartialSalary') {
      return res.status(400).json({ message: 'This unpaid salary is carried forward automatically. Undo the salary payment if it should not be included.' });
    }
    const paidSlip = await PaySlip.findOne({
      where: { employeeId: row.employeeId, year: row.year, month: row.month, status: 'Paid' },
    });
    if (paidSlip) {
      return res.status(400).json({
        message: 'This month is already paid. Undo the salary payment before removing an addition or deduction.',
      });
    }
    const { employeeId } = row;
    await row.destroy();

    await syncEmployeeDrafts(employeeId, req.user?.name);

    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------------- Employee dues (advance, loan, bills, lunch) ---------------- */

// All active employees: what each owes the company and which salary months are unpaid.
router.get('/dues/overview', auth, async (req, res) => {
  try {
    const employees = await Employee.findAll({ where: { status: 'Active' }, order: [['name', 'ASC']] });
    const rows = [];
    for (const emp of employees) {
      const lines = await dues.computeDues(emp);
      const salaryPending = await dues.computeSalaryPending(emp);
      rows.push({
        employeeId: emp.id, name: emp.name, code: emp.code, department: emp.department, designation: emp.designation,
        dues: dues.summarizeLines(lines),
        pendingCount: lines.length,
        salaryPending: { count: salaryPending.months.length, total: salaryPending.total, months: salaryPending.months.map((m) => m.label) },
      });
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// One employee's dues ledger: pending lines, unpaid salary months and settled history.
router.get('/dues', auth, async (req, res) => {
  try {
    const emp = await Employee.findByPk(req.query.employeeId);
    if (!emp) return res.status(404).json({ message: 'Employee not found' });
    const lines = await dues.computeDues(emp);
    const [salaryPending, history] = await Promise.all([
      dues.computeSalaryPending(emp),
      dues.computeDuesHistory(emp.id, 24),
    ]);
    res.json({
      employee: { id: emp.id, name: emp.name, code: emp.code, department: emp.department, designation: emp.designation },
      pending: lines,
      totals: dues.summarizeLines(lines),
      salaryPending,
      history,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Add a bill the employee owes (stays pending until a salary is paid).
router.post('/dues', auth, async (req, res) => {
  try {
    const { employeeId, title, amount, date, note } = req.body || {};
    const amt = Number(amount);
    const cleanTitle = String(title || '').trim().slice(0, 200);
    if (!employeeId || !cleanTitle) return res.status(400).json({ message: 'Employee and reason are required' });
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ message: 'Amount must be more than 0' });
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? String(date) : dues.todayStr();
    const emp = await Employee.findByPk(employeeId);
    if (!emp) return res.status(404).json({ message: 'Employee not found' });

    const row = await SalaryDeduction.create({
      employeeId: emp.id,
      title: cleanTitle,
      amount: dues.round2(amt),
      month: Number(day.slice(5, 7)),
      year: Number(day.slice(0, 4)),
      note: String(note || '').slice(0, 250),
      type: 'Deduction',
      source: 'Manual',
      dueDate: day,
      addedBy: req.user?.name || 'Admin',
    });
    await syncEmployeeDrafts(emp.id, req.user?.name);
    res.status(201).json(row);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------------- Payslip list / detail / pdf / pay / unpay / delete ---------------- */

router.get('/', auth, async (req, res) => {
  try {
    const { year, month, status, employeeId } = req.query;
    const where = {};
    if (year) where.year = year;
    if (month) where.month = month;
    if (status) where.status = status;
    if (employeeId) where.employeeId = employeeId;

    const rows = await PaySlip.findAll({
      where,
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code', 'department', 'designation', 'email'] }],
      order: [['year', 'DESC'], ['month', 'DESC'], ['id', 'DESC']],
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// One row per active employee, twelve months. Status only — paying still uses the existing slip flow.
router.get('/year-grid', auth, async (req, res) => {
  try {
    const year = Number(req.query.year);
    if (!year) return res.status(400).json({ message: 'year is required' });
    const today = dues.todayStr();
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const employees = await Employee.findAll({
      where: { status: 'Active' },
      order: [['name', 'ASC']],
      attributes: ['id', 'name', 'code', 'department', 'designation', 'email', 'joiningDate'],
    });
    const ids = employees.map((e) => e.id);
    const slips = ids.length
      ? await PaySlip.findAll({
        where: { year, employeeId: ids },
        attributes: ['id', 'employeeId', 'month', 'status', 'netSalary', 'amountPaid', 'balanceCarried', 'markedPaid', 'settledByPaySlipId', 'settledByMonth', 'settledByYear'],
      })
      : [];
    const byEmp = new Map();
    for (const slip of slips) {
      if (!byEmp.has(slip.employeeId)) byEmp.set(slip.employeeId, new Map());
      byEmp.get(slip.employeeId).set(Number(slip.month), slip);
    }
    const rows = employees.map((emp) => {
      const joined = emp.joiningDate ? String(emp.joiningDate).slice(0, 10) : null;
      const joinKey = joined ? Number(joined.slice(0, 4)) * 12 + Number(joined.slice(5, 7)) : null;
      const own = byEmp.get(emp.id) || new Map();
      const months = [];
      for (let month = 1; month <= 12; month += 1) {
        const slip = own.get(month);
        const key = year * 12 + month;
        const nowKey = currentYear * 12 + currentMonth;
        let state = 'pending';
        if (joinKey && key < joinKey) state = 'na';
        else if (slip && slip.status === 'Paid' && slip.markedPaid) state = 'recorded';
        else if (slip && slip.status === 'Paid' && slip.settledByPaySlipId) state = 'included';
        else if (slip && slip.status === 'Paid' && Number(slip.balanceCarried) > 0.004) state = 'partial';
        else if (slip && slip.status === 'Paid') state = 'paid';
        else if (key > nowKey) state = 'future';
        else if (key === nowKey) state = 'running';
        else state = slip ? 'draft' : 'pending';
        months.push({
          month,
          state,
          slipId: slip ? slip.id : null,
          netSalary: slip ? Number(slip.netSalary) || 0 : null,
          amountPaid: slip && slip.amountPaid != null && slip.amountPaid !== '' ? Number(slip.amountPaid) : null,
          balanceCarried: slip ? Number(slip.balanceCarried) || 0 : 0,
          markedPaid: !!(slip && slip.markedPaid),
          settledByMonth: slip ? slip.settledByMonth : null,
          settledByYear: slip ? slip.settledByYear : null,
        });
      }
      return {
        employeeId: emp.id,
        name: emp.name,
        code: emp.code,
        email: emp.email,
        department: emp.department,
        designation: emp.designation,
        joiningDate: joined,
        months,
      };
    });
    res.json({ year, currentYear, currentMonth, rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/report/pdf', auth, async (req, res) => {
  try {
    const { year, month, status, employeeId } = req.query;
    const where = {};
    if (year) where.year = year;
    if (month) where.month = month;
    if (status) where.status = status;
    if (employeeId) where.employeeId = employeeId;

    const rows = await PaySlip.findAll({
      where,
      include: [{ model: Employee, as: 'employee', attributes: ['id', 'name', 'code', 'department', 'designation'] }],
      order: [['year', 'DESC'], ['month', 'DESC'], ['employeeId', 'ASC']],
    });

    let employeeName = null;
    if (employeeId) {
      const emp = await Employee.findByPk(employeeId);
      employeeName = emp?.name || null;
    }

    const filename = `Payroll-Report-${year || 'all'}-${month || 'all'}.pdf`;
    const buf = await pdfToBuffer((stream) => buildPayrollReportPdf(rows.map((r) => r.toJSON()), { year, month, status, employeeName }, stream));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Record months as already paid (salary handed over before this screen, or outside it).
// No cash voucher and no budget expense. Those months then count as Paid.
router.post('/mark-paid', auth, requireAdmin, async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ message: 'Choose at least one employee and month' });
    const paidOn = dues.todayStr();
    const actor = req.user?.name || 'Admin';
    let marked = 0;
    const skipped = [];
    const touched = new Set();
    for (const item of items) {
      const employeeId = Number(item.employeeId);
      const year = Number(item.year);
      const month = Number(item.month);
      if (!employeeId || year < 2000 || month < 1 || month > 12) {
        skipped.push({ employeeId, year, month, reason: 'Not a valid month' });
        continue;
      }
      const emp = await Employee.findByPk(employeeId);
      if (!emp) {
        skipped.push({ employeeId, year, month, reason: 'Employee not found' });
        continue;
      }
      const existing = await PaySlip.findOne({ where: { employeeId, year, month } });
      if (existing && existing.status === 'Paid' && !existing.markedPaid) {
        skipped.push({ employeeId, year, month, reason: 'Already paid from payroll' });
        continue;
      }
      if (existing && existing.markedPaid) {
        skipped.push({ employeeId, year, month, reason: 'Already recorded' });
        continue;
      }
      if (existing) {
        existing.status = 'Paid';
        existing.markedPaid = true;
        existing.amountPaid = 0;
        existing.paidDate = paidOn;
        existing.voucherId = null;
        existing.officeExpenseId = null;
        existing.budgetCategoryId = null;
        await existing.save();
      } else {
        const gross = grossOf(emp);
        await PaySlip.create({
          employeeId, year, month,
          basicSalary: emp.basicSalary || 0,
          houseRent: emp.houseRent || 0,
          medicalAllowance: emp.medicalAllowance || 0,
          otherAllowance: emp.otherAllowance || 0,
          grossSalary: gross,
          netSalary: gross,
          status: 'Paid',
          markedPaid: true,
          amountPaid: 0,
          paidDate: paidOn,
          generatedBy: actor,
        });
      }
      marked += 1;
      touched.add(employeeId);
    }
    for (const id of touched) {
      try { await syncEmployeeDrafts(id, actor); } catch { /* the record itself is already saved */ }
    }
    res.json({ marked, skipped });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const slip = await PaySlip.findByPk(req.params.id, {
      include: [{ model: Employee, as: 'employee' }],
    });
    if (!slip) return res.status(404).json({ message: 'Not found' });

    res.json(await dues.slipDetail(slip));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:id/pdf', auth, async (req, res) => {
  try {
    const slip = await PaySlip.findByPk(req.params.id, {
      include: [{ model: Employee, as: 'employee' }],
    });
    if (!slip) return res.status(404).json({ message: 'Not found' });

    const slipData = await dues.slipDetail(slip);
    const filename = `Payslip-${slip.employee?.code || slip.employeeId}-${slip.month}-${slip.year}.pdf`;
    const buf = await pdfToBuffer((stream) => buildPaySlipPdf(slipData, stream));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Resend the payslip PDF by email (Admin / Superadmin only).
router.post('/:id/email', auth, requireAdmin, async (req, res) => {
  try {
    const to = await emailPaySlip(req.params.id);
    res.json({ sent: true, to });
  } catch (err) {
    console.error('Payslip email failed:', err.message);
    res.status(err.status || 500).json({ message: err.status ? err.message : `Could not send the email: ${err.message}` });
  }
});

// Pending dues for the Pay window of one Draft slip (ticked = deducted by default).
router.get('/:id/dues', auth, async (req, res) => {
  try {
    const slip = await PaySlip.findByPk(req.params.id, { include: [{ model: Employee, as: 'employee' }] });
    if (!slip) return res.status(404).json({ message: 'Not found' });
    if (slip.status === 'Paid') return res.status(400).json({ message: 'This payslip is already paid' });
    const f = await dues.computeSlipFigures(slip.employee, slip.year, slip.month, { gross: slip.grossSalary });
    res.json({
      slipId: slip.id, year: slip.year, month: slip.month,
      grossSalary: f.grossSalary,
      additionTotal: f.additionTotal,
      standingDeduction: f.standingDeduction,
      standingRows: f.standingRows,
      lines: f.allLines,
      salaryCarry: f.salaryCarry,
      netSalary: f.netSalary,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Disburse Salary (Admin / Superadmin only)
router.post('/:id/pay', auth, requireAdmin, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { drAccount, crAccount, budgetCategory } = req.body;
    if (!drAccount || !crAccount) {
      await t.rollback();
      return res.status(400).json({ message: 'Debit account (Salary Expense) and Credit account (Cash/Bank) are required' });
    }

    // The day the money actually went out. Salary for one month is often paid in the
    // next month (e.g. October salary on 5 November), so admin can set it; default today.
    const todayDhaka = new Date().toLocaleDateString('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Asia/Dhaka' });
    const paidOn = req.body.paidDate ? String(req.body.paidDate).slice(0, 10) : todayDhaka;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(new Date(`${paidOn}T00:00:00Z`).getTime())) {
      await t.rollback();
      return res.status(400).json({ message: 'Payment date is not valid' });
    }
    if (paidOn > todayDhaka) {
      await t.rollback();
      return res.status(400).json({ message: 'Payment date cannot be in the future' });
    }
    // Voucher / office expense dates are DATETIME: keep "now" for today, midday Dhaka otherwise.
    const paidAt = paidOn === todayDhaka ? new Date() : new Date(`${paidOn}T12:00:00+06:00`);

    const slip = await PaySlip.findByPk(req.params.id, { include: [{ model: Employee, as: 'employee' }], transaction: t });
    if (!slip) {
      await t.rollback();
      return res.status(404).json({ message: 'Not found' });
    }
    if (slip.status === 'Paid') {
      await t.rollback();
      return res.status(400).json({ message: 'This payslip is already paid' });
    }
    if (dues.isRunningPeriod(slip.year, slip.month)) {
      await t.rollback();
      return res.status(400).json({
        message: `${dues.ymLabel(slip.year, slip.month)} is still running. Pay a pending month instead. This month can be paid once it has ended.`,
      });
    }

    // Pending dues up to this month are cleared by this payment. `dueLines` (from the
    // Pay window) lets admin untick or lower lines; without it the defaults are used.
    // Anything the salary cannot cover stays pending for the next one.
    const figures = await dues.computeSlipFigures(slip.employee, slip.year, slip.month, {
      overrides: Array.isArray(req.body.dueLines) ? req.body.dueLines : undefined,
      gross: slip.grossSalary,
    });
    const {
      advanceDeduction, otherDeduction: deductionTotal, additionTotal, additionRows,
      standingRows, totalDeduction, netSalary, breakdown, settled, unpaidSalaries, allLines, salaryCarry,
    } = figures;
    const pay = dues.resolvePayAmount(netSalary, req.body.payAmount);
    if (pay.error) {
      await t.rollback();
      return res.status(400).json({ message: pay.error });
    }
    const cash = pay.payAmount;
    const balance = pay.balance;

    const drAccountId = await resolveAccountId(drAccount);
    const crAccountId = await resolveAccountId(crAccount);
    if (!drAccountId || !crAccountId) {
      await t.rollback();
      return res.status(400).json({ message: 'Debit/Credit account not found in Chart of Accounts' });
    }

    let resolvedCategoryId = budgetCategory || null;
    let budgetWarning = null;
    if (!resolvedCategoryId) {
      const salaryCategory = await resolveSalaryBudgetCategory();
      resolvedCategoryId = salaryCategory ? salaryCategory.id : null;
    }
    if (!resolvedCategoryId) {
      budgetWarning = 'No "Salary" Office Budget category found — this payment was not deducted from any budget. Create one or pick a category when paying.';
    }

    const voucher = await Voucher.create({
      voucherNo: await generateVoucherNo(),
      type: 'Payment',
      date: paidAt,
      narration: `Salary - ${slip.employee?.name} (${slip.employee?.code}) - ${slip.month}/${slip.year}`,
      reference: `SAL-${slip.year}${String(slip.month).padStart(2, '0')}-${slip.employeeId}`,
      amount: cash,
      addedBy: req.user?.name || 'Admin',
    }, { transaction: t });
    // Advance / loan recovered from this salary goes back to the account the advance
    // was disbursed to (e.g. "Staff Advance"): Dr Salary Expense (net + recovered),
    // Cr that account (recovered), Cr Cash/Bank (net). If that account can't be found
    // the old net-only posting is kept.
    const recoveries = [];
    for (const r of await dues.advanceRecoveryAccounts(breakdown, t)) {
      const accountId = await resolveAccountId(r.accountName);
      if (accountId && r.amount > 0) recoveries.push({ accountId, amount: r.amount });
    }
    const recovered = dues.round2(recoveries.reduce((s, r) => s + r.amount, 0));
    // Cash is what was actually handed over. A partial payment expenses that cash
    // plus the advances recovered now; the unpaid balance is expensed when a later
    // salary pays it. Recovered advances are not charged to the salary budget again.
    await VoucherEntry.create({ accountId: drAccountId, debit: dues.round2(cash + recovered), credit: 0, voucherId: voucher.id }, { transaction: t });
    for (const r of recoveries) {
      await VoucherEntry.create({ accountId: r.accountId, debit: 0, credit: r.amount, voucherId: voucher.id }, { transaction: t });
    }
    await VoucherEntry.create({ accountId: crAccountId, debit: 0, credit: cash, voucherId: voucher.id }, { transaction: t });

    let officeExpense = null;
    if (resolvedCategoryId) {
      officeExpense = await OfficeExpense.create({
        date: paidAt,
        budgetCategoryId: resolvedCategoryId,
        title: `Salary - ${slip.employee?.name} (${slip.employee?.code}) - ${slip.month}/${slip.year}`,
        drAccount,
        crAccount,
        amount: cash,
        reference: `PAYSLIP-${slip.id}`,
        status: 'approved',
        voucherId: voucher.id,
        addedBy: req.user?.name || 'Admin',
      }, { transaction: t });
    }

    // advances (paidAmount), bills (Applied / split) and lunch (new Applied rows)
    await dues.applySettlement(slip, settled, t, req.user?.name || 'Payroll');

    for (const row of additionRows) {
      row.status = 'Applied';
      row.paySlipId = slip.id;
      row.settledMonth = slip.month;
      row.settledYear = slip.year;
      await row.save({ transaction: t });
    }

    // Earlier unpaid months are included in this net. Mark them paid and linked
    // so they cannot be paid again. They have no voucher: the cash is on this slip.
    await dues.settleCarriedSalaries(slip, unpaidSalaries, paidOn, t, req.user?.name || 'Payroll');
    await dues.createPartialBalance(slip, { balance, payAmount: cash, net: netSalary, paidOn }, t, req.user?.name || 'Payroll');

    slip.advanceDeduction = advanceDeduction;
    slip.otherDeduction = deductionTotal;
    slip.otherAddition = additionTotal;
    slip.totalDeduction = totalDeduction;
    slip.netSalary = netSalary;
    slip.amountPaid = cash;
    slip.balanceCarried = balance;
    slip.advanceBreakdown = JSON.stringify(breakdown);
    slip.standingBreakdown = JSON.stringify(standingRows);
    slip.duesBreakdown = JSON.stringify(dues.snapshotLines(settled));
    slip.salaryCarryBreakdown = JSON.stringify(salaryCarry || []);
    slip.advanceSnapshot = JSON.stringify((allLines || []).filter((l) => l.kind === 'advance'));
    slip.status = 'Paid';
    slip.paidDate = paidOn;
    slip.voucherId = voucher.id;
    slip.officeExpenseId = officeExpense ? officeExpense.id : null;
    slip.budgetCategoryId = resolvedCategoryId;
    await slip.save({ transaction: t });

    await t.commit();

    const paidLabel = balance > 0
      ? `Paid ৳${cash.toLocaleString()} of ৳${netSalary.toLocaleString()} to ${slip.employee?.name} (${slip.employee?.code}) for ${slip.month}/${slip.year}; ৳${balance.toLocaleString()} carries forward`
      : `Paid salary to ${slip.employee?.name} (${slip.employee?.code}) for ${slip.month}/${slip.year}`;
    await logActivity({
      module: 'Salary',
      action: 'Paid',
      message: paidLabel,
      amount: cash,
      budgetCategoryId: resolvedCategoryId,
      relatedType: 'PaySlip',
      relatedId: slip.id,
      performedBy: req.user?.name || 'Admin',
    });

    const paidNote = balance > 0
      ? `Your salary for ${slip.month}/${slip.year}: ৳${cash.toLocaleString()} paid, ৳${balance.toLocaleString()} still pending`
      : `Your salary for ${slip.month}/${slip.year} has been paid: ৳${cash.toLocaleString()}`;
    await notifyEmployee(
      slip.employeeId,
      'SalaryPaid',
      paidNote,
      'PaySlip',
      slip.id,
    );

    // other Draft slips of this employee no longer owe what was just cleared
    try { await syncEmployeeDrafts(slip.employeeId, req.user?.name); } catch { /* non-critical */ }

    // Email the payslip in the background: never delays or fails the payment.
    if (slip.employee?.email && isMailConfigured()) {
      emailPaySlip(slip.id)
        .then((to) => console.log(`Payslip ${slip.id} emailed to ${to}`))
        .catch((e) => console.error(`Payslip ${slip.id} email failed:`, e.message));
    }

    const carried = dues.round2(settled.reduce((s, l) => s + l.carried, 0));
    res.json({ ...slip.toJSON(), budgetWarning, carriedForward: carried, balanceCarried: balance, amountPaid: cash });
  } catch (err) {
    await t.rollback();
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Undo a "recorded as paid" mark. Removes the record when it has no adjustments,
// otherwise puts the month back to Draft. Never touches cash or budget.
router.post('/:id/unmark', auth, requireAdmin, async (req, res) => {
  try {
    const slip = await PaySlip.findByPk(req.params.id, { include: [{ model: Employee, as: 'employee' }] });
    if (!slip) return res.status(404).json({ message: 'Not found' });
    if (!slip.markedPaid) return res.status(400).json({ message: 'This month was paid from payroll. Use Undo payment.' });
    if (slip.voucherId || slip.officeExpenseId) {
      return res.status(400).json({ message: 'This month has a payment voucher. Use Undo payment.' });
    }
    const extras = await SalaryDeduction.count({ where: { employeeId: slip.employeeId, year: slip.year, month: slip.month } });
    const who = slip.employee?.name || 'employee';
    const label = dues.ymLabel(slip.year, slip.month);
    if (!extras) {
      await slip.destroy();
    } else {
      slip.status = 'Draft';
      slip.markedPaid = false;
      slip.paidDate = null;
      slip.amountPaid = null;
      await slip.save();
      try { await syncDraftPaySlip(slip.employeeId, slip.year, slip.month, req.user?.name); } catch { /* non-critical */ }
    }
    try { await syncEmployeeDrafts(slip.employeeId, req.user?.name); } catch { /* non-critical */ }
    await logActivity({
      module: 'Salary',
      action: 'Unmarked',
      message: `Cleared the paid record for ${who} — ${label}. No cash or budget was changed.`,
      amount: 0,
      relatedType: 'PaySlip',
      relatedId: slip.id,
      performedBy: req.user?.name || 'Admin',
    });
    res.json({ cleared: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Undo Salary Payment (Admin / Superadmin only)
router.post('/:id/unpay', auth, requireAdmin, async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const slip = await PaySlip.findByPk(req.params.id, { include: [{ model: Employee, as: 'employee' }], transaction: t });
    if (!slip) {
      await t.rollback();
      return res.status(404).json({ message: 'Not found' });
    }
    if (slip.status !== 'Paid') {
      await t.rollback();
      return res.status(400).json({ message: 'This payslip has not been paid' });
    }
    if (slip.markedPaid) {
      await t.rollback();
      return res.status(400).json({ message: 'This month was only recorded as paid. Clear that record instead of undoing a payment.' });
    }
    if (slip.settledByPaySlipId) {
      await t.rollback();
      const when = slip.settledByMonth && slip.settledByYear
        ? dues.ymLabel(slip.settledByYear, slip.settledByMonth)
        : 'a later payslip';
      return res.status(400).json({ message: `This salary was included in the ${when} payment. Undo that payslip instead.` });
    }

    const previousAmount = dues.cashPaid(slip);
    const previousCategoryId = slip.budgetCategoryId;

    const breakdown = slip.advanceBreakdown ? JSON.parse(slip.advanceBreakdown) : [];
    for (const b of breakdown) {
      const adv = await EmployeeAdvance.findByPk(b.advanceId, { transaction: t });
      if (!adv) continue;
      adv.paidAmount = Math.max(0, Number(adv.paidAmount || 0) - b.deduct);
      if (adv.status === 'Completed' && adv.paidAmount < Number(adv.amount)) adv.status = 'Disbursed';
      await adv.save({ transaction: t });
    }

    // bills back to pending, part-payments merged back, lunch rows removed (worked out again)
    await dues.restorePartialBalance(slip, t);
    await dues.restoreSettlement(slip, t);
    await dues.restoreCarriedSalaries(slip, t);

    if (slip.officeExpenseId) {
      await OfficeExpense.destroy({ where: { id: slip.officeExpenseId }, transaction: t });
    }
    if (slip.voucherId) {
      await VoucherEntry.destroy({ where: { voucherId: slip.voucherId }, transaction: t });
      await Voucher.destroy({ where: { id: slip.voucherId }, transaction: t });
    }

    slip.status = 'Draft';
    slip.paidDate = null;
    slip.voucherId = null;
    slip.officeExpenseId = null;
    slip.budgetCategoryId = null;
    slip.duesBreakdown = null;
    slip.amountPaid = null;
    slip.balanceCarried = null;
    slip.salaryCarryBreakdown = null;
    slip.advanceSnapshot = null;
    await slip.save({ transaction: t });

    await t.commit();

    await logActivity({
      module: 'Salary',
      action: 'Unpaid',
      message: `Undid salary payment to ${slip.employee?.name} (${slip.employee?.code}) for ${slip.month}/${slip.year} — ৳${previousAmount.toLocaleString()} restored to budget`,
      amount: previousAmount,
      budgetCategoryId: previousCategoryId,
      relatedType: 'PaySlip',
      relatedId: slip.id,
      performedBy: req.user?.name || 'Admin',
    });

    const refreshed = await syncDraftPaySlip(slip.employeeId, slip.year, slip.month, req.user?.name);
    try { await syncEmployeeDrafts(slip.employeeId, req.user?.name); } catch { /* non-critical */ }

    res.json(refreshed || slip);
  } catch (err) {
    await t.rollback();
    res.status(err.status || 500).json({ message: err.message });
  }
});

// Delete Draft Payslip
router.delete('/:id', auth, async (req, res) => {
  try {
    const slip = await PaySlip.findByPk(req.params.id);
    if (!slip) return res.status(404).json({ message: 'Not found' });
    if (slip.status === 'Paid') {
      return res.status(400).json({ message: 'A paid payslip cannot be deleted' });
    }
    await slip.destroy();
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;