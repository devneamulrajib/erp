// server/utils/officeReports.js
//
// Range reports for the admin app (and web): an office summary for a period
// (attendance per employee, working hours, expenses by category, money in/out)
// and a cash book (date, particulars, ref, cash in, cash out, running balance
// with opening / closing balance). Built from the same sources as the Admin
// Live snapshot (utils/adminLive.js) so the numbers always match. Read-only.
const PDFDocument = require('pdfkit');
const { Op, fn, col } = require('sequelize');
const {
  Employee, Attendance, LeaveRequest, Voucher, FundRequisitionPayment, FlatSaleInstallmentPayment,
} = require('../models/associations');
const { moneyBetween, expensesFor, OUT_TYPES } = require('./adminLive');
const { bdNumber } = require('./moneyReceiptPdf');
const { pdfToBuffer } = require('./mailer');
const T = require('./dhakaTime');

const WEEKLY_OFF_DAYS = [5]; // Friday (same as utils/adminLive.js)
const num = (v) => Number(v) || 0;
const round2 = (n) => Math.round(n * 100) / 100;
const tk = (v) => `Tk ${bdNumber(v)}`;
const hrs = (min) => `${Math.floor((min || 0) / 60)}h ${String((min || 0) % 60).padStart(2, '0')}m`;
const fmtD = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: T.TIMEZONE, day: '2-digit', month: 'short', year: 'numeric' });

// ?from=&to= -> a valid, ordered range (default: this month to date). Max `maxDays`.
function parseRange(query = {}, maxDays = 366) {
  const today = T.todayStr();
  let from = T.isDateStr(query.from) ? query.from : `${today.slice(0, 7)}-01`;
  let to = T.isDateStr(query.to) ? query.to : today;
  if (from > to) [from, to] = [to, from];
  const days = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;
  if (days > maxDays) {
    const err = new Error(`Please pick at most ${maxDays} days.`);
    err.status = 400;
    throw err;
  }
  return { from, to, days };
}

/* ------------------------------ cash book ------------------------------ */
// Everything before `from`: receipts minus payments (same sources and rules as moneyBetween).
async function openingBalance(from) {
  const { start } = T.dayBounds(from);
  const vouchers = await Voucher.findAll({
    where: { date: { [Op.lt]: start }, type: ['Receipt', ...OUT_TYPES], status: { [Op.ne]: 'rejected' } },
    attributes: ['type', [fn('SUM', col('amount')), 'total']],
    group: ['type'],
    raw: true,
  }).catch(() => []);
  let bal = 0;
  vouchers.forEach((v) => { bal += v.type === 'Receipt' ? num(v.total) : -num(v.total); });
  const fund = await FundRequisitionPayment.sum('amount', { where: { date: { [Op.lt]: from } } }).catch(() => 0);
  const inst = await FlatSaleInstallmentPayment.sum('amount', { where: { date: { [Op.lt]: start } } }).catch(() => 0);
  return round2(bal - num(fund) + num(inst));
}

async function buildCashBook(query) {
  const { from, to } = parseRange(query, 366);
  const start = T.dayBounds(from).start;
  const end = T.dayBounds(to).end;
  const [opening, m] = await Promise.all([openingBalance(from), moneyBetween(start, end, from, to, true)]);
  const rows = (m.rows || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date) || String(a.key).localeCompare(String(b.key)));
  let balance = opening;
  const entries = rows.map((r) => {
    const cashIn = r.direction === 'in' ? r.amount : 0;
    const cashOut = r.direction === 'out' ? r.amount : 0;
    balance = round2(balance + cashIn - cashOut);
    return {
      key: r.key,
      date: r.date,
      particulars: r.description || r.label,
      head: r.label,
      reference: r.reference || '',
      method: r.method || '',
      by: r.by || '',
      cashIn: round2(cashIn),
      cashOut: round2(cashOut),
      balance,
    };
  });
  return {
    from, to, generatedAt: new Date(), timezone: T.TIMEZONE,
    opening,
    totalIn: m.in,
    totalOut: m.out,
    closing: round2(opening + m.in - m.out),
    byHead: m.byType,
    entries,
  };
}

/* ------------------------------ office report ------------------------------ */
async function buildOfficeReport(query) {
  const { from, to } = parseRange(query, 93);
  const today = T.todayStr();
  const lastDay = to > today ? today : to;
  const start = T.dayBounds(from).start;
  const end = T.dayBounds(to).end;
  const officeStart = T.hhmmToMinutes(process.env.OFFICE_START_TIME, 10 * 60);
  const grace = Number(process.env.LATE_GRACE_MINUTES ?? 15);

  const dates = [];
  for (let d = from; d <= lastDay; d = T.addDays(d, 1)) dates.push(d);
  const workDays = dates.filter((d) => !WEEKLY_OFF_DAYS.includes(new Date(`${d}T00:00:00Z`).getUTCDay()));

  const [employees, records, leaves, expenses, money] = await Promise.all([
    Employee.findAll({ where: { status: 'Active' }, attributes: ['id', 'code', 'name', 'designation', 'department'], order: [['name', 'ASC']] }).catch(() => []),
    Attendance.findAll({ where: { date: { [Op.gte]: from, [Op.lte]: to } } }).catch(() => []),
    LeaveRequest.findAll({ where: { status: 'Approved', fromDate: { [Op.lte]: to }, toDate: { [Op.gte]: from } }, attributes: ['employeeId', 'fromDate', 'toDate'] }).catch(() => []),
    expensesFor(start, end),
    moneyBetween(start, end, from, to, false),
  ]);

  const recs = new Map(); // "empId|date" -> [records]
  records.forEach((r) => {
    const k = `${r.employeeId}|${String(r.date).slice(0, 10)}`;
    if (!recs.has(k)) recs.set(k, []);
    recs.get(k).push(r);
  });
  const onLeave = (empId, d) => leaves.some((l) => l.employeeId === empId && String(l.fromDate) <= d && String(l.toDate) >= d);

  const rows = employees.map((e) => {
    const r = { employeeId: e.id, code: e.code, name: e.name, designation: e.designation, department: e.department, present: 0, absent: 0, leave: 0, late: 0, missingCheckout: 0, workedMinutes: 0 };
    dates.forEach((d) => {
      const list = recs.get(`${e.id}|${d}`) || [];
      const checkIn = list.map((x) => x.checkInAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
      const checkOut = list.map((x) => x.checkOutAt).filter(Boolean).sort((a, b) => b - a)[0] || null;
      const marked = list[0]?.status || null;
      const off = WEEKLY_OFF_DAYS.includes(new Date(`${d}T00:00:00Z`).getUTCDay());
      if (checkIn || marked === 'Present') {
        r.present += 1;
        if (checkIn && T.minutesOfDay(checkIn) > officeStart + grace) r.late += 1;
        if (checkIn && checkOut) r.workedMinutes += Math.max(0, Math.round((new Date(checkOut) - new Date(checkIn)) / 60000));
        else if (checkIn && d === today) r.workedMinutes += Math.max(0, Math.round((Date.now() - new Date(checkIn)) / 60000));
        else if (checkIn && !checkOut) r.missingCheckout += 1;
      } else if (marked === 'Leave' || onLeave(e.id, d)) r.leave += 1;
      else if (marked === 'Holiday' || off) { /* day off */ } else r.absent += 1;
    });
    r.attendanceRate = workDays.length ? Math.round((r.present / workDays.length) * 100) : 0;
    r.avgMinutes = r.present ? Math.round(r.workedMinutes / r.present) : 0;
    return r;
  });

  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const totalWorked = sum('workedMinutes');
  return {
    from, to, generatedAt: new Date(), timezone: T.TIMEZONE,
    days: dates.length,
    workDays: workDays.length,
    attendance: {
      rows,
      summary: {
        employees: rows.length,
        presentDays: sum('present'),
        absentDays: sum('absent'),
        leaveDays: sum('leave'),
        lateDays: sum('late'),
        missingCheckout: sum('missingCheckout'),
        totalWorkedMinutes: totalWorked,
        avgPerPresentDay: sum('present') ? Math.round(totalWorked / sum('present')) : 0,
        attendanceRate: rows.length && workDays.length ? Math.round((sum('present') / (rows.length * workDays.length)) * 100) : 0,
      },
    },
    expenses: {
      total: expenses.total, approved: expenses.approved, pending: expenses.pending, rejected: expenses.rejected,
      count: expenses.count, byCategory: expenses.byCategory,
    },
    money: { in: money.in, out: money.out, net: money.net, byType: money.byType },
  };
}

/* ------------------------------ PDF ------------------------------ */
// A4 portrait, 515pt wide content (margin 40). Same look as the daily report PDF.
function pdfKit(title, subtitle, reportNo, body) {
  return pdfToBuffer((stream) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    doc.pipe(stream);
    const FOREST = '#0f3d33';
    doc.fontSize(9).fillColor(FOREST).font('Helvetica-Bold').text('TRIKON | HOLDINGS ERP', { characterSpacing: 2 });
    doc.moveDown(0.3).fontSize(16).text(title);
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(subtitle);
    doc.fontSize(8).fillColor('#64748b')
      .text(`Report no. ${reportNo}   ·   Generated ${new Date().toLocaleString('en-GB', { timeZone: T.TIMEZONE })} (Asia/Dhaka)`);
    doc.moveDown(0.6);
    const h = {
      doc,
      section(t) { if (doc.y > 740) doc.addPage(); doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(FOREST).text(t, 40); doc.moveDown(0.2); },
      // cols: values, widths, aligns ('l'|'r'); opts: { head, bold, shade }
      row(cols, widths, aligns = [], opts = {}) {
        doc.font(opts.head || opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        const heights = cols.map((c, i) => doc.heightOfString(String(c ?? ''), { width: widths[i] - 8 }));
        const rh = Math.max(...heights) + 6;
        if (doc.y + rh > 790) doc.addPage();
        const y0 = doc.y;
        const total = widths.reduce((s, w) => s + w, 0);
        if (opts.head) doc.rect(40, y0, total, rh).fill(FOREST);
        else if (opts.shade) doc.rect(40, y0, total, rh).fill('#eef5f2');
        doc.fillColor(opts.head ? '#ffffff' : '#0f172a');
        let x = 40;
        cols.forEach((c, i) => {
          doc.text(String(c ?? ''), x + 4, y0 + 3, { width: widths[i] - 8, align: aligns[i] === 'r' ? 'right' : 'left' });
          x += widths[i];
        });
        if (!opts.head) doc.moveTo(40, y0 + rh).lineTo(40 + total, y0 + rh).lineWidth(0.4).strokeColor('#e2e8f0').stroke();
        doc.x = 40;
        doc.y = y0 + rh;
      },
      kv(pairs) { pairs.forEach(([k, v]) => h.row([k, v], [170, 345], ['l', 'l'])); },
    };
    body(h);
    if (doc.y > 720) doc.addPage();
    doc.moveDown(3).font('Helvetica').fontSize(8).fillColor('#64748b');
    const y = doc.y;
    ['Prepared by', 'Checked by', 'Approved by'].forEach((l, i) => {
      const x = 40 + i * 180;
      doc.moveTo(x, y).lineTo(x + 140, y).lineWidth(0.5).strokeColor('#94a3b8').stroke();
      doc.text(l, x, y + 4, { width: 140, align: 'center' });
    });
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(range.start + i);
      doc.fontSize(7).fillColor('#94a3b8').text(`Page ${i + 1} of ${range.count}`, 40, 812, { width: 515, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

const period = (from, to) => (from === to ? T.fmtDateLong(from) : `${T.fmtDateLong(from)}  to  ${T.fmtDateLong(to)}`);
const noDash = (d) => d.replace(/-/g, '');

function cashBookPdf(cb) {
  return pdfKit('Cash Book', `Period: ${period(cb.from, cb.to)}`, `CB-${noDash(cb.from)}-${noDash(cb.to)}`, (h) => {
    h.section('Summary');
    h.kv([
      ['Opening balance', tk(cb.opening)],
      ['Total cash in (debit)', tk(cb.totalIn)],
      ['Total cash out (credit)', tk(cb.totalOut)],
      ['Closing balance', tk(cb.closing)],
    ]);
    h.section('Ledger');
    const W = [58, 168, 74, 70, 70, 75];
    const A = ['l', 'l', 'l', 'r', 'r', 'r'];
    h.row(['Date', 'Particulars', 'Ref', 'Cash in', 'Cash out', 'Balance'], W, A, { head: true });
    h.row([fmtD(`${cb.from}T12:00:00Z`), 'Opening balance (brought forward)', '', '', '', bdNumber(cb.opening)], W, A, { shade: true, bold: true });
    cb.entries.forEach((e) => h.row([
      fmtD(e.date), `${e.particulars}${e.head ? `\n${e.head}${e.method ? ` · ${e.method}` : ''}` : ''}`, e.reference,
      e.cashIn ? bdNumber(e.cashIn) : '', e.cashOut ? bdNumber(e.cashOut) : '', bdNumber(e.balance),
    ], W, A));
    h.row(['', 'Total', '', bdNumber(cb.totalIn), bdNumber(cb.totalOut), ''], W, A, { shade: true, bold: true });
    h.row([fmtD(`${cb.to}T12:00:00Z`), 'Closing balance (carried forward)', '', '', '', bdNumber(cb.closing)], W, A, { shade: true, bold: true });
    if (cb.byHead.length) {
      h.section('By head');
      const W2 = [215, 60, 120, 120];
      h.row(['Head', 'Entries', 'Cash in', 'Cash out'], W2, ['l', 'r', 'r', 'r'], { head: true });
      cb.byHead.forEach((b) => h.row([b.label, String(b.count), b.direction === 'in' ? bdNumber(b.amount) : '', b.direction === 'out' ? bdNumber(b.amount) : ''], W2, ['l', 'r', 'r', 'r']));
    }
  });
}

function officeReportPdf(r) {
  const a = r.attendance.summary;
  return pdfKit('Office Report', `Period: ${period(r.from, r.to)}  ·  ${r.workDays} working day(s)`, `OR-${noDash(r.from)}-${noDash(r.to)}`, (h) => {
    h.section('Summary');
    h.kv([
      ['Employees', String(a.employees)],
      ['Attendance rate', `${a.attendanceRate}%  (present ${a.presentDays}, absent ${a.absentDays}, leave ${a.leaveDays}, late ${a.lateDays} day(s))`],
      ['Working hours', `Total ${hrs(a.totalWorkedMinutes)}, average ${hrs(a.avgPerPresentDay)} per present day`],
      ['Expenses', `${tk(r.expenses.total)} (${r.expenses.count} entries; approved ${tk(r.expenses.approved)}, pending ${tk(r.expenses.pending)})`],
      ['Money in (income)', tk(r.money.in)],
      ['Money out', tk(r.money.out)],
      ['Net', tk(r.money.net)],
    ]);
    h.section('Attendance by employee');
    const W = [150, 52, 52, 48, 45, 78, 90];
    const A = ['l', 'r', 'r', 'r', 'r', 'r', 'r'];
    h.row(['Employee', 'Present', 'Absent', 'Leave', 'Late', 'Rate', 'Hours'], W, A, { head: true });
    r.attendance.rows.forEach((e) => h.row([`${e.name}${e.designation ? `\n${e.designation}` : ''}`, e.present, e.absent, e.leave, e.late, `${e.attendanceRate}%`, hrs(e.workedMinutes)], W, A));
    h.row(['Total', a.presentDays, a.absentDays, a.leaveDays, a.lateDays, `${a.attendanceRate}%`, hrs(a.totalWorkedMinutes)], W, A, { shade: true, bold: true });
    h.section('Expenses by category');
    const W2 = [395, 120];
    h.row(['Category', 'Amount'], W2, ['l', 'r'], { head: true });
    if (!r.expenses.byCategory.length) h.row(['No expenses in this period', ''], W2, ['l', 'r']);
    r.expenses.byCategory.forEach((c) => h.row([c.category, tk(c.amount)], W2, ['l', 'r']));
    h.row(['Total', tk(r.expenses.total)], W2, ['l', 'r'], { shade: true, bold: true });
    h.section('Money in / out');
    const W3 = [255, 60, 100, 100];
    h.row(['Head', 'Entries', 'In', 'Out'], W3, ['l', 'r', 'r', 'r'], { head: true });
    r.money.byType.forEach((b) => h.row([b.label, b.count, b.direction === 'in' ? tk(b.amount) : '', b.direction === 'out' ? tk(b.amount) : ''], W3, ['l', 'r', 'r', 'r']));
    h.row(['Total', '', tk(r.money.in), tk(r.money.out)], W3, ['l', 'r', 'r', 'r'], { shade: true, bold: true });
    h.row(['Net (in - out)', '', '', tk(r.money.net)], W3, ['l', 'r', 'r', 'r'], { shade: true, bold: true });
  });
}

module.exports = { parseRange, buildCashBook, buildOfficeReport, cashBookPdf, officeReportPdf };
