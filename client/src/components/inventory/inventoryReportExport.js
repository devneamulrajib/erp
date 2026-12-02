// Shared PDF / Excel / CSV builders for Inventory reports.
// Browser and Node both use these. Do not import React here.

export const FOREST = [15, 61, 51];
export const CREAM = [246, 245, 240];
export const LIME = [217, 249, 157];
export const INK = [28, 25, 23];
export const RULE = [214, 211, 209];
export const COMPANY = 'TRIKON HOLDINGS';
export const COMPANY_SUB = 'Trikon Real Estate & Developments  ·  Inventory Department';

export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function dhakaISODate(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
}

export function formatDhaka(date = new Date()) {
  const d = date.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const t = date.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${d}, ${t} (Asia/Dhaka)`;
}

export function parseDate(val) {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(val) {
  const d = parseDate(val);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatBdt(v, { symbol = true } = {}) {
  const n = num(v);
  const formatted = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const body = symbol ? `\u09F3${formatted}` : formatted;
  return n < 0 ? `-${body}` : body;
}

export function formatQty(v) {
  const n = num(v);
  if (Number.isInteger(n)) return n.toLocaleString('en-IN');
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

export function periodLabel(from, to) {
  if (!from && !to) return `As at ${formatDate(dhakaISODate())}`;
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `From ${formatDate(from)}`;
  return `Up to ${formatDate(to)}`;
}

export function reportNo(code, date = new Date()) {
  return `INV-${code}-${dhakaISODate(date).replace(/-/g, '')}`;
}

export function reportFileName(title, ext, date = new Date()) {
  const slug = String(title || 'Report')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9-]/g, '');
  return `${slug}_${dhakaISODate(date)}.${ext}`;
}

export function cellText(col, row) {
  const raw = row?.[col.key];
  if (raw == null || raw === '') return '';
  if (col.type === 'money') return formatBdt(raw);
  if (col.type === 'qty') return formatQty(raw);
  if (col.type === 'date') return formatDate(raw);
  return String(raw);
}

function visibleColumns(columns) {
  return (columns || []).filter((c) => c && c.key && !c.hidden);
}

export function csvFromSpec(spec) {
  const cols = visibleColumns(spec.columns);
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    COMPANY,
    spec.title || '',
    `Period: ${spec.period || ''}`,
    `Generated: ${spec.generatedAt || ''}`,
    `Report No.: ${spec.reportNo || ''}`,
    `Filters: ${spec.filters || 'None'}`,
    'All amounts are in Bangladeshi Taka (BDT)',
    '',
  ];
  (spec.summary || []).forEach((s) => {
    lines.push(`${esc(s.label)},${esc(s.value)}`);
  });
  lines.push('');
  const sections = spec.sections?.length
    ? spec.sections
    : [{ title: '', rows: [], subtotal: null }];
  sections.forEach((sec) => {
    if (sec.title) lines.push(esc(sec.title));
    lines.push(cols.map((c) => esc(c.header)).join(','));
    (sec.rows || []).forEach((row) => {
      lines.push(cols.map((c) => {
        const raw = row?.[c.key];
        if (c.type === 'money' || c.type === 'qty') return esc(raw == null || raw === '' ? '' : num(raw));
        if (c.type === 'date') return esc(formatDate(raw));
        return esc(raw);
      }).join(','));
    });
    if (sec.subtotal) {
      lines.push(cols.map((c, i) => {
        if (c.key in sec.subtotal) return esc(num(sec.subtotal[c.key]));
        return i === 0 ? 'Subtotal' : '';
      }).join(','));
    }
    lines.push('');
  });
  if (spec.grandTotal) {
    lines.push(cols.map((c, i) => {
      if (c.key in spec.grandTotal) return esc(num(spec.grandTotal[c.key]));
      return i === 0 ? (spec.grandTotal.label || 'Grand Total') : '';
    }).join(','));
  }
  return `\uFEFF${lines.join('\n')}`;
}

export function workbookFromSpec(spec, XLSX) {
  const cols = visibleColumns(spec.columns);
  const aoa = [
    [COMPANY],
    [spec.title || ''],
    [`Period: ${spec.period || ''}`],
    [`Generated: ${spec.generatedAt || ''}`],
    [`Report No.: ${spec.reportNo || ''}`],
    [`Filters: ${spec.filters || 'None'}`],
    ['All amounts are in Bangladeshi Taka (BDT)'],
    [],
  ];
  (spec.summary || []).forEach((s) => aoa.push([s.label, s.value]));
  aoa.push([]);

  const moneyKeys = new Set(cols.filter((c) => c.type === 'money').map((c) => c.key));
  const qtyKeys = new Set(cols.filter((c) => c.type === 'qty').map((c) => c.key));
  const numberRows = [];

  function pushValueRow(values, firstLabel) {
    const r = cols.map((c, i) => {
      if (c.key in values) return num(values[c.key]);
      return i === 0 ? firstLabel : '';
    });
    aoa.push(r);
    numberRows.push({ r: aoa.length - 1, kind: 'money-or-qty' });
  }

  (spec.sections?.length ? spec.sections : []).forEach((sec) => {
    if (sec.title) aoa.push([sec.title]);
    aoa.push(cols.map((c) => c.header));
    (sec.rows || []).forEach((row) => {
      const r = cols.map((c) => {
        const raw = row?.[c.key];
        if (raw == null || raw === '') return '';
        if (c.type === 'money' || c.type === 'qty') return num(raw);
        if (c.type === 'date') return formatDate(raw);
        return raw;
      });
      aoa.push(r);
      numberRows.push({ r: aoa.length - 1, kind: 'data' });
    });
    if (sec.subtotal) pushValueRow(sec.subtotal, 'Subtotal');
    aoa.push([]);
  });
  if (spec.grandTotal) pushValueRow(spec.grandTotal, spec.grandTotal.label || 'Grand Total');

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const lastCol = Math.max(cols.length - 1, 1);
  ws['!merges'] = [0, 1, 2, 3, 4, 5, 6].map((r) => ({ s: { r, c: 0 }, e: { r, c: lastCol } }));
  ws['!cols'] = cols.map((c) => ({ wch: c.xlsxWidth || (c.type === 'money' ? 14 : c.type === 'qty' ? 12 : 22) }));

  const moneyFmt = '#,##,##0.00';
  const qtyFmt = '#,##,##0.00';
  Object.keys(ws).forEach((addr) => {
    if (addr[0] === '!') return;
    const cell = ws[addr];
    const m = addr.match(/^([A-Z]+)(\d+)$/);
    if (!m) return;
    const colIdx = XLSX.utils.decode_col(m[1]);
    const col = cols[colIdx];
    if (!col || typeof cell.v !== 'number') return;
    if (col.type === 'money') cell.z = moneyFmt;
    if (col.type === 'qty') cell.z = qtyFmt;
  });
  // Summary values in column B may be text already; leave as-is.

  void moneyKeys;
  void qtyKeys;
  void numberRows;

  const wb = XLSX.utils.book_new();
  const sheetName = (spec.sheetName || 'Report').slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return wb;
}

function drawHeader(doc, spec, logoDataUrl, pageWidth, isFirst) {
  const margin = 14;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, 8, 16, 16);
    } catch {
      // Logo is optional; the wordmark still prints.
    }
  }
  const left = logoDataUrl ? margin + 19 : margin;
  doc.setTextColor(...FOREST);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isFirst ? 13 : 10);
  doc.text(spec.company || COMPANY, left, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(80);
  doc.text(spec.companySub || COMPANY_SUB, left, 18);
  doc.setDrawColor(...FOREST);
  doc.setLineWidth(0.8);
  doc.line(margin, 27, pageWidth - margin, 27);
  doc.setDrawColor(...LIME);
  doc.setLineWidth(1.4);
  doc.line(margin, 28.6, pageWidth - margin, 28.6);

  doc.setTextColor(...FOREST);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isFirst ? 12 : 9);
  doc.text(String(spec.title || '').toUpperCase(), margin, 35);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(60);
  const meta = [
    `Period: ${spec.period || '—'}`,
    `Generated: ${spec.generatedAt || '—'}`,
    `Report No.: ${spec.reportNo || '—'}`,
  ];
  doc.text(meta.join('    '), margin, 40.5);
  if (spec.filters) {
    const f = `Filters: ${spec.filters}`;
    const wrapped = doc.splitTextToSize(f, pageWidth - margin * 2);
    doc.text(wrapped.slice(0, 2), margin, 45);
  }
  return 50;
}

function drawFooter(doc, spec, pageWidth, pageHeight, page, total) {
  const margin = 14;
  doc.setDrawColor(...FOREST);
  doc.setLineWidth(0.35);
  doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90);
  doc.text(`${COMPANY}  ·  Inventory report  ·  Confidential`, margin, pageHeight - 9);
  doc.text(`Page ${page} of ${total}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
}

function drawSignatures(doc, y, pageWidth) {
  const margin = 14;
  const w = (pageWidth - margin * 2 - 16) / 3;
  const labels = ['Prepared by', 'Checked by', 'Approved by'];
  const roles = ['Inventory Officer', 'Accounts', 'Management'];
  labels.forEach((label, i) => {
    const x = margin + i * (w + 8);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.3);
    doc.line(x, y + 14, x + w, y + 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...FOREST);
    doc.text(label, x, y + 18.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100);
    doc.text(roles[i], x, y + 22.5);
  });
  return y + 26;
}

function drawSummary(doc, summary, y, pageWidth) {
  if (!summary?.length) return y;
  const margin = 14;
  const gap = 3;
  const w = (pageWidth - margin * 2 - gap * (summary.length - 1)) / summary.length;
  summary.forEach((s, i) => {
    const x = margin + i * (w + gap);
    doc.setFillColor(...CREAM);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, w, 14, 1, 1, 'FD');
    doc.setDrawColor(...FOREST);
    doc.setLineWidth(0.7);
    doc.line(x, y, x, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(90);
    doc.text(String(s.label || '').toUpperCase(), x + 3, y + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...FOREST);
    const val = String(s.value ?? '');
    doc.text(doc.splitTextToSize(val, w - 6)[0], x + 3, y + 10.5);
  });
  return y + 18;
}

function drawCharts(doc, charts, y, pageWidth) {
  if (!charts?.length) return y;
  const margin = 14;
  const usable = pageWidth - margin * 2;
  const colW = charts.length > 1 ? (usable - 6) / 2 : usable;
  let maxY = y;
  charts.slice(0, 2).forEach((ch, idx) => {
    const x0 = margin + idx * (colW + 6);
    let cy = y;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...FOREST);
    doc.text(ch.title || '', x0, cy + 3);
    cy += 6;
    const items = (ch.items || []).slice(0, 6);
    const max = Math.max(...items.map((i) => Math.abs(num(i.value))), 1);
    items.forEach((it) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(60);
      const label = String(it.name || '').slice(0, 28);
      doc.text(label, x0, cy + 2.5);
      const barMax = colW - 38;
      const bw = (Math.abs(num(it.value)) / max) * barMax;
      doc.setFillColor(...FOREST);
      doc.rect(x0, cy + 3.5, Math.max(bw, 0.4), 2.4, 'F');
      doc.setTextColor(...FOREST);
      doc.setFont('helvetica', 'bold');
      const val = ch.money ? formatBdt(it.value, { symbol: false }) : formatQty(it.value);
      doc.text(val, x0 + colW, cy + 2.5, { align: 'right' });
      cy += 7;
    });
    maxY = Math.max(maxY, cy);
  });
  return maxY + 3;
}

export async function pdfFromSpec(spec, { logoDataUrl, jsPDF, autoTable } = {}) {
  if (!jsPDF || !autoTable) {
    throw new Error('jsPDF and autoTable are required');
  }
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const paintChrome = (isFirst) => {
    const page = doc.internal.getNumberOfPages();
    drawHeader(doc, spec, logoDataUrl, pageWidth, isFirst && page === 1);
  };

  paintChrome(true);
  let y = 52;
  if (spec.filters) y = 54;
  y = drawSummary(doc, spec.summary, y, pageWidth);
  y = drawCharts(doc, spec.charts, y, pageWidth);
  y += 2;

  const cols = visibleColumns(spec.columns);
  const body = [];
  const hasRows = (spec.sections || []).some((s) => (s.rows || []).length);

  if (!hasRows) {
    body.push([
      {
        content: spec.emptyText || 'No transactions in this period.',
        colSpan: Math.max(cols.length, 1),
        styles: { halign: 'center', textColor: 110, fontStyle: 'italic', fontSize: 9 },
      },
    ]);
  } else {
    (spec.sections || []).forEach((sec) => {
      if (sec.title) {
        body.push([
          {
            content: String(sec.title).toUpperCase(),
            colSpan: cols.length,
            styles: {
              fillColor: FOREST,
              textColor: LIME,
              fontStyle: 'bold',
              fontSize: 8,
              halign: 'left',
            },
          },
        ]);
      }
      (sec.rows || []).forEach((row) => {
        body.push(
          cols.map((c) => ({
            content: cellText(c, row) || (c.type ? '—' : ''),
            styles: {
              halign: c.type === 'money' || c.type === 'qty' ? 'right' : (c.align || 'left'),
              textColor: row.__alert ? [159, 18, 57] : INK,
              ...(row.__alert ? { fillColor: [255, 241, 242] } : {}),
              fontStyle: 'normal',
            },
          })),
        );
      });
      if (sec.subtotal) {
        body.push(
          cols.map((c, i) => ({
            content:
              c.key in sec.subtotal
                ? cellText(c, sec.subtotal)
                : i === 0
                  ? 'Subtotal'
                  : '',
            styles: {
              fontStyle: 'bold',
              fillColor: CREAM,
              textColor: FOREST,
              halign: c.type === 'money' || c.type === 'qty' ? 'right' : 'left',
            },
          })),
        );
      }
    });
    if (spec.grandTotal) {
      body.push(
        cols.map((c, i) => ({
          content:
            c.key in spec.grandTotal
              ? cellText(c, spec.grandTotal)
              : i === 0
                ? (spec.grandTotal.label || 'Grand Total')
                : '',
          styles: {
            fontStyle: 'bold',
            fillColor: FOREST,
            textColor: LIME,
            halign: c.type === 'money' || c.type === 'qty' ? 'right' : 'left',
          },
        })),
      );
    }
  }

  autoTable(doc, {
    startY: y,
    head: [cols.map((c) => c.header)],
    body,
    theme: 'plain',
    margin: { top: 52, left: margin, right: margin, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: cols.length > 8 ? 6.5 : 7.5,
      cellPadding: { top: 1.4, bottom: 1.4, left: 1.2, right: 1.2 },
      textColor: INK,
      lineColor: RULE,
      lineWidth: 0.15,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: FOREST,
      textColor: LIME,
      fontStyle: 'bold',
      fontSize: cols.length > 8 ? 6 : 7,
      halign: 'center',
    },
    columnStyles: cols.reduce((acc, c, i) => {
      acc[i] = {
        halign: c.type === 'money' || c.type === 'qty' ? 'right' : (c.align || 'left'),
        cellWidth: c.pdfWidth || 'auto',
      };
      return acc;
    }, {}),
    didDrawPage: (data) => {
      const page = data.pageNumber;
      // Header is already drawn on page 1 before the table; later pages need it.
      if (page > 1) {
        drawHeader(doc, spec, logoDataUrl, pageWidth, false);
      }
      const total = '{total}';
      drawFooter(doc, spec, pageWidth, pageHeight, page, total);
    },
  });

  let sigY = (doc.lastAutoTable?.finalY || y) + 12;
  if (sigY > pageHeight - 36) {
    doc.addPage();
    drawHeader(doc, spec, logoDataUrl, pageWidth, false);
    sigY = 54;
  }
  drawSignatures(doc, sigY, pageWidth);

  const total = doc.internal.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    drawFooter(doc, spec, pageWidth, pageHeight, i, total);
  }

  return doc;
}

export function saveBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(spec) {
  const text = csvFromSpec(spec);
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  saveBlob(reportFileName(spec.title, 'csv'), blob);
}

export async function downloadXlsx(spec) {
  const XLSX = await import('xlsx');
  const wb = workbookFromSpec(spec, XLSX);
  XLSX.writeFile(wb, reportFileName(spec.title, 'xlsx'));
}

export async function downloadPdf(spec, logoDataUrl) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default || autoTableModule.autoTable;
  const doc = await pdfFromSpec(spec, { logoDataUrl, jsPDF, autoTable });
  doc.save(reportFileName(spec.title, 'pdf'));
}


/** Download a PDF that is a pixel-accurate capture of the on-screen report sheet. */
export async function downloadPdfFromElement(element, filename) {
  if (!element) throw new Error('Report sheet is not ready');
  const html2canvas = (await import('html2canvas')).default;
  const { jsPDF } = await import('jspdf');

  const prevClass = element.className;
  element.classList.add('inv-capture');
  // Let layout settle after flattening shadows for the capture.
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  const width = element.offsetWidth || element.scrollWidth;
  const height = element.offsetHeight || element.scrollHeight;
  if (width < 50 || height < 50) {
    element.className = prevClass;
    throw new Error('Report sheet is not ready to capture');
  }

  const rect = element.getBoundingClientRect();
  let canvas;
  try {
    canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: element.scrollWidth,
      height: element.scrollHeight,
      windowWidth: Math.max(element.scrollWidth, element.offsetWidth),
      scrollX: -rect.left,
      scrollY: -rect.top,
    });
  } finally {
    element.className = prevClass;
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const usableW = pageW - margin * 2;
  const usableH = pageH - margin * 2 - 6; // room for a small page label
  const pxPerMm = canvas.width / usableW;
  const pageHeightPx = usableH * pxPerMm;

  const rootRect = element.getBoundingClientRect();
  const scale = canvas.width / Math.max(element.offsetWidth, 1);
  const breaks = [0];
  element.querySelectorAll('tr, thead, header, section, footer, .inv-sign').forEach((n) => {
    const r = n.getBoundingClientRect();
    const top = Math.round((r.top - rootRect.top) * scale);
    const bottom = Math.round((r.bottom - rootRect.top) * scale);
    if (top > 0) breaks.push(top);
    if (bottom > 0) breaks.push(bottom);
  });
  breaks.push(canvas.height);
  const unique = [...new Set(breaks)].sort((a, b) => a - b);

  function snap(cut, start) {
    let best = cut;
    unique.forEach((b) => {
      if (b > start + 48 && b <= cut) best = b;
    });
    return Math.min(best, canvas.height);
  }

  let y = 0;
  let page = 0;
  while (y < canvas.height - 1) {
    const rawCut = Math.min(y + pageHeightPx, canvas.height);
    const cut = rawCut >= canvas.height - 8 ? canvas.height : snap(rawCut, y);
    const sliceH = Math.max(1, Math.floor(cut - y));
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = sliceH;
    const ctx = pageCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    const img = pageCanvas.toDataURL('image/jpeg', 0.95);
    if (page > 0) pdf.addPage();
    const hMm = sliceH / pxPerMm;
    pdf.addImage(img, 'JPEG', margin, margin, usableW, hMm);
    y = cut;
    page += 1;
  }

  const total = pdf.internal.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(`Page ${i} of ${total}`, pageW - margin, pageH - 5, { align: 'right' });
  }
  pdf.save(filename || reportFileName('Report', 'pdf'));
  return pdf;
}

export function logoToDataUrl(src) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}


export function eid(x) {
  return x?.id ?? x?._id ?? '';
}

export function listOf(d) {
  if (Array.isArray(d)) return d;
  if (d && Array.isArray(d.rows)) return d.rows;
  if (d && Array.isArray(d.data)) return d.data;
  return [];
}

export function isPoReceived(po) {
  if (!po) return false;
  return Boolean(
    po.deliveryConfirmedAt ||
    po.convertedToBillId ||
    po.deliveryStatus === 'Delivered' ||
    po.status === 'Fulfilled'
  );
}

export function orderedQty(it) {
  const a = Number(it?.purchaseQty);
  if (Number.isFinite(a) && a) return a;
  return Number(it?.quantity) || 0;
}

export function purchaseItemList(p) {
  if (Array.isArray(p?.items)) return p.items;
  if (Array.isArray(p?.PurchaseItems)) return p.PurchaseItems;
  if (Array.isArray(p?.BillLineItems)) return p.BillLineItems;
  return [];
}

export function relName(row, ...keys) {
  for (const k of keys) {
    const v = row?.[k];
    if (v && typeof v === 'object' && v.name) return v.name;
    if (typeof v === 'string' && v) return v;
  }
  return '';
}
