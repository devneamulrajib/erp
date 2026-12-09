// server/utils/officeSupplyPdf.js
//
// A4 office-supply request slip (pdfkit), same forest / lime / cream header
// as the payslip in payrollPdf.js. Helvetica draws the English chrome.
// Noto Sans Bengali draws any Bangla in names, item names, and notes:
// Helvetica has no Bengali glyphs, and Noto's Latin letters do not survive
// pdfkit's font subsetter, so each string is painted in script runs.
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { pdfToBuffer } = require('./mailer');

const FOREST = '#0f3d33';
const FOREST_200 = '#a9cfc0';
const LIME = '#d9f99d';
const CREAM = '#f6f5f0';
const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e7e5e4';
const RULE = '#94a3b8';
const TZ = 'Asia/Dhaka';
const W = 595.28;
const H = 841.89;
const LEFT = 40;
const CONTENT_W = 515;
const BOTTOM = H - 48;

const PILLS = {
  Pending: { bg: '#fef3c7', fg: '#b45309', text: 'PENDING' },
  Approved: { bg: '#e0f2fe', fg: '#0369a1', text: 'APPROVED' },
  Delivered: { bg: '#dcfce7', fg: '#047857', text: 'DELIVERED' },
  Rejected: { bg: '#ffe4e6', fg: '#be123c', text: 'REJECTED' },
  Cancelled: { bg: '#f5f5f4', fg: '#57534e', text: 'CANCELLED' },
};

const fontFile = (name) => {
  const file = path.join(__dirname, '../assets/fonts', name);
  if (!fs.existsSync(file)) {
    throw Object.assign(new Error('Office supply PDF font is missing.'), { status: 500, expose: true });
  }
  return file;
};

// Bengali block, plus danda (।) and joiners so punctuation stays on the Bangla font.
const isBangla = (ch) => {
  const code = ch.codePointAt(0);
  return (code >= 0x0980 && code <= 0x09FF) || code === 0x0964 || code === 0x0965 || code === 0x200C || code === 0x200D;
};

function latinSafe(value) {
  return String(value ?? '')
    .replace(/৳/g, 'Tk')
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x0A\x0D\x20-\x7E]/g, '');
}

function runsOf(text) {
  const runs = [];
  let buf = '';
  let bn = null;
  for (const ch of String(text ?? '')) {
    const next = isBangla(ch);
    if (bn === null) {
      bn = next;
      buf = ch;
      continue;
    }
    if (next === bn) buf += ch;
    else {
      runs.push({ bn, text: buf });
      buf = ch;
      bn = next;
    }
  }
  if (buf) runs.push({ bn, text: buf });
  return runs;
}

function fontOf(bn, bold) {
  if (bn) return bold ? 'Noto-Bold' : 'Noto';
  return bold ? 'Helvetica-Bold' : 'Helvetica';
}

function tokenize(text) {
  const words = [];
  runsOf(text).forEach((run) => {
    const parts = (run.bn ? run.text : latinSafe(run.text)).split(/(\s+)/);
    parts.forEach((part) => {
      if (!part) return;
      words.push({ text: part, bn: run.bn, space: /^\s+$/.test(part) });
    });
  });
  return words;
}

function wrapMixed(doc, text, width, size, bold) {
  const lines = [];
  String(text ?? '').split('\n').forEach((para) => {
    const words = tokenize(para);
    let line = [];
    let used = 0;
    words.forEach((word) => {
      doc.font(fontOf(word.bn, bold)).fontSize(size);
      const wordWidth = doc.widthOfString(word.text);
      if (!word.space && used + wordWidth > width && line.length) {
        lines.push(line);
        line = [];
        used = 0;
      }
      if (word.space && line.length === 0) return;
      line.push({ ...word, w: wordWidth });
      used += wordWidth;
    });
    lines.push(line);
  });
  return lines.length ? lines : [[]];
}

function drawLines(doc, lines, x, y, size, bold, color, lineHeight) {
  const step = lineHeight || size * 1.35;
  lines.forEach((line) => {
    let cx = x;
    line.forEach((word) => {
      doc.font(fontOf(word.bn, bold)).fontSize(size).fillColor(color);
      doc.text(word.text, cx, y, { lineBreak: false });
      cx += word.w;
    });
    y += step;
  });
  return y;
}

function drawMixed(doc, text, x, y, width, opts = {}) {
  const size = opts.size || 10;
  const lines = wrapMixed(doc, text, width, size, !!opts.bold);
  const shown = opts.maxLines ? lines.slice(0, opts.maxLines) : lines;
  return drawLines(doc, shown, x, y, size, !!opts.bold, opts.color || INK, opts.lineHeight);
}

function fmtDate(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day, 6)).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ,
    });
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return latinSafe(value);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
}

function fmtDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fmtDate(value);
  return date.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ,
  });
}

function dhakaNow() {
  return new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ,
  });
}

function itemsOf(request) {
  if (Array.isArray(request.items)) return request.items;
  try {
    const parsed = JSON.parse(request.items || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function plainEmployee(employee) {
  if (!employee) return {};
  if (typeof employee.toJSON === 'function') return employee.toJSON();
  return employee;
}

function slipNo(id) {
  return `OS-${String(id).padStart(4, '0')}`;
}

function drawBand(doc, { label, title, meta }) {
  doc.rect(0, 0, W, 96).fill(FOREST);
  doc.rect(0, 96, W, 3).fill(LIME);
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#ffffff').text('TRIKON', LEFT, 30, { lineBreak: false });
  const wordmark = doc.widthOfString('TRIKON');
  doc.font('Helvetica').fontSize(10).fillColor(LIME).text('|  HOLDINGS ERP', LEFT + wordmark + 8, 39, { lineBreak: false });
  doc.fontSize(8.5).fillColor(FOREST_200).text('Trikon Holdings  |  Dhaka, Bangladesh', LEFT, 60, { lineBreak: false });

  const rx = W - LEFT - 280;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(LIME)
    .text(label, rx, 26, { width: 280, align: 'right', lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#ffffff')
    .text(title, rx, 40, { width: 280, align: 'right', lineBreak: false });
  if (meta) {
    doc.font('Helvetica').fontSize(8.5).fillColor(FOREST_200)
      .text(meta, rx, 64, { width: 280, align: 'right', lineBreak: false });
  }
}

function drawPill(doc, status, right, top) {
  const pill = PILLS[status] || PILLS.Cancelled;
  doc.font('Helvetica-Bold').fontSize(8);
  const width = Math.max(72, doc.widthOfString(pill.text) + 20);
  doc.roundedRect(right - width, top, width, 18, 9).fill(pill.bg);
  doc.fillColor(pill.fg).text(pill.text, right - width, top + 5, { width, align: 'center', lineBreak: false });
}

function ensure(doc, y, needed) {
  if (y + needed <= BOTTOM) return y;
  doc.addPage();
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Office supply request, continued', LEFT, 32, { lineBreak: false });
  return 50;
}

function drawEmployeeCard(doc, request, ref, y) {
  const emp = plainEmployee(request.employee);
  const pad = 16;
  const inner = CONTENT_W - pad * 2;
  const colW = (inner - 20) / 2;
  const fields = [
    ['Employee ID', emp.code || '-'],
    ['Department', emp.department || '-'],
    ['Designation', emp.designation || '-'],
    ['Slip no.', ref],
    ['Requested', fmtDateTime(request.createdAt) || '-'],
    ['Needed by', request.neededBy ? fmtDate(request.neededBy) : 'Not set'],
  ];
  const nameLines = wrapMixed(doc, emp.name || '-', inner - 120, 15, true).slice(0, 2);
  const rowHeights = [];
  for (let i = 0; i < fields.length; i += 2) {
    const leftH = wrapMixed(doc, fields[i][1], colW, 10, true).length * 14;
    const rightH = wrapMixed(doc, fields[i + 1][1], colW, 10, true).length * 14;
    rowHeights.push(12 + Math.max(leftH, rightH) + 6);
  }
  const cardH = pad + nameLines.length * 18 + 14 + rowHeights.reduce((sum, h) => sum + h, 0) + 6;
  doc.roundedRect(LEFT, y, CONTENT_W, cardH, 10).fill(CREAM);
  drawPill(doc, request.status, LEFT + CONTENT_W - pad, y + pad);

  let cy = drawLines(doc, nameLines, LEFT + pad, y + pad, 15, true, INK, 18);
  cy += 8;
  doc.moveTo(LEFT + pad, cy).lineTo(LEFT + CONTENT_W - pad, cy).lineWidth(0.6).strokeColor('#e4e1d8').stroke();
  cy += 8;

  for (let i = 0; i < fields.length; i += 2) {
    const rowH = rowHeights[i / 2];
    [0, 1].forEach((side) => {
      const field = fields[i + side];
      const x = LEFT + pad + side * (colW + 20);
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(field[0].toUpperCase(), x, cy, { lineBreak: false });
      drawMixed(doc, field[1], x, cy + 11, colW, { size: 10, bold: true, color: INK, lineHeight: 14 });
    });
    cy += rowH;
  }
  return y + cardH;
}

function drawItems(doc, items, y) {
  y = ensure(doc, y, 70);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FOREST).text('ITEMS', LEFT, y, { lineBreak: false });
  y += 16;

  const cols = [
    { title: '#', w: 32, align: 'center' },
    { title: 'Item', w: 223, align: 'left' },
    { title: 'Unit', w: 70, align: 'center' },
    { title: 'Requested', w: 90, align: 'center' },
    { title: 'Issued qty', w: 100, align: 'center' },
  ];
  const headH = 22;

  const drawHead = (top) => {
    doc.rect(LEFT, top, CONTENT_W, headH).fill(FOREST);
    let x = LEFT;
    cols.forEach((col) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(LIME)
        .text(col.title.toUpperCase(), x, top + 7, { width: col.w, align: col.align, lineBreak: false });
      x += col.w;
    });
    return top + headH;
  };

  y = drawHead(y);
  const body = items.length ? items : [{ name: 'No items on this request', qty: '', unit: '', empty: true }];
  body.forEach((item, index) => {
    const name = item.empty ? item.name : String(item.name || '-');
    const nameLines = wrapMixed(doc, name, cols[1].w - 16, 10, false);
    const rowH = Math.max(28, nameLines.length * 14 + 12);
    if (y + rowH > BOTTOM) {
      doc.addPage();
      y = 50;
      y = drawHead(y);
    }
    if (index % 2 === 0) doc.rect(LEFT, y, CONTENT_W, rowH).fill('#fbfaf6');
    doc.moveTo(LEFT, y + rowH).lineTo(LEFT + CONTENT_W, y + rowH).lineWidth(0.4).strokeColor(LINE).stroke();

    let x = LEFT;
    const qty = item.empty ? '' : String(item.qty ?? '');
    const unit = item.empty ? '' : String(item.unit || 'pcs');
    const cells = [item.empty ? '' : String(index + 1), null, unit, qty, null];
    cols.forEach((col, ci) => {
      if (ci === 1) {
        drawLines(doc, nameLines, x + 8, y + 7, 10, false, INK, 14);
      } else if (ci === 2 && unit && isBangla(unit)) {
        drawMixed(doc, unit, x + 6, y + 8, col.w - 12, { size: 10, color: INK, lineHeight: 13, maxLines: 2 });
      } else if (ci === 4 && !item.empty) {
        doc.moveTo(x + 14, y + rowH - 9).lineTo(x + col.w - 14, y + rowH - 9).lineWidth(0.6).strokeColor(RULE).stroke();
      } else if (cells[ci]) {
        doc.font('Helvetica').fontSize(10).fillColor(INK)
          .text(latinSafe(cells[ci]), x, y + 8, { width: col.w, align: col.align, lineBreak: false });
      }
      x += col.w;
    });
    y += rowH;
  });

  y += 6;
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Issued qty is written by hand when the items are handed over.', LEFT, y, { width: CONTENT_W });
  return doc.y + 12;
}

function drawNote(doc, request, y) {
  const note = String(request.note || '').trim();
  const text = note || 'No note from the employee.';
  const lines = wrapMixed(doc, text, CONTENT_W - 28, 10, false);
  const boxH = 28 + lines.length * 14;
  y = ensure(doc, y, boxH + 20);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FOREST).text('REASON / NOTE', LEFT, y, { lineBreak: false });
  y += 14;
  doc.roundedRect(LEFT, y, CONTENT_W, boxH, 8).fill(note ? CREAM : '#fafaf9');
  drawLines(doc, lines, LEFT + 14, y + 12, 10, false, note ? INK : MUTED, 14);
  return y + boxH + 16;
}

function recordRows(request) {
  const rows = [['Status', request.status || '-']];
  if (request.reviewedBy || request.reviewedAt) {
    const label = {
      Approved: 'Approved by',
      Rejected: 'Rejected by',
      Delivered: 'Delivered by',
    }[request.status] || 'Updated by';
    const when = request.reviewedAt ? fmtDateTime(request.reviewedAt) : '';
    rows.push([label, [request.reviewedBy, when].filter(Boolean).join('  |  ') || '-']);
  } else if (request.status === 'Cancelled') {
    rows.push(['Cancelled', 'Cancelled by the employee']);
  } else {
    rows.push(['Approval', 'Waiting for approval']);
  }
  if (request.deliveredAt && request.status === 'Delivered') {
    const reviewed = request.reviewedAt ? new Date(request.reviewedAt).getTime() : 0;
    const delivered = new Date(request.deliveredAt).getTime();
    if (!reviewed || Math.abs(delivered - reviewed) > 60000) {
      rows.push(['Handed over', fmtDateTime(request.deliveredAt)]);
    }
  }
  if (String(request.adminNote || '').trim()) rows.push(['Note to employee', String(request.adminNote).trim()]);
  return rows;
}

function drawRecord(doc, request, y) {
  const rows = recordRows(request);
  const heights = rows.map(([, value]) => Math.max(18, wrapMixed(doc, value, 360, 10, false).length * 14));
  const blockH = 16 + heights.reduce((sum, h) => sum + h + 4, 0);
  y = ensure(doc, y, blockH + 8);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(FOREST).text('STATUS', LEFT, y, { lineBreak: false });
  y += 16;
  rows.forEach(([label, value], index) => {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, LEFT, y, { width: 130, lineBreak: false });
    const next = drawMixed(doc, value, LEFT + 140, y, 375, { size: 10, color: INK, lineHeight: 14 });
    y = Math.max(next, y + heights[index]) + 4;
  });
  return y + 8;
}

function drawSignatures(doc, request, y) {
  const emp = plainEmployee(request.employee);
  const blocks = [
    { title: 'Requested by (employee)', name: emp.name || '', recorded: fmtDate(request.createdAt) },
    {
      title: 'Approved by',
      name: request.status === 'Approved' ? (request.reviewedBy || '') : '',
      recorded: request.status === 'Approved' ? fmtDate(request.reviewedAt) : '',
    },
    {
      title: 'Issued by',
      name: request.status === 'Delivered' ? (request.reviewedBy || '') : '',
      recorded: request.status === 'Delivered' ? fmtDate(request.deliveredAt || request.reviewedAt) : '',
    },
    { title: 'Received by', name: '', recorded: '' },
  ];
  const blockH = 92;
  const sigH = 16 + blockH * 2;
  y = ensure(doc, y, sigH);
  if (y + sigH < BOTTOM - 40 && y < 560) y = Math.min(560, BOTTOM - sigH);

  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text('Sign on the lines below. The date line is for the day it is signed.', LEFT, y, { width: CONTENT_W });
  y += 18;

  const colW = 246;
  blocks.forEach((block, index) => {
    const x = LEFT + (index % 2) * (colW + 23);
    const top = y + Math.floor(index / 2) * blockH;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(FOREST)
      .text(block.title.toUpperCase(), x, top, { width: colW - 12, lineBreak: false });
    if (block.name) {
      const lines = wrapMixed(doc, block.name, colW - 16, 10, true).slice(0, 2);
      drawLines(doc, lines, x, top + 14, 10, true, INK, 13);
    }
    const lineY = top + 44;
    doc.moveTo(x, lineY).lineTo(x + colW - 28, lineY).lineWidth(0.8).strokeColor(RULE).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Signature', x, lineY + 4, { lineBreak: false });
    doc.text('Date: ____________________', x, lineY + 16, { lineBreak: false });
    if (block.recorded) {
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
        .text(`On record: ${block.recorded}`, x, lineY + 28, { width: colW - 12, lineBreak: false });
    }
  });
  return y + blockH * 2;
}

function drawFooter(doc, ref) {
  const range = doc.bufferedPageRange();
  const generated = `Generated by TRIKON ERP on ${dhakaNow()} (Asia/Dhaka)`;
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const y = H - 32;
    doc.moveTo(LEFT, y).lineTo(W - LEFT, y).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
      .text(`${ref}  |  For signature on paper`, LEFT, y + 8, { width: CONTENT_W / 2, lineBreak: false });
    const pages = range.count > 1 ? `   Page ${i - range.start + 1} of ${range.count}` : '';
    doc.text(`${generated}${pages}`, W / 2, y + 8, { width: (W - 80) / 2, align: 'right', lineBreak: false });
  }
}

function render(request, stream, regularFont, boldFont) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 48, left: 40, right: 40 },
    bufferPages: true,
  });
  doc.pipe(stream);
  doc.registerFont('Noto', regularFont);
  doc.registerFont('Noto-Bold', boldFont);

  const ref = slipNo(request.id);
  doc.info.Title = `Office supply request ${ref}`;
  doc.info.Author = 'Trikon Holdings ERP';

  drawBand(doc, { label: 'OFFICE SUPPLIES', title: 'Request slip', meta: `No. ${ref}` });
  let y = drawEmployeeCard(doc, request, ref, 114) + 18;
  y = drawItems(doc, itemsOf(request), y);
  y = drawNote(doc, request, y);
  y = drawRecord(doc, request, y);
  drawSignatures(doc, request, y);
  drawFooter(doc, ref);
  doc.end();
}

function buildOfficeSupplyPdf(request) {
  const regularFont = fontFile('NotoSansBengali-Regular.ttf');
  const boldFont = fontFile('NotoSansBengali-Bold.ttf');
  return pdfToBuffer((stream) => render(request, stream, regularFont, boldFont));
}

module.exports = { buildOfficeSupplyPdf, slipNo };
