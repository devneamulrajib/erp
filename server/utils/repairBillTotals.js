// Idempotent repair: unpaid / partially paid bills (and matching POs) whose
// stored header total drifted from the qty × rate line sum, e.g. 14,646,200
// stored vs 14,646,150 on the items. Fully paid bills are left unchanged.
const {
  computeBillTotals,
  moneyMismatch,
  isFullyPaidBill,
  round2,
  lineAmount,
} = require('./billTotals');

async function repairMismatchedBillTotals() {
  const {
    Bill, BillLineItem, BillPayment, PurchaseOrder, PurchaseOrderItem,
  } = require('../models/associations');

  const bills = await Bill.findAll({
    include: [{ model: BillLineItem }, { model: BillPayment }],
  });

  let repairedBills = 0;
  let repairedLines = 0;
  const repairedBillIds = new Set();

  for (const bill of bills) {
    if (isFullyPaidBill(bill)) continue;
    const items = bill.BillLineItems || [];
    if (!items.length) continue;

    const totals = computeBillTotals({
      vatIncluded: bill.vatIncluded,
      vatPercent: bill.vatPercent,
      aitIncluded: bill.aitIncluded,
      aitPercent: bill.aitPercent,
      interestRate: bill.interestRate,
      payments: bill.BillPayments || [],
    }, items);

    let billChanged = false;
    for (const item of items) {
      const nextAmount = lineAmount(item);
      if (moneyMismatch(item.amount, nextAmount)) {
        item.amount = nextAmount;
        await item.save();
        repairedLines += 1;
        billChanged = true;
      }
    }

    if (
      moneyMismatch(bill.subtotal, totals.subtotal)
      || moneyMismatch(bill.grandTotal, totals.grandTotal)
      || moneyMismatch(bill.vatAmount, totals.vatAmount)
      || moneyMismatch(bill.aitAmount, totals.aitAmount)
      || moneyMismatch(bill.interestAmount, totals.interestAmount)
      || moneyMismatch(bill.paid, totals.paid)
      || moneyMismatch(bill.due, totals.due)
    ) {
      bill.subtotal = totals.subtotal;
      bill.vatAmount = totals.vatAmount;
      bill.aitAmount = totals.aitAmount;
      bill.interestAmount = totals.interestAmount;
      bill.grandTotal = totals.grandTotal;
      bill.paid = totals.paid;
      bill.due = totals.due;
      if (!bill.status || ['Unpaid', 'Partially Paid', 'Paid'].includes(bill.status)) {
        bill.status = totals.derivedStatus;
      }
      await bill.save();
      billChanged = true;
    }

    if (billChanged) {
      repairedBills += 1;
      repairedBillIds.add(bill.id);
    }
  }

  const orders = await PurchaseOrder.findAll({
    include: [{ model: PurchaseOrderItem, as: 'items' }],
  });

  let repairedOrders = 0;
  for (const order of orders) {
    const paidOrder = String(order.paymentStatus || '') === 'Paid';
    if (paidOrder && !repairedBillIds.has(order.convertedToBillId)) continue;

    const items = order.items || [];
    if (!items.length) continue;

    let orderChanged = false;
    for (const item of items) {
      const nextAmount = lineAmount({
        quantity: item.purchaseQty,
        purchaseQty: item.purchaseQty,
        rate: item.rate,
        amount: item.amount,
      });
      if (moneyMismatch(item.amount, nextAmount)) {
        item.amount = nextAmount;
        await item.save();
        orderChanged = true;
      }
    }

    const subtotal = round2(items.reduce((sum, it) => sum + lineAmount({
      quantity: it.purchaseQty,
      purchaseQty: it.purchaseQty,
      rate: it.rate,
      amount: it.amount,
    }), 0));

    if (moneyMismatch(order.subtotal, subtotal) || moneyMismatch(order.grandTotal, subtotal)) {
      order.subtotal = subtotal;
      order.grandTotal = subtotal;
      await order.save();
      orderChanged = true;
    }

    if (orderChanged) repairedOrders += 1;
  }

  if (repairedBills || repairedOrders || repairedLines) {
    console.log(`[migration] repaired bill totals: ${repairedBills} bill(s), ${repairedLines} bill line(s), ${repairedOrders} purchase order(s)`);
  }

  return { repairedBills, repairedLines, repairedOrders };
}

module.exports = { repairMismatchedBillTotals };
