// server/utils/dailyReport.js
//
// End-of-day report for the admin: attendance, working hours, expenses,
// money in / out and pending approvals. Built from the same snapshot as the
// Admin Live Control Center, then delivered by email (SMTP_*), WhatsApp
// (WhatsApp Cloud API) and an app push. Each channel is skipped quietly
// when it is not set up; one failing channel never stops the others.
const PDFDocument = require('pdfkit');
const { Op } = require('sequelize');
const { buildSnapshot } = require('./adminLive');
const { bdNumber } = require('./moneyReceiptPdf');
const { isMailConfigured, sendMail, pdfToBuffer } = require('./mailer');
const { sendWhatsAppReport, isWhatsAppConfigured } = require('./whatsapp');
const { pushToAdmins } = require('./push');
const { claimJob, finishJob } = require('./jobLock');
const T = require('./dhakaTime');

const tk = (v) => `Tk ${bdNumber(v)}`;
const hrs = (min) => `${Math.floor((min || 0) / 60)}h ${String((min || 0) % 60).padStart(2, '0')}m`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function buildText(s) {
  const a = s.attendance.summary;
  const m = s.money;
  const e = s.expenses;
  const p = s.approvals || { count: 0, byType: [] };
  const lines = [];
  lines.push(`*Trikon ERP - Daily Report*`);
  lines.push(T.fmtDateLong(s.date));
  lines.push('');
  lines.push('*Attendance*');
  lines.push(`Present: ${a.present}/${a.totalEmployees}  |  Absent: ${a.absent}  |  Leave: ${a.leave}  |  Late: ${a.late}`);
  lines.push(`Total work: ${hrs(a.totalWorkedMinutes)}  |  Avg: ${hrs(a.avgWorkedMinutes)}`);
  if (a.working) lines.push(`Still checked in: ${a.working}`);
  if (a.missingCheckout) lines.push(`Missing check-out: ${a.missingCheckout}`);
  const absent = s.attendance.rows.filter((r) => r.status === 'Absent').map((r) => r.name);
  if (absent.length) lines.push(`Absent: ${absent.slice(0, 15).join(', ')}${absent.length > 15 ? ` +${absent.length - 15} more` : ''}`);
  const late = s.attendance.rows.filter((r) => r.late).map((r) => `${r.name} (${T.fmtTime(r.checkInAt)})`);
  if (late.length) lines.push(`Late: ${late.slice(0, 10).join(', ')}${late.length > 10 ? ` +${late.length - 10} more` : ''}`);
  lines.push('');
  lines.push('*Expenses today*');
  lines.push(`${tk(e.total)} (${e.count} entries) | Approved ${tk(e.approved)} | Pending ${tk(e.pending)}`);
  e.byCategory.slice(0, 5).forEach((c) => lines.push(`- ${c.category}: ${tk(c.amount)}`));
  lines.push('');
  lines.push('*Money today*');
  lines.push(`In: ${tk(m.today.in)}  |  Out: ${tk(m.today.out)}  |  Net: ${tk(m.today.net)}`);
  lines.push(`*This month* (from ${m.month.from})`);
  lines.push(`In: ${tk(m.month.in)}  |  Out: ${tk(m.month.out)}  |  Net: ${tk(m.month.net)}`);
  lines.push('');
  lines.push(`*Pending approvals: ${p.countExcludingPayroll ?? p.count}*${p.urgent ? ` (${p.urgent} urgent)` : ''}`);
  p.byType.filter((t) => t.requestType !== 'PaySlip').slice(0, 8).forEach((t) => lines.push(`- ${t.label}: ${t.count}${t.amount ? ` (${tk(t.amount)})` : ''}`));
  lines.push('');
  lines.push(`Open live view: ${(process.env.APP_URL || 'https://erp.mwm247.com').replace(/\/+$/, '')}/admin/live`);
  return lines.join('\n');
}

function summaryLine(s) {
  const a = s.attendance.summary;
  const p = s.approvals || {};
  return `Present ${a.present}/${a.totalEmployees}, absent ${a.absent}, late ${a.late}; work ${hrs(a.totalWorkedMinutes)}; `
    + `expenses ${tk(s.expenses.total)}; money in ${tk(s.money.today.in)}, out ${tk(s.money.today.out)}, net ${tk(s.money.today.net)}; `
    + `pending approvals ${p.countExcludingPayroll ?? p.count ?? 0}`;
}

function buildHtml(s) {
  const a = s.attendance.summary;
  const m = s.money;
  const e = s.expenses;
  const p = s.approvals || { byType: [], items: [] };
  const card = (label, value, sub = '') => `<td style="padding:10px 12px;background:#fff;border:1px solid #e5e7eb;border-radius:10px">
    <div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.04em">${esc(label)}</div>
    <div style="font-size:18px;font-weight:700;color:#0f3d33;margin-top:2px">${esc(value)}</div>
    <div style="font-size:11px;color:#64748b">${esc(sub)}</div></td>`;
  const th = (t, right) => `<th style="text-align:${right ? 'right' : 'left'};padding:6px 8px;background:#0f3d33;color:#fff;font-size:12px">${esc(t)}</th>`;
  const td = (t, right) => `<td style="text-align:${right ? 'right' : 'left'};padding:6px 8px;border-bottom:1px solid #eef0ea;font-size:12px">${esc(t)}</td>`;
  const att = s.attendance.rows.map((r) => `<tr>${td(r.name)}${td(r.status + (r.late ? ' (late)' : ''))}${td(T.fmtTime(r.checkInAt) || '-')}${td(T.fmtTime(r.checkOutAt) || '-')}${td(r.workedMinutes ? hrs(r.workedMinutes) : '-', true)}</tr>`).join('');
  const exp = e.rows.slice(0, 40).map((r) => `<tr>${td(r.reference)}${td(r.title)}${td(r.category)}${td(r.status)}${td(tk(r.amount), true)}</tr>`).join('');
  const appr = p.items.filter((i) => i.requestType !== 'PaySlip').slice(0, 30).map((i) => `<tr>${td(i.typeLabel)}${td(i.title)}${td(i.requestedBy)}${td(i.amount ? tk(i.amount) : '-', true)}</tr>`).join('');
  return `<div style="font-family:Segoe UI,Arial,sans-serif;background:#f6f5f0;padding:20px;color:#0f172a">
  <div style="max-width:760px;margin:0 auto">
  <div style="font-size:12px;letter-spacing:.2em;color:#0f3d33;font-weight:700">TRIKON | HOLDINGS ERP</div>
  <h2 style="margin:6px 0 2px;color:#0f3d33">Daily report - ${esc(T.fmtDateLong(s.date))}</h2>
  <div style="font-size:12px;color:#64748b;margin-bottom:14px">Generated ${esc(new Date().toLocaleString('en-GB', { timeZone: T.TIMEZONE }))} (Asia/Dhaka)</div>
  <table cellspacing="8" style="width:100%;margin:-8px"><tr>
    ${card('Present', `${a.present}/${a.totalEmployees}`, `Absent ${a.absent} · Leave ${a.leave} · Late ${a.late}`)}
    ${card('Work hours', hrs(a.totalWorkedMinutes), `Avg ${hrs(a.avgWorkedMinutes)}`)}
    ${card('Expenses', tk(e.total), `${e.count} entries`)}
  </tr><tr>
    ${card('Money in (today)', tk(m.today.in), `Month ${tk(m.month.in)}`)}
    ${card('Money out (today)', tk(m.today.out), `Month ${tk(m.month.out)}`)}
    ${card('Net (today)', tk(m.today.net), `Month ${tk(m.month.net)}`)}
  </tr></table>
  <h3 style="color:#0f3d33;margin:18px 0 6px">Pending approvals (${p.countExcludingPayroll ?? 0})</h3>
  ${appr ? `<table style="width:100%;border-collapse:collapse;background:#fff">${'<tr>' + th('Type') + th('Request') + th('By') + th('Amount', true) + '</tr>'}${appr}</table>` : '<div style="font-size:12px;color:#64748b">Nothing waiting.</div>'}
  <h3 style="color:#0f3d33;margin:18px 0 6px">Attendance</h3>
  <table style="width:100%;border-collapse:collapse;background:#fff">${'<tr>' + th('Employee') + th('Status') + th('In') + th('Out') + th('Worked', true) + '</tr>'}${att}</table>
  <h3 style="color:#0f3d33;margin:18px 0 6px">Expenses</h3>
  ${exp ? `<table style="width:100%;border-collapse:collapse;background:#fff">${'<tr>' + th('Ref') + th('Title') + th('Category') + th('Status') + th('Amount', true) + '</tr>'}${exp}</table>` : '<div style="font-size:12px;color:#64748b">No expenses recorded.</div>'}
  </div></div>`;
}

function buildPdf(s) {
  return pdfToBuffer((stream) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    doc.pipe(stream);
    const FOREST = '#0f3d33';
    const a = s.attendance.summary;
    const p = s.approvals || { items: [], byType: [] };
    doc.fontSize(9).fillColor(FOREST).font('Helvetica-Bold').text('TRIKON | HOLDINGS ERP', { characterSpacing: 2 });
    doc.moveDown(0.3).fontSize(16).text(`Daily report - ${T.fmtDateLong(s.date)}`);
    doc.font('Helvetica').fontSize(8).fillColor('#64748b')
      .text(`Generated ${new Date().toLocaleString('en-GB', { timeZone: T.TIMEZONE })} (Asia/Dhaka)`);
    doc.moveDown(0.8);
    const section = (title) => { doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(FOREST).text(title); doc.font('Helvetica').fontSize(9).fillColor('#0f172a'); };
    const row = (cols, widths, bold) => {
      const y = doc.y;
      if (y > 780) doc.addPage();
      const y0 = doc.y;
      let x = 40;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
      let maxH = 0;
      cols.forEach((c, i) => {
        const h = doc.heightOfString(String(c ?? ''), { width: widths[i] - 6 });
        doc.text(String(c ?? ''), x, y0, { width: widths[i] - 6, align: i === cols.length - 1 && /Tk|h /.test(String(c)) ? 'right' : 'left' });
        x += widths[i];
        maxH = Math.max(maxH, h);
      });
      doc.x = 40;
      doc.y = y0 + maxH + 4;
    };
    section('Summary');
    [
      ['Attendance', `Present ${a.present}/${a.totalEmployees}, absent ${a.absent}, leave ${a.leave}, late ${a.late}`],
      ['Working hours', `Total ${hrs(a.totalWorkedMinutes)}, average ${hrs(a.avgWorkedMinutes)}`],
      ['Expenses today', `${tk(s.expenses.total)} (${s.expenses.count} entries; approved ${tk(s.expenses.approved)}, pending ${tk(s.expenses.pending)})`],
      ['Money today', `In ${tk(s.money.today.in)}, out ${tk(s.money.today.out)}, net ${tk(s.money.today.net)}`],
      ['Money this month', `In ${tk(s.money.month.in)}, out ${tk(s.money.month.out)}, net ${tk(s.money.month.net)}`],
      ['Pending approvals', String(p.countExcludingPayroll ?? 0)],
    ].forEach((r) => row(r, [130, 385]));
    section('Pending approvals');
    row(['Type', 'Request', 'Requested by', 'Amount'], [110, 215, 110, 80], true);
    p.items.filter((i) => i.requestType !== 'PaySlip').slice(0, 40).forEach((i) => row([i.typeLabel, i.title, i.requestedBy, i.amount ? tk(i.amount) : '-'], [110, 215, 110, 80]));
    section('Attendance');
    row(['Employee', 'Status', 'Check in', 'Check out', 'Worked'], [170, 95, 80, 80, 90], true);
    s.attendance.rows.forEach((r) => row([r.name, r.status + (r.late ? ' (late)' : ''), T.fmtTime(r.checkInAt) || '-', T.fmtTime(r.checkOutAt) || '-', r.workedMinutes ? hrs(r.workedMinutes) : '-'], [170, 95, 80, 80, 90]));
    section('Expenses');
    row(['Ref', 'Title', 'Category', 'Status', 'Amount'], [80, 170, 110, 65, 90], true);
    s.expenses.rows.slice(0, 60).forEach((r) => row([r.reference, r.title, r.category, r.status, tk(r.amount)], [80, 170, 110, 65, 90]));
    doc.moveDown(2).fontSize(8).fillColor('#64748b').text('Prepared by: Trikon ERP (automatic)        Checked by: ____________        Approved by: ____________');
    doc.end();
  });
}

async function adminEmails() {
  const list = String(process.env.DAILY_REPORT_EMAILS || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (list.length) return list;
  const { User } = require('../models/associations');
  const admins = await User.findAll({ where: { role: { [Op.in]: ['superadmin', 'admin'] }, isActive: { [Op.not]: false } }, attributes: ['email'] });
  return admins.map((u) => u.email).filter((x) => /@/.test(x || ''));
}

async function buildDailyReport(dateStr) {
  const snapshot = await buildSnapshot(dateStr, { withMoneyRows: false });
  return {
    snapshot,
    subject: `Trikon ERP daily report - ${T.fmtDateLong(snapshot.date)}`,
    text: buildText(snapshot),
    summaryLine: summaryLine(snapshot),
    html: buildHtml(snapshot),
  };
}

// Sends the report on every configured channel. Returns a per-channel result.
async function deliverDailyReport(dateStr, { channels = ['email', 'whatsapp', 'push'] } = {}) {
  const report = await buildDailyReport(dateStr);
  const { snapshot } = report;
  const result = { date: snapshot.date, email: 'skipped', whatsapp: 'skipped', push: 'skipped' };
  let pdf = null;
  const pdfName = `trikon-daily-report-${snapshot.date}.pdf`;
  try {
    pdf = await buildPdf(snapshot);
  } catch (err) {
    console.error('Daily report PDF failed:', err.message);
  }
  if (channels.includes('email')) {
    try {
      if (!isMailConfigured()) result.email = 'skipped (SMTP not set up)';
      else {
        const to = await adminEmails();
        if (!to.length) result.email = 'skipped (no admin email)';
        else {
          await sendMail({
            to: to.join(','), subject: report.subject, text: report.text.replace(/\*/g, ''), html: report.html,
            attachments: pdf ? [{ filename: pdfName, content: pdf }] : [],
          });
          result.email = `sent to ${to.length} address(es)`;
        }
      }
    } catch (err) {
      result.email = `failed: ${err.message}`;
    }
  }
  if (channels.includes('whatsapp')) {
    if (!isWhatsAppConfigured()) result.whatsapp = 'skipped (WhatsApp not set up)';
    else {
      const r = await sendWhatsAppReport({ text: report.text, summaryLine: report.summaryLine, dateLabel: T.fmtDateLong(snapshot.date), pdf, pdfName });
      result.whatsapp = r;
    }
  }
  if (channels.includes('push')) {
    const r = await pushToAdmins({ type: 'DailyReport', title: `Daily report · ${snapshot.date}`, body: report.summaryLine, data: { date: snapshot.date } });
    result.push = r;
  }
  return result;
}

// Scheduled / cron run: once per date (job_runs lock). force=true re-sends.
async function runDailyReport({ date, trigger = 'schedule', force = false } = {}) {
  const runKey = T.isDateStr(date) ? date : T.todayStr();
  const lock = await claimJob('daily-report', runKey, trigger, { force });
  if (!lock) return { skipped: `already sent for ${runKey}` };
  try {
    const result = await deliverDailyReport(runKey);
    await finishJob(lock, 'done', result);
    return result;
  } catch (err) {
    await finishJob(lock, 'failed', { error: err.message });
    throw err;
  }
}

module.exports = { buildDailyReport, deliverDailyReport, runDailyReport, buildPdf };
