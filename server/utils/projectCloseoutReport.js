// Full project closeout report. Totals come from projectFinancials,
// projectOverview and projectCosting so they match Project 360 and Project P&L.
const PDFDocument = require('pdfkit');
const { Op } = require('sequelize');
const { projectFinancials } = require('./projectFinancials');
const { projectOverview } = require('./projectOverview');
const { projectCosting } = require('./projectCosting');
const { projectSettlement } = require('./projectSettlement');
const { pdfToBuffer } = require('./mailer');
const { bdNumber } = require('./moneyReceiptPdf');

const load = (name) => {
  try { return require(`../models/${name}`); } catch { return null; }
};
const Voucher = load('Voucher');
const BankAccount = load('BankAccount');

const PETROL = '#0d5965';
const INK = '#151A22';
const MUTED = '#5F6979';
const LINE = '#E2E5EA';
const BAND = '#F6F7F9';

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(num(v) * 100) / 100;
const tk = (v) => `Tk ${bdNumber(v)}`;
const ymd = (v) => {
  if (!v) return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  }
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
};
const fmtDate = (v) => {
  const s = ymd(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return v ? String(v) : '—';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

function periodLabel(range) {
  if (!range?.from && !range?.to) return 'Whole project';
  return `${range.from ? fmtDate(range.from) : 'Start'} – ${range.to ? fmtDate(range.to) : 'Today'}`;
}

function landAmountFromCosting(costing) {
  return round2((costing?.lines || [])
    .filter((l) => /land purchase/i.test(`${l.item || ''} ${l.subcategory || ''} ${l.source || ''}`))
    .reduce((s, l) => s + num(l.amount), 0));
}

function collectionsByMonth(transactions) {
  const map = {};
  (transactions || []).forEach((t) => {
    if (t.kind !== 'revenue') return;
    const key = ymd(t.date).slice(0, 7);
    if (!key) return;
    map[key] = map[key] || { month: key, billed: 0, collected: 0 };
    map[key].billed += num(t.amount);
    map[key].collected += num(t.settled);
  });
  return Object.keys(map).sort().map((month) => {
    const [y, m] = month.split('-').map(Number);
    const label = new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    return { month, label, billed: round2(map[month].billed), collected: round2(map[month].collected) };
  });
}

async function bankMovements(projectId, range) {
  if (!Voucher) return [];
  const where = { projectId, status: { [Op.ne]: 'rejected' } };
  const rows = await Voucher.findAll({ where, order: [['date', 'ASC'], ['id', 'ASC']], raw: true }).catch(() => []);
  const from = range?.from ? new Date(range.from) : null;
  const to = range?.to ? new Date(`${String(range.to).slice(0, 10)}T23:59:59`) : null;
  const filtered = rows.filter((v) => {
    if (!v.bankId && !/payment|receipt/i.test(v.type || '')) return false;
    const d = v.date ? new Date(v.date) : null;
    if (from && d && d < from) return false;
    if (to && d && d > to) return false;
    return true;
  });
  const bankIds = [...new Set(filtered.map((v) => v.bankId).filter(Boolean))];
  const banks = bankIds.length && BankAccount
    ? await BankAccount.findAll({ where: { id: { [Op.in]: bankIds } }, raw: true })
    : [];
  const names = Object.fromEntries(banks.map((b) => [b.id, b.name]));
  return filtered.map((v) => ({
    date: ymd(v.date),
    voucherNo: v.voucherNo || '',
    type: v.type || '',
    account: names[v.bankId] || '',
    narration: v.narration || v.reference || '',
    amount: num(v.amount),
    direction: /receipt/i.test(v.type) ? 'In' : 'Out',
  }));
}

async function buildCloseoutReport(id, query = {}) {
  const [fin, overview, costing] = await Promise.all([
    projectFinancials(id, query),
    projectOverview(id, query),
    projectCosting(id, query),
  ]);
  if (!fin) return null;
  const settlement = await projectSettlement(id, {});
  const land = landAmountFromCosting(costing);
  const other = round2(Math.max(0, num(fin.cost?.other) - land));
  const costRows = [
    { key: 'land', label: 'Land', amount: land },
    { key: 'material', label: 'Material', amount: num(fin.cost?.material) },
    { key: 'contractor', label: 'Contractor & services', amount: num(fin.cost?.contractor) },
    { key: 'labour', label: 'Labour', amount: num(fin.cost?.labour) },
    { key: 'site', label: 'Field cash', amount: num(fin.cost?.site) },
    { key: 'other', label: 'Other expenses', amount: other },
  ];
  const costTotal = round2(costRows.reduce((s, r) => s + r.amount, 0));
  const generatedAt = new Date();
  const roi = num(fin.cost?.total) > 0 ? round2((num(fin.profit) / num(fin.cost.total)) * 100) : null;

  const materials = (costing?.docs || []).filter((d) => d.category === 'material');
  const contractors = (costing?.docs || []).filter((d) => d.category === 'contractor');
  const expenses = (costing?.lines || [])
    .filter((d) => d.category === 'other' || d.category === 'site' || d.category === 'labour')
    .map((d) => ({
      date: d.date,
      ref: d.ref,
      title: d.item || d.subcategory || d.source,
      party: d.party,
      total: d.amount,
    }));

  return {
    company: 'Trikon Holdings',
    generatedAt: generatedAt.toISOString(),
    generatedLabel: generatedAt.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }),
    period: periodLabel(fin.range?.from || fin.range?.to ? fin.range : query),
    range: fin.range,
    project: {
      ...fin.project,
      closedAt: settlement.project.closedAt,
      workFinishedAt: fin.project.workFinishedAt || settlement.project.workFinishedAt || null,
      sellingFinishedAt: fin.project.sellingFinishedAt || settlement.project.sellingFinishedAt || null,
    },
    summary: {
      totalCost: num(fin.cost?.total),
      revenue: num(fin.revenue?.total),
      collected: num(fin.revenue?.collected),
      outstanding: num(fin.revenue?.due),
      grossProfit: num(fin.profit),
      netProfit: num(fin.profit),
      margin: fin.margin,
      roi,
      realisedProfit: fin.dealResult?.profitAmount ?? null,
      realisedLoss: fin.dealResult?.lossAmount ?? null,
      outcome: fin.dealResult?.outcome || null,
    },
    costing: {
      rows: costRows,
      total: costTotal,
      pnlTotal: num(fin.cost?.total),
    },
    materials,
    contractors,
    expenses,
    units: overview?.unitsList || [],
    sales: overview?.sales?.rows || [],
    collectionsByMonth: collectionsByMonth(fin.transactions),
    investors: settlement.investors,
    investorTotals: settlement.totals,
    pnl: {
      funds: fin.funds,
      cost: fin.cost,
      revenue: fin.revenue,
      profit: fin.profit,
      margin: fin.margin,
    },
    bankMovements: await bankMovements(fin.project.id, {
      from: query.from || null,
      to: query.to || null,
    }),
    matches: {
      overviewCost: num(overview?.cost?.total),
      overviewRevenue: num(overview?.revenue?.total),
      overviewCollected: num(overview?.revenue?.collected),
      overviewProfit: num(overview?.profit),
    },
  };
}

function drawHeader(doc, report, pageLabel) {
  const width = doc.page.width;
  doc.rect(0, 0, width, 72).fill(PETROL);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff')
    .text('TRIKON HOLDINGS', 40, 22, { lineBreak: false });
  doc.font('Helvetica').fontSize(8).fillColor('#D3ECEF')
    .text('Project closeout report', 40, 40, { lineBreak: false });
  doc.font('Helvetica').fontSize(8).fillColor('#ffffff')
    .text(pageLabel || report.project.name, 40, 22, { width: width - 80, align: 'right' });
  doc.y = 88;
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - 48) {
    doc.addPage();
    drawHeader(doc, doc._report, doc._report.project.name);
  }
}

function sectionTitle(doc, title) {
  ensureSpace(doc, 28);
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(PETROL).text(title, 40);
  doc.moveTo(40, doc.y + 2).lineTo(doc.page.width - 40, doc.y + 2).lineWidth(0.6).strokeColor(LINE).stroke();
  doc.moveDown(0.45);
}

function kvTable(doc, pairs) {
  pairs.forEach(([k, v], i) => {
    ensureSpace(doc, 18);
    const y = doc.y;
    if (i % 2 === 0) doc.rect(40, y - 2, doc.page.width - 80, 16).fill(BAND);
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(k, 46, y, { width: 220, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(String(v ?? '—'), 270, y, {
      width: doc.page.width - 320, align: 'right', lineBreak: false,
    });
    doc.y = y + 16;
  });
}

function table(doc, headers, rows, widths, aligns) {
  const drawRow = (cols, head) => {
    doc.font(head ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
    const heights = cols.map((c, i) => doc.heightOfString(String(c ?? ''), { width: widths[i] - 6 }));
    const rh = Math.max(14, ...heights) + 5;
    ensureSpace(doc, rh + 2);
    const y = doc.y;
    const total = widths.reduce((s, w) => s + w, 0);
    if (head) doc.rect(40, y, total, rh).fill(PETROL);
    doc.fillColor(head ? '#ffffff' : INK);
    let x = 40;
    cols.forEach((c, i) => {
      doc.text(String(c ?? ''), x + 3, y + 3, {
        width: widths[i] - 6,
        align: aligns[i] === 'r' ? 'right' : 'left',
      });
      x += widths[i];
    });
    if (!head) doc.moveTo(40, y + rh).lineTo(40 + total, y + rh).lineWidth(0.4).strokeColor(LINE).stroke();
    doc.y = y + rh;
  };
  drawRow(headers, true);
  if (!rows.length) {
    ensureSpace(doc, 18);
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('None recorded.', 40, doc.y + 4);
    doc.moveDown(0.8);
    return;
  }
  rows.forEach((r) => drawRow(r, false));
  doc.moveDown(0.4);
}

function renderPdf(report, stream) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
  doc._report = report;
  doc.pipe(stream);

  // Cover
  doc.rect(0, 0, doc.page.width, doc.page.height).fill('#ffffff');
  doc.rect(0, 0, 12, doc.page.height).fill(PETROL);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(PETROL).text('TRIKON HOLDINGS', 48, 72);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Project closeout report', 48, 90);
  doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(report.project.name || 'Project', 48, 140, { width: 480 });
  doc.font('Helvetica').fontSize(10).fillColor(MUTED)
    .text([report.project.code, report.project.location, report.project.category].filter(Boolean).join('  ·  '), 48, 172);
  const cover = [
    ['Status', report.project.status || '—'],
    ['Start', fmtDate(report.project.startDate)],
    ['End', fmtDate(report.project.endDate)],
    ['Work finished', report.project.workFinishedAt ? fmtDate(report.project.workFinishedAt) : '—'],
    ['Selling finished', report.project.sellingFinishedAt ? fmtDate(report.project.sellingFinishedAt) : '—'],
    ['Closed', report.project.closedAt ? fmtDate(report.project.closedAt) : '—'],
    ['Period', report.period],
    ['Generated', `${report.generatedLabel} (Asia/Dhaka)`],
  ];
  let y = 220;
  cover.forEach(([k, v]) => {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(k, 48, y);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(String(v), 180, y);
    y += 20;
  });
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Figures match Project 360 and Project P&L for the selected period.', 48, 720, { width: 480 });

  doc.addPage();
  drawHeader(doc, report, 'Executive summary');

  sectionTitle(doc, 'Executive summary');
  kvTable(doc, [
    ['Total cost', tk(report.summary.totalCost)],
    ['Revenue / sale value', tk(report.summary.revenue)],
    ['Collected', tk(report.summary.collected)],
    ['Outstanding dues', tk(report.summary.outstanding)],
    ['Gross profit / loss', tk(report.summary.grossProfit)],
    ['Net profit / loss', tk(report.summary.netProfit)],
    ['Margin', report.summary.margin == null ? '—' : `${report.summary.margin}%`],
    ['ROI (net profit ÷ total cost)', report.summary.roi == null ? '—' : `${report.summary.roi}%`],
  ]);

  sectionTitle(doc, 'Costing breakdown');
  table(
    doc,
    ['Category', 'Amount'],
    [
      ...report.costing.rows.map((r) => [r.label, tk(r.amount)]),
      ['Total cost', tk(report.costing.pnlTotal)],
    ],
    [360, 155],
    ['l', 'r'],
  );

  sectionTitle(doc, 'Materials purchased');
  table(
    doc,
    ['Date', 'Reference', 'Supplier / note', 'Amount'],
    report.materials.map((d) => [fmtDate(d.date), d.ref || '', d.party || d.title || '', tk(d.total)]),
    [70, 90, 235, 120],
    ['l', 'l', 'l', 'r'],
  );

  sectionTitle(doc, 'Contractor bills and work');
  table(
    doc,
    ['Date', 'Reference', 'Contractor', 'Amount'],
    report.contractors.map((d) => [fmtDate(d.date), d.ref || '', d.party || d.title || '', tk(d.total)]),
    [70, 90, 235, 120],
    ['l', 'l', 'l', 'r'],
  );

  sectionTitle(doc, 'Labour, field cash and other expenses');
  table(
    doc,
    ['Date', 'Reference', 'Head', 'Amount'],
    report.expenses.map((d) => [fmtDate(d.date), d.ref || '', d.title || d.party || '', tk(d.total)]),
    [70, 90, 235, 120],
    ['l', 'l', 'l', 'r'],
  );

  sectionTitle(doc, 'Units and sales');
  table(
    doc,
    ['Sale', 'Buyer', 'Price', 'Paid', 'Due', 'Status'],
    report.sales.map((s) => [s.code || '', s.customer || '—', tk(s.total), tk(s.paid), tk(s.due), s.status || '']),
    [78, 118, 88, 82, 78, 71],
    ['l', 'l', 'r', 'r', 'r', 'l'],
  );

  sectionTitle(doc, 'Collections by month');
  table(
    doc,
    ['Month', 'Billed', 'Collected'],
    report.collectionsByMonth.map((r) => [r.label, tk(r.billed), tk(r.collected)]),
    [200, 157, 158],
    ['l', 'r', 'r'],
  );

  ensureSpace(doc, 80);
  sectionTitle(doc, 'Investors');
  table(
    doc,
    ['Investor', 'Principal', 'Share', 'Profit', 'Paid out', 'Balance', 'Status'],
    report.investors.map((r) => [
      r.investorName,
      tk(r.principal),
      `${r.sharePercent || 0}%`,
      tk(r.profitShare),
      tk(r.alreadyPaid),
      tk(r.payableNow),
      r.settlementStatus,
    ]),
    [100, 75, 45, 75, 75, 75, 70],
    ['l', 'r', 'r', 'r', 'r', 'r', 'l'],
  );

  sectionTitle(doc, 'Profit and loss statement');
  kvTable(doc, [
    ['Investor capital received', tk(report.pnl.funds?.investors)],
    ['Investor payouts', tk(report.pnl.funds?.payouts)],
    ['Share money', tk(report.pnl.funds?.shares)],
    ['Material', tk(report.pnl.cost?.material)],
    ['Contractor & services', tk(report.pnl.cost?.contractor)],
    ['Labour', tk(report.pnl.cost?.labour)],
    ['Field cash', tk(report.pnl.cost?.site)],
    ['Other expenses', tk(report.pnl.cost?.other)],
    ['Total cost', tk(report.pnl.cost?.total)],
    ['Sale value', tk(report.pnl.revenue?.total)],
    ['Collected', tk(report.pnl.revenue?.collected)],
    ['Net profit / loss', tk(report.pnl.profit)],
  ]);

  sectionTitle(doc, 'Bank and cash movements');
  table(
    doc,
    ['Date', 'Voucher', 'Account', 'In / Out', 'Amount'],
    report.bankMovements.map((r) => [fmtDate(r.date), r.voucherNo, r.account || '—', r.direction, tk(r.amount)]),
    [70, 90, 175, 60, 120],
    ['l', 'l', 'l', 'l', 'r'],
  );

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const fy = doc.page.height - 32;
    doc.moveTo(40, fy).lineTo(doc.page.width - 40, fy).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
      .text(`Trikon Holdings  ·  ${report.project.name}  ·  Page ${i + 1} of ${range.count}`, 40, fy + 8, {
        width: doc.page.width - 80, align: 'left', lineBreak: false,
      });
  }

  doc.end();
}

async function closeoutPdfBuffer(id, query) {
  const report = await buildCloseoutReport(id, query);
  if (!report) return null;
  const buffer = await pdfToBuffer((stream) => renderPdf(report, stream));
  return { report, buffer };
}

function closeoutWorkbook(report) {
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };

  add('Cover', [
    ['Company', report.company],
    ['Project', report.project.name],
    ['Code', report.project.code || ''],
    ['Location', report.project.location || ''],
    ['Type', report.project.category || ''],
    ['Status', report.project.status || ''],
    ['Start', report.project.startDate || ''],
    ['End', report.project.endDate || ''],
    ['Work finished', ymd(report.project.workFinishedAt)],
    ['Selling finished', ymd(report.project.sellingFinishedAt)],
    ['Closed', ymd(report.project.closedAt)],
    ['Period', report.period],
    ['Generated', report.generatedLabel],
  ]);
  add('Summary', [
    ['Total cost', report.summary.totalCost],
    ['Revenue / sale value', report.summary.revenue],
    ['Collected', report.summary.collected],
    ['Outstanding dues', report.summary.outstanding],
    ['Gross profit / loss', report.summary.grossProfit],
    ['Net profit / loss', report.summary.netProfit],
    ['Margin %', report.summary.margin],
    ['ROI %', report.summary.roi],
  ]);
  add('Costing', [
    ['Category', 'Amount'],
    ...report.costing.rows.map((r) => [r.label, r.amount]),
    ['Total cost', report.costing.pnlTotal],
  ]);
  add('Materials', [
    ['Date', 'Reference', 'Party', 'Amount'],
    ...report.materials.map((d) => [ymd(d.date), d.ref, d.party || d.title, d.total]),
  ]);
  add('Contractors', [
    ['Date', 'Reference', 'Party', 'Amount'],
    ...report.contractors.map((d) => [ymd(d.date), d.ref, d.party || d.title, d.total]),
  ]);
  add('Expenses', [
    ['Date', 'Reference', 'Head', 'Amount'],
    ...report.expenses.map((d) => [ymd(d.date), d.ref, d.title || d.party, d.total]),
  ]);
  add('Sales', [
    ['Sale', 'Buyer', 'Price', 'Paid', 'Due', 'Status'],
    ...report.sales.map((s) => [s.code, s.customer, s.total, s.paid, s.due, s.status]),
  ]);
  add('Collections', [
    ['Month', 'Billed', 'Collected'],
    ...report.collectionsByMonth.map((r) => [r.label, r.billed, r.collected]),
  ]);
  add('Investors', [
    ['Investor', 'Principal', 'Share %', 'Profit share', 'Paid out', 'Balance', 'Status'],
    ...report.investors.map((r) => [r.investorName, r.principal, r.sharePercent, r.profitShare, r.alreadyPaid, r.payableNow, r.settlementStatus]),
  ]);
  add('Profit and loss', [
    ['Total cost', report.pnl.cost?.total],
    ['Sale value', report.pnl.revenue?.total],
    ['Collected', report.pnl.revenue?.collected],
    ['Net profit / loss', report.pnl.profit],
    ['Margin %', report.pnl.margin],
  ]);
  add('Bank cash', [
    ['Date', 'Voucher', 'Type', 'Account', 'Direction', 'Amount', 'Narration'],
    ...report.bankMovements.map((r) => [r.date, r.voucherNo, r.type, r.account, r.direction, r.amount, r.narration]),
  ]);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

async function closeoutXlsxBuffer(id, query) {
  const report = await buildCloseoutReport(id, query);
  if (!report) return null;
  return { report, buffer: closeoutWorkbook(report) };
}

module.exports = {
  buildCloseoutReport,
  closeoutPdfBuffer,
  closeoutXlsxBuffer,
  collectionsByMonth,
  landAmountFromCosting,
};
