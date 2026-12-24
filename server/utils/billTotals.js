// One source of truth for supplier/customer bill money:
// line amount = qty × rate, rounded to paisa (2 decimals). Header totals
// are the rounded sum of those lines, plus VAT / AIT / interest.

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v) {
  return Math.round((num(v) + Number.EPSILON) * 100) / 100;
}

function itemQty(it) {
  if (!it) return 0;
  if (it.quantity !== undefined && it.quantity !== null && it.quantity !== '') return num(it.quantity);
  if (it.purchaseQty !== undefined && it.purchaseQty !== null && it.purchaseQty !== '') return num(it.purchaseQty);
  return 0;
}

function lineAmount(it) {
  if (!it) return 0;
  const qty = itemQty(it);
  const rate = num(it.rate);
  if (qty !== 0 || rate !== 0) return round2(qty * rate);
  return round2(it.amount);
}

function cleanBillItems(items) {
  return (Array.isArray(items) ? items : []).map((it) => {
    const plain = typeof it?.get === 'function' ? it.get({ plain: true }) : { ...it };
    const quantity = itemQty(plain);
    const rate = num(plain.rate);
    return { ...plain, quantity, rate, amount: lineAmount({ ...plain, quantity, rate }) };
  });
}

function sumLineAmounts(items) {
  return round2((Array.isArray(items) ? items : []).reduce((sum, it) => sum + lineAmount(it), 0));
}

function computeBillTotals(body, items) {
  const cleaned = cleanBillItems(items);
  const subtotal = sumLineAmounts(cleaned);

  const vatIncluded = !!body?.vatIncluded;
  const vatPercent = num(body?.vatPercent);
  const vatAmount = vatIncluded ? round2(subtotal * (vatPercent / 100)) : 0;

  const aitIncluded = !!body?.aitIncluded;
  const aitPercent = num(body?.aitPercent);
  const aitAmount = aitIncluded ? round2(subtotal * (aitPercent / 100)) : 0;

  const interestRate = num(body?.interestRate);
  const interestAmount = round2(subtotal * (interestRate / 100));

  const grandTotal = round2(subtotal + vatAmount + aitAmount + interestAmount);

  const payments = Array.isArray(body?.payments) ? body.payments : [];
  const paid = round2(payments.reduce((sum, p) => sum + num(p.amount), 0));
  const due = round2(grandTotal - paid);

  let derivedStatus;
  if (due <= 0 && grandTotal > 0) derivedStatus = 'Paid';
  else if (paid > 0) derivedStatus = 'Partially Paid';
  else derivedStatus = 'Unpaid';

  return {
    items: cleaned,
    subtotal, vatIncluded, vatPercent, vatAmount,
    aitIncluded, aitPercent, aitAmount,
    interestRate, interestAmount, grandTotal, paid, due,
    derivedStatus,
  };
}

const PAYMENT_EPSILON = 0.01;

function paymentsExceedBillTotal(paid, grandTotal) {
  return round2(paid) > round2(grandTotal) + PAYMENT_EPSILON;
}

function moneyMismatch(stored, computed) {
  return Math.abs(round2(stored) - round2(computed)) > 0.001;
}

function isFullyPaidBill(bill) {
  const paid = num(bill?.paid);
  const due = bill?.due !== undefined && bill?.due !== null ? num(bill.due) : num(bill?.grandTotal) - paid;
  return paid > 0 && due <= PAYMENT_EPSILON;
}

function applyComputedTotals(plain, items, payments) {
  const totals = computeBillTotals({
    vatIncluded: plain.vatIncluded,
    vatPercent: plain.vatPercent,
    aitIncluded: plain.aitIncluded,
    aitPercent: plain.aitPercent,
    interestRate: plain.interestRate,
    payments: payments || plain.BillPayments || plain.payments || [],
  }, items || plain.BillLineItems || plain.items || []);

  plain.BillLineItems = totals.items;
  plain.subtotal = totals.subtotal;
  plain.vatAmount = totals.vatAmount;
  plain.aitAmount = totals.aitAmount;
  plain.interestAmount = totals.interestAmount;
  plain.grandTotal = totals.grandTotal;
  plain.paid = totals.paid;
  plain.due = totals.due;
  return plain;
}

module.exports = {
  num,
  round2,
  itemQty,
  lineAmount,
  cleanBillItems,
  sumLineAmounts,
  computeBillTotals,
  paymentsExceedBillTotal,
  moneyMismatch,
  isFullyPaidBill,
  applyComputedTotals,
  PAYMENT_EPSILON,
};
