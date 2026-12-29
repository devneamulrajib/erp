// Pure sale / inventory guards used by flat sales, land sales, purchase-order
// stock, supplier portal status changes, and service-requisition conversion.
// No database access — routes load rows, then call these helpers.

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v) {
  return Math.round(num(v) * 100) / 100;
}

function isFlatAvailable(flat) {
  return Boolean(flat) && String(flat.status || '') === 'Available';
}

function installmentRecoveredTotal(installments) {
  return (Array.isArray(installments) ? installments : []).reduce(
    (sum, inst) => sum + num(inst?.recovered),
    0,
  );
}

// paid = booking money + every installment collection already recorded.
// due never goes below zero.
function recomputeFlatSalePaid({ bookingMoney, installments, grandTotal } = {}) {
  const paid = round2(num(bookingMoney) + installmentRecoveredTotal(installments));
  const due = Math.max(0, round2(num(grandTotal) - paid));
  return { paid, due };
}

function shouldMarkSold(due) {
  return num(due) <= 0;
}

function landSaleBlockReason({ existingSales, whole, saleArea, projectArea } = {}) {
  const sales = Array.isArray(existingSales) ? existingSales : [];
  if (sales.some((s) => s && (s.whole === true || s.whole === 1 || s.whole === 'true'))) {
    return 'This land project has already been sold as a whole, so it cannot be sold again.';
  }

  const soldArea = sales.reduce((sum, s) => sum + num(s?.saleArea), 0);
  const area = projectArea == null || projectArea === '' ? null : num(projectArea);
  const wantsWhole = whole === true || whole === 'true';

  if (wantsWhole && soldArea > 0) {
    return 'This land already has a partial sale, so it cannot be sold as a whole.';
  }

  const nextArea = wantsWhole ? (area == null ? 0 : area) : num(saleArea);
  if (!wantsWhole && !(nextArea > 0)) {
    return 'Add how much land is being sold, or mark it as the whole land.';
  }

  if (area != null && area > 0 && soldArea + nextArea - area > 0.0001) {
    const remaining = Math.max(0, area - soldArea);
    return `Only ${remaining} of this land is still available. Selling ${nextArea} would oversell the project.`;
  }

  return null;
}

// Stock counts a purchase order only after the office confirms delivery.
function poReceived(po) {
  return Boolean(po && po.deliveryConfirmedAt);
}

const DELIVERY_RANK = { Pending: 0, Shipped: 1, Delivered: 2 };

function lockedSupplierOrderReason(order) {
  if (!order) return 'Order not found';
  const status = String(order.status || '');
  if (status === 'Cancelled') return 'This order has been cancelled and can no longer be updated.';
  if (status === 'Fulfilled') return 'This order is already fulfilled and can no longer be updated.';
  if (status === 'Confirmed' || order.deliveryConfirmedAt) {
    return 'This order has already been confirmed and can no longer be updated.';
  }
  return null;
}

function deliveryStatusBlockReason(order, nextStatus) {
  const locked = lockedSupplierOrderReason(order);
  if (locked) return locked;
  if (!Object.prototype.hasOwnProperty.call(DELIVERY_RANK, nextStatus)) {
    return 'Invalid delivery status';
  }
  const current = order.deliveryStatus || 'Pending';
  const currentRank = DELIVERY_RANK[current] ?? 0;
  if (DELIVERY_RANK[nextStatus] < currentRank) {
    return 'Delivery status cannot move backward.';
  }
  return null;
}

function acknowledgeBlockReason(order) {
  const locked = lockedSupplierOrderReason(order);
  if (locked) return locked;
  if (String(order.deliveryStatus || '') === 'Delivered') {
    return 'This order has already been delivered and can no longer be acknowledged.';
  }
  if (String(order.status || '') === 'Acknowledged' || order.supplierConfirmedAt) {
    return 'This order has already been acknowledged.';
  }
  return null;
}

function isServiceRequisitionApproved(requisition) {
  if (!requisition || requisition.status === 'draft' || requisition.rejected) return false;
  const approvals = requisition.approvals || requisition.ServiceRequisitionApprovals || [];
  return approvals.length > 0 && approvals.every((a) => a && a.approved);
}

function convertServiceRequisitionBlockReason(requisition, target = 'workorder') {
  if (!requisition) return 'Requisition not found';
  if (!isServiceRequisitionApproved(requisition)) {
    return 'Only an approved service requisition can be converted.';
  }
  if ((target === 'workorder' || target === 'both') && requisition.convertedToWorkorderId) {
    return 'This requisition has already been converted to a contractor work order.';
  }
  if ((target === 'bill' || target === 'both') && requisition.convertedToBillId) {
    return 'This requisition has already been converted to a contractor bill.';
  }
  return null;
}

function mapRequisitionItemsToWork(items) {
  return (Array.isArray(items) ? items : []).map((it) => {
    const quantity = num(it.qtyDays ?? it.quantity);
    const rate = num(it.rate);
    return {
      itemId: it.serviceItemId || it.itemId || null,
      itemName: it.name || it.itemName || '',
      description: it.details || it.description || '',
      unit: typeof it.unit === 'object' ? (it.unit?.name || '') : (it.unit || ''),
      quantity,
      rate,
      amount: round2(quantity * rate),
    };
  });
}

module.exports = {
  num,
  round2,
  isFlatAvailable,
  installmentRecoveredTotal,
  recomputeFlatSalePaid,
  shouldMarkSold,
  landSaleBlockReason,
  poReceived,
  deliveryStatusBlockReason,
  acknowledgeBlockReason,
  lockedSupplierOrderReason,
  isServiceRequisitionApproved,
  convertServiceRequisitionBlockReason,
  mapRequisitionItemsToWork,
};
