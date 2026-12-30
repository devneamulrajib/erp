// Pure goods-receipt quantity and payable helpers. Routes load rows, then
// call these so the same rules can be unit-tested without MySQL.

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v) {
  return Math.round((num(v) + Number.EPSILON) * 100) / 100;
}

function orderedQty(item) {
  const purchase = num(item?.purchaseQty);
  if (purchase) return purchase;
  return num(item?.quantity);
}

function remainingQty(ordered, previouslyReceived) {
  return Math.max(0, round2(num(ordered) - num(previouslyReceived)));
}

function linePayable(acceptedQty, rate) {
  return round2(num(acceptedQty) * num(rate));
}

function validateReceiptLine({ ordered, previouslyReceived, receivedQty, acceptedQty, rejectedQty, rejectReason }) {
  const orderedN = round2(ordered);
  const prior = round2(previouslyReceived);
  const received = round2(receivedQty);
  const accepted = round2(acceptedQty);
  const rejected = round2(rejectedQty);
  const remaining = remainingQty(orderedN, prior);

  if (received < 0 || accepted < 0 || rejected < 0) {
    return 'Quantities cannot be negative';
  }
  if (received === 0 && accepted === 0 && rejected === 0) {
    return null;
  }
  if (round2(accepted + rejected) !== received) {
    return 'Accepted qty plus rejected/damaged qty must equal received qty';
  }
  if (rejected > 0 && !String(rejectReason || '').trim()) {
    return 'Add a reason for rejected or damaged goods';
  }
  if (received - remaining > 0.001) {
    return `Received qty ${received} is more than the remaining ${remaining}`;
  }
  return null;
}

function receiptHasLines(lines) {
  return (Array.isArray(lines) ? lines : []).some((line) => num(line.receivedQty) > 0);
}

function summarizePoReceipts({ items = [], receipts = [] } = {}) {
  const counted = (Array.isArray(receipts) ? receipts : []).filter((r) => {
    const status = String(r.status || '');
    return status === 'Pending' || status === 'Approved';
  });
  const approved = counted.filter((r) => String(r.status) === 'Approved');

  const lines = (Array.isArray(items) ? items : []).map((item) => {
    const itemId = Number(item.id);
    const ordered = orderedQty(item);
    const rate = num(item.rate);
    let received = 0;
    let accepted = 0;
    let rejected = 0;
    let pendingReceived = 0;
    for (const receipt of counted) {
      for (const line of receipt.items || receipt.GoodsReceiptItems || []) {
        if (Number(line.purchaseOrderItemId) !== itemId) continue;
        const rec = num(line.receivedQty);
        if (String(receipt.status) === 'Approved') {
          received += rec;
          accepted += num(line.acceptedQty);
          rejected += num(line.rejectedQty);
        } else {
          pendingReceived += rec;
        }
      }
    }
    received = round2(received);
    accepted = round2(accepted);
    rejected = round2(rejected);
    pendingReceived = round2(pendingReceived);
    const short = round2(Math.max(0, ordered - received));
    return {
      purchaseOrderItemId: itemId,
      itemName: item.itemName,
      unit: item.unit,
      ordered,
      received,
      accepted,
      rejected,
      pendingReceived,
      remaining: remainingQty(ordered, received + pendingReceived),
      short,
      rate,
      orderedAmount: linePayable(ordered, rate),
      payableAmount: linePayable(accepted, rate),
    };
  });

  const orderedAmount = round2(lines.reduce((s, l) => s + l.orderedAmount, 0));
  const payableAmount = round2(lines.reduce((s, l) => s + l.payableAmount, 0));
  const orderedQtyTotal = round2(lines.reduce((s, l) => s + l.ordered, 0));
  const receivedQtyTotal = round2(lines.reduce((s, l) => s + l.received, 0));
  const acceptedQtyTotal = round2(lines.reduce((s, l) => s + l.accepted, 0));
  const shortQtyTotal = round2(lines.reduce((s, l) => s + l.short, 0));
  const rejectedQtyTotal = round2(lines.reduce((s, l) => s + l.rejected, 0));
  const pendingCount = (Array.isArray(receipts) ? receipts : []).filter((r) => String(r.status) === 'Pending').length;
  const approvedCount = approved.length;
  const hasReceipts = (Array.isArray(receipts) ? receipts : []).length > 0;

  let receiveStatus = 'Pending';
  if (approvedCount && shortQtyTotal <= 0 && rejectedQtyTotal <= 0) receiveStatus = 'Received';
  else if (approvedCount && shortQtyTotal > 0) receiveStatus = 'Short';
  else if (approvedCount || pendingCount) receiveStatus = 'Partial';

  return {
    lines,
    orderedAmount,
    payableAmount,
    orderedQty: orderedQtyTotal,
    receivedQty: receivedQtyTotal,
    acceptedQty: acceptedQtyTotal,
    shortQty: shortQtyTotal,
    rejectedQty: rejectedQtyTotal,
    pendingCount,
    approvedCount,
    hasReceipts,
    receiveStatus,
  };
}

function paymentCapMessage({ paid, payableAmount, orderedAmount, override, overrideReason }) {
  const paidN = round2(paid);
  const cap = round2(payableAmount);
  if (paidN <= cap + 0.01) return null;
  if (override) {
    if (!String(overrideReason || '').trim()) {
      return 'Admin override needs a reason';
    }
    if (paidN > round2(orderedAmount) + 0.01) {
      return `Payment cannot exceed the ordered value (${round2(orderedAmount)}) even with override`;
    }
    return null;
  }
  return `Payment (${paidN}) is more than the received payable amount (${cap}). Record only what was accepted, or use admin override with a reason.`;
}

module.exports = {
  num,
  round2,
  orderedQty,
  remainingQty,
  linePayable,
  validateReceiptLine,
  receiptHasLines,
  summarizePoReceipts,
  paymentCapMessage,
};
