// server/utils/moneyReceiptPdf.js
//
// Money receipt for one flat/land installment collection (pdfkit, same
// letterhead layout as billPdf.js / payrollPdf.js).
const PDFDocument = require('pdfkit');

const FOREST = '#0f3d33';

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function belowThousand(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', rest ? belowHundred(rest) : ''].filter(Boolean).join(' ');
}

// Bangladesh / South Asian grouping: crore, lakh, thousand.
function integerToWords(num) {
  let n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore) parts.push(`${integerToWords(crore)} Crore`);
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

// 250000.5 -> "Taka Two Lakh Fifty Thousand and Fifty Paisa Only"
function amountInWords(amount) {
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const taka = Math.floor(value);
  const paisa = Math.round((value - taka) * 100);
  return `Taka ${integerToWords(taka)}${paisa ? ` and ${belowHundred(paisa)} Paisa` : ''} Only`;
}

// 250000 -> "2,50,000" (BD grouping)
function bdNumber(v) {
  const value = Math.round((Number(v) || 0) * 100) / 100;
  const [int, dec] = Math.abs(value).toFixed(2).split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = rest ? `${rest},${last3}` : last3;
  return `${value < 0 ? '-' : ''}${grouped}${dec !== '00' ? `.${dec}` : ''}`;
}

function fmtDate(d) {
  if (!d) return '-';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
}

function receiptNoFor(payment) {
  return `MR-${String(payment.id).padStart(6, '0')}`;
}

/**
 * data: {
 *   payment: { id, date, amount, method, receiptNo, comment },
 *   installment: { id, date, type, amount, recovered },
 *   installmentNo, installmentCount,
 *   sale: { code, bookingNo, grandTotal, paid, due },
 *   buyer, project, unit, receivedBy
 * }
 */
function buildMoneyReceiptPdf(data, stream) {
  const { payment, installment, sale } = data;
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(stream);

  // Letterhead
  doc.fontSize(20).fillColor(FOREST).text('TRIKON', { align: 'center' });
  doc.fontSize(9).fillColor('#6b7280').text('HOLDINGS', { align: 'center' });
  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor(FOREST).lineWidth(1.5).stroke();
  doc.moveDown(1);

  doc.fontSize(18).fillColor('#111827').text('MONEY RECEIPT', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#6b7280').text(`Receipt No: ${receiptNoFor(payment)}`, { align: 'center' });
  doc.moveDown(1.5);

  const rows = [
    ['Date', fmtDate(payment.date)],
    ['Received from (buyer)', data.buyer || '-'],
    ['Project', data.project || '-'],
    ['Flat / Land', data.unit || '-'],
    ['Sale code / Booking no', [sale.code, sale.bookingNo].filter(Boolean).join(' / ') || '-'],
    ['Installment', `${installment.type || 'Installment'}${data.installmentNo ? ` ${data.installmentNo} of ${data.installmentCount}` : ''}${installment.date ? ` (due ${fmtDate(installment.date)})` : ''}`],
    ['Payment method', payment.method || 'Cash'],
  ];
  if (payment.accountName) rows.push(['Received into', payment.accountName]);
  if (payment.receiptNo) rows.push(['Cheque / reference no', payment.receiptNo]);
  if (payment.comment) rows.push(['Note', payment.comment]);

  let y = doc.y;
  rows.forEach(([label, value], i) => {
    if (i % 2 === 0) doc.rect(50, y - 4, 495, 22).fill('#f6f5f0');
    doc.fontSize(10).fillColor('#6b7280').text(label, 58, y, { width: 170 });
    doc.fontSize(10).fillColor('#111827').text(String(value), 230, y, { width: 310 });
    y += 22;
  });

  // Amount box
  y += 14;
  doc.rect(50, y, 495, 64).lineWidth(1).strokeColor(FOREST).stroke();
  doc.fontSize(10).fillColor('#6b7280').text('Amount received', 62, y + 10);
  doc.fontSize(20).fillColor(FOREST).text(`Tk ${bdNumber(payment.amount)}`, 62, y + 26);
  doc.fontSize(10).fillColor('#374151').text(`In words: ${amountInWords(payment.amount)}`, 250, y + 14, { width: 285 });
  y += 84;

  // Running balance for this sale
  doc.fontSize(9).fillColor('#6b7280');
  doc.text(`Installment amount: Tk ${bdNumber(installment.amount)}   ·   Collected on this installment: Tk ${bdNumber(installment.recovered)}   ·   Installment due: Tk ${bdNumber(Math.max(0, (Number(installment.amount) || 0) - (Number(installment.recovered) || 0)))}`, 50, y, { width: 495 });
  y += 16;
  doc.text(`Total sale value: Tk ${bdNumber(sale.grandTotal)}   ·   Total paid: Tk ${bdNumber(sale.paid)}   ·   Balance due: Tk ${bdNumber(sale.due)}`, 50, y, { width: 495 });

  // Signatures
  const sigY = Math.max(y + 90, 600);
  doc.moveTo(60, sigY).lineTo(230, sigY).strokeColor('#9ca3af').lineWidth(0.8).stroke();
  doc.moveTo(375, sigY).lineTo(535, sigY).stroke();
  doc.fontSize(9).fillColor('#374151');
  doc.text('Customer signature', 60, sigY + 6, { width: 170, align: 'center' });
  doc.text(`Received by${data.receivedBy ? `: ${data.receivedBy}` : ''}`, 375, sigY + 6, { width: 160, align: 'center' });

  doc.fontSize(8).fillColor('#9ca3af').text(
    `This is a computer-generated receipt from TRIKON ERP. Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })} (Asia/Dhaka).`,
    50, 770, { align: 'center', width: 495 },
  );
  doc.end();
}

module.exports = { buildMoneyReceiptPdf, amountInWords, bdNumber, receiptNoFor };
