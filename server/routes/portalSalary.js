// server/routes/portalSalary.js
// Mounted from portalEmployee.js at /salary, so portalAuth + requireRole('employee')
// have already run and req.portalUser is available.
const router = require('express').Router();
const { Op } = require('sequelize');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const limiter = require('../utils/attemptLimiter');
const {
  Employee,
  EmployeeAdvance,
  LeaveRequest,
  PaySlip,
  SalaryDeduction,
} = require('../models/associations');
const { grossOf } = require('../utils/payroll');
const dues = require('../utils/dues');
const { buildPaySlipPdf } = require('../utils/payrollPdf');

const UNLOCK_MINUTES = 5;

/* Keep these two in sync with portalEmployee.js */
const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Dhaka';
const WEEKLY_OFF_DAYS = [5]; // 0=Sun … 5=Fri, 6=Sat

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TIMEZONE });
const parseDay = (s) => new Date(`${s}T00:00:00Z`);

const safeJson = (txt) => {
  try { return txt ? JSON.parse(txt) : []; } catch { return []; }
};

/* ---------- Re-enter password to see amounts ---------- */
router.post('/unlock', async (req, res) => {
  try {
    const employeeId = req.portalUser.customerId;
    const password = String(req.body.password || '');
    if (!password) return res.status(400).json({ message: 'Password is required' });

    const key = `unlock:${employeeId}`;
    const wait = limiter.check(key);
    if (wait) {
      return res.status(429).json({ message: `Too many wrong attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.` });
    }

    const employee = await Employee.unscoped().findByPk(employeeId);
    if (!employee || !employee.portalPassword) return res.status(404).json({ message: 'Account not found' });

    const ok = await bcrypt.compare(password, employee.portalPassword);
    if (!ok) {
      limiter.fail(key);
      return res.status(400).json({ message: 'Incorrect password' });
    }
    limiter.clear(key);

    const unlockToken = jwt.sign(
      { salaryUnlock: true, employeeId },
      process.env.JWT_SECRET,
      { expiresIn: `${UNLOCK_MINUTES}m` },
    );
    res.json({ unlockToken, expiresInSeconds: UNLOCK_MINUTES * 60 });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Salary amounts are only served with a valid, recent unlock token.
// Returns 403 (not 401) so the client doesn't treat it as an expired login.
function requireUnlock(req, res, next) {
  const header = req.headers['x-salary-unlock'];
  if (!header) return res.status(403).json({ code: 'LOCKED', message: 'Password required' });
  try {
    const decoded = jwt.verify(header, process.env.JWT_SECRET);
    if (!decoded.salaryUnlock || decoded.employeeId !== req.portalUser.customerId) throw new Error('mismatch');
    next();
  } catch {
    return res.status(403).json({ code: 'LOCKED', message: 'Password required' });
  }
}

/* ---------- Current-month salary summary (amounts) ---------- */
router.get('/summary', requireUnlock, async (req, res) => {
  try {
    const employeeId = req.portalUser.customerId;
    const today = todayStr();
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const monthStart = `${ym}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthEnd = `${ym}-${String(lastDay).padStart(2, '0')}`;

    const employee = await Employee.findByPk(employeeId);
    if (!employee) return res.status(404).json({ message: 'Not found' });

    const slip = await PaySlip.findOne({ where: { employeeId, year, month } });
    const isPaid = slip?.status === 'Paid';

    /* --- Salary figures: actual if paid, otherwise a live estimate --- */
    let advanceDeduction;
    let otherDeduction;
    let otherAddition;
    let breakdown;

    if (isPaid) {
      advanceDeduction = Number(slip.advanceDeduction) || 0;
      otherDeduction = Number(slip.otherDeduction) || 0;
      otherAddition = Number(slip.otherAddition) || 0;
      breakdown = safeJson(slip.advanceBreakdown);
    } else {
      // live estimate: this month's salary with every pending due up to this month taken off
      const f = await dues.computeSlipFigures(employee, year, month, slip ? { gross: slip.grossSalary } : {});
      advanceDeduction = f.advanceDeduction;
      breakdown = f.breakdown;
      otherDeduction = f.otherDeduction;
      otherAddition = f.additionTotal;
    }

    const src = slip || employee;
    const gross = slip ? Number(slip.grossSalary) || 0 : grossOf(employee);
    const totalDeduction = dues.round2(advanceDeduction + otherDeduction);
    const net = isPaid ? Number(slip.netSalary) || 0 : dues.round2(gross - totalDeduction + otherAddition);

    /* --- Dues (I owe the company), unpaid salary months (company owes me), cleared history --- */
    const dueLines = await dues.computeDues(employee);
    const [salaryPending, duesHistory] = await Promise.all([
      dues.computeSalaryPending(employee),
      dues.computeDuesHistory(employeeId, 6),
    ]);
    const duesSummary = {
      ...dues.summarizeLines(dueLines),
      items: dueLines.map((l) => ({
        key: l.key, kind: l.kind, title: l.title, amount: l.outstanding,
        nextSalary: l.includeDefault ? l.amount : 0,
        year: l.year || null, month: l.month || null, date: l.date || null,
        running: !!l.running, startsFrom: l.startsFrom ? l.startsFrom.label : null,
        requestDate: l.requestDate || null,
        reason: l.reason || '',
        originalAmount: l.originalAmount || null,
        advanceType: l.advanceType || null,
        paused: !!l.paused,
        pauseNote: l.pauseNote || '',
        missed: l.missed || 0,
      })),
    };

    /* --- Advances / loans relevant to this month --- */
    const dueMap = {};
    breakdown.forEach((b) => { dueMap[b.advanceId] = Number(b.deduct) || 0; });

    const advances = await EmployeeAdvance.findAll({
      where: {
        employeeId,
        [Op.or]: [
          { status: { [Op.in]: ['Pending', 'Approved', 'Disbursed'] } },
          { status: 'Completed', updatedAt: { [Op.gte]: parseDay(monthStart) } },
        ],
      },
      order: [['createdAt', 'DESC']],
    });

    const advanceRows = advances.map((a) => {
      const amount = Number(a.amount) || 0;
      const paidAmount = Number(a.paidAmount) || 0;
      return {
        id: a.id,
        type: a.type,
        status: a.status,
        amount,
        paidAmount,
        remaining: Math.max(0, amount - paidAmount),
        monthlyDeduction: Number(a.monthlyDeduction) || 0,
        repaymentMonths: a.repaymentMonths,
        targetMonth: a.targetMonth,
        targetYear: a.targetYear,
        requestDate: a.requestDate || a.createdAt || null,
        reason: a.reason || '',
        paused: !!a.paused,
        pauseNote: a.pauseNote || '',
        takenThisMonth: String(a.disbursementDate || a.requestDate || '').slice(0, 7) === ym,
        dueThisMonth: dueMap[a.id] || 0,
      };
    });

    /* --- Day off this month (weekly-off days are not counted) --- */
    const leaves = await LeaveRequest.findAll({
      where: {
        employeeId,
        status: { [Op.in]: ['Approved', 'Pending'] },
        fromDate: { [Op.lte]: monthEnd },
        toDate: { [Op.gte]: monthStart },
      },
      order: [['fromDate', 'ASC']],
    });

    const daysInMonth = (from, to) => {
      const start = from > monthStart ? from : monthStart;
      const end = to < monthEnd ? to : monthEnd;
      let n = 0;
      for (let t = parseDay(start).getTime(); t <= parseDay(end).getTime(); t += 86400000) {
        if (!WEEKLY_OFF_DAYS.includes(new Date(t).getUTCDay())) n += 1;
      }
      return n;
    };

    const leaveRows = leaves.map((l) => ({
      id: l.id,
      fromDate: l.fromDate,
      toDate: l.toDate,
      status: l.status,
      reason: l.reason || '',
      days: daysInMonth(l.fromDate, l.toDate),
    }));
    const approvedLeaveDays = leaveRows
      .filter((l) => l.status === 'Approved')
      .reduce((sum, l) => sum + l.days, 0);

    res.json({
      year,
      month,
      slipStatus: slip ? slip.status : null,
      paidDate: slip?.paidDate || null,
      isEstimate: !isPaid,
      gross,
      basicSalary: Number(src.basicSalary) || 0,
      houseRent: Number(src.houseRent) || 0,
      medicalAllowance: Number(src.medicalAllowance) || 0,
      otherAllowance: Number(src.otherAllowance) || 0,
      advanceDeduction,
      otherDeduction,
      otherAddition,
      totalDeduction,
      net,
      amountPaid: isPaid ? (slip.amountPaid != null ? Number(slip.amountPaid) : net) : null,
      balanceCarried: isPaid ? Number(slip.balanceCarried) || 0 : 0,
      settledByPaySlipId: slip?.settledByPaySlipId || null,
      settledByMonth: slip?.settledByMonth || null,
      settledByYear: slip?.settledByYear || null,
      advances: advanceRows,
      dues: duesSummary,
      salaryPending,
      duesHistory,
      leaves: leaveRows,
      approvedLeaveDays,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------- 12-month "salary received" tracker (status only, no amounts) ----------
 * Each tile is a SALARY month (the period the payslip is for). A salary can be paid
 * in a later month (e.g. October salary paid on 5 November), so every month also
 * says when it was actually paid (`paidDate`, `paidLate`) and which other months'
 * salaries were received during it (`receivedHere`). */
const ymKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const dayStr = (d) => (d ? String(d instanceof Date ? d.toISOString() : d).slice(0, 10) : null);

router.get('/months', async (req, res) => {
  try {
    const employeeId = req.portalUser.customerId;
    const today = todayStr();
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const year = parseInt(req.query.year, 10) || currentYear;
    if (year < 2000 || year > 2100) return res.status(400).json({ message: 'Invalid year' });

    // Slips FOR this year, plus slips for other years that were PAID during this year.
    const slips = await PaySlip.findAll({
      where: {
        employeeId,
        [Op.or]: [
          { year },
          { status: 'Paid', paidDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } },
        ],
      },
      attributes: ['id', 'month', 'year', 'status', 'paidDate'],
    });

    const paid = slips
      .filter((x) => x.status === 'Paid' && x.paidDate)
      .map((x) => ({ slipId: x.id, salaryYear: x.year, salaryMonth: x.month, paidDate: dayStr(x.paidDate) }));

    const months = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const s = slips.find((x) => x.year === year && x.month === month);
      const isPaid = !!s && s.status === 'Paid';
      const paidDate = isPaid ? dayStr(s.paidDate) : null;
      const key = ymKey(year, month);
      return {
        month,
        status: s ? s.status : null,
        paidDate,
        // true when this month's salary was paid in a different calendar month
        paidLate: !!paidDate && paidDate.slice(0, 7) !== key,
        paidInMonth: paidDate ? Number(paidDate.slice(5, 7)) : null,
        paidInYear: paidDate ? Number(paidDate.slice(0, 4)) : null,
        slipId: isPaid ? s.id : null, // drafts are never exposed
        // Salaries of OTHER months that were actually received in this calendar month
        receivedHere: paid
          .filter((p) => p.paidDate.slice(0, 7) === key && ymKey(p.salaryYear, p.salaryMonth) !== key)
          .map(({ salaryYear, salaryMonth, paidDate: d }) => ({ salaryYear, salaryMonth, paidDate: d })),
      };
    });

    const receivedInYear = paid
      .filter((p) => p.paidDate.slice(0, 4) === String(year))
      .sort((a, b) => a.paidDate.localeCompare(b.paidDate));

    res.json({ year, currentYear, currentMonth, months, receivedInYear });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/* ---------- Download own PAID payslip as PDF ---------- */
router.get('/payslips/:id/pdf', async (req, res) => {
  try {
    const slip = await PaySlip.findOne({
      where: { id: req.params.id, employeeId: req.portalUser.customerId },
      include: [{ model: Employee, as: 'employee' }],
    });
    if (!slip) return res.status(404).json({ message: 'Not found' });
    if (slip.status !== 'Paid') {
      return res.status(400).json({ message: 'Payslip is not available until salary is paid' });
    }

    const slipData = await dues.slipDetail(slip);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Payslip-${slip.employee?.code || slip.employeeId}-${slip.month}-${slip.year}.pdf"`,
    );
    buildPaySlipPdf(slipData, res);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;