// Classify flats and land plots for the Book-a-unit picker.
// Precedence: Sold (fully paid) > Due (active sale with due > 0) > Hold > Available.
// Paid/due come from booking money plus installment collections (receipts),
// not from a stale stored total.

const { num, round2, recomputeFlatSalePaid } = require('./saleSafety');

const PICKER_STATUS = {
  AVAILABLE: 'Available',
  DUE: 'Due',
  INSTALLMENT: 'Due',
  SOLD: 'Sold',
  HOLD: 'Hold',
};

const PICKER_SORT = {
  [PICKER_STATUS.AVAILABLE]: 0,
  [PICKER_STATUS.HOLD]: 1,
  [PICKER_STATUS.DUE]: 2,
  [PICKER_STATUS.SOLD]: 3,
};

function wantsIncludeSold(query = {}) {
  const raw = query.includeSold ?? query.include_sold;
  if (raw === true || raw === 1) return true;
  const value = String(raw == null ? '' : raw).trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

function pickActiveSale(sales) {
  const list = Array.isArray(sales) ? sales.filter(Boolean) : [];
  if (!list.length) return null;
  return [...list].sort((a, b) => Number(b.id || 0) - Number(a.id || 0))[0];
}

function installmentReceipts(installment) {
  return installment?.FlatSaleInstallmentPayments
    || installment?.payments
    || installment?.receipts
    || [];
}

// Prefer money-receipt rows when they are loaded; otherwise use recovered.
function installmentCollected(installment) {
  const receipts = installmentReceipts(installment);
  if (Array.isArray(receipts) && receipts.length) {
    return round2(receipts.reduce((sum, row) => sum + num(row?.amount), 0));
  }
  return round2(installment?.recovered);
}

function saleMoneyFromReceipts(sale) {
  if (!sale) return { paid: 0, due: 0, grandTotal: 0 };
  const installments = sale.FlatSaleInstallments || sale.installments || [];
  const totals = recomputeFlatSalePaid({
    bookingMoney: sale.bookingMoney,
    grandTotal: sale.grandTotal,
    installments: installments.map((row) => ({ recovered: installmentCollected(row) })),
  });
  return {
    paid: totals.paid,
    due: totals.due,
    grandTotal: round2(sale.grandTotal),
  };
}

function buyerNameFromSale(sale, fallback = '') {
  if (!sale) return String(fallback || '').trim();
  return String(
    sale.customerName
    || sale.Customer?.name
    || sale.customer?.name
    || fallback
    || sale.CrmClient?.Customer?.name
    || sale.CrmClient?.name
    || sale.ChartOfAccount?.name
    || '',
  ).trim();
}

function holdMeta(flat = {}) {
  const holdFor = String(flat.customer || flat.holdFor || '').trim();
  const holdAt = flat.updatedAt || flat.holdAt || null;
  return {
    holdFor,
    holdAt: holdAt ? String(holdAt) : null,
  };
}

function emptyHold() {
  return { holdFor: '', holdAt: null };
}

function classifyUnitSale(flat = {}) {
  const sale = pickActiveSale(flat.FlatSales || flat.sales || (flat.sale ? [flat.sale] : []));
  const unitStatus = String(flat.status || '');

  if (!sale) {
    if (unitStatus === 'Sold') {
      return {
        pickerStatus: PICKER_STATUS.SOLD,
        selectable: false,
        saleId: null,
        buyerName: String(flat.soldTo || flat.customer || '').trim(),
        totalPrice: round2(flat.grandTotal),
        totalPaid: round2(flat.paid),
        dueAmount: 0,
        ...emptyHold(),
      };
    }
    if (unitStatus === 'Booked') {
      const due = Math.max(0, round2(flat.due != null ? flat.due : flat.grandTotal));
      return {
        pickerStatus: due > 0 ? PICKER_STATUS.DUE : PICKER_STATUS.SOLD,
        selectable: false,
        saleId: flat.sale?.id || null,
        buyerName: String(flat.soldTo || flat.customer || '').trim(),
        totalPrice: round2(flat.grandTotal),
        totalPaid: round2(flat.paid),
        dueAmount: due,
        ...emptyHold(),
      };
    }
    if (unitStatus === 'Hold') {
      return {
        pickerStatus: PICKER_STATUS.HOLD,
        selectable: false,
        saleId: null,
        buyerName: '',
        totalPrice: round2(flat.grandTotal),
        totalPaid: 0,
        dueAmount: 0,
        ...holdMeta(flat),
      };
    }
    return {
      pickerStatus: PICKER_STATUS.AVAILABLE,
      selectable: true,
      saleId: null,
      buyerName: '',
      totalPrice: round2(flat.grandTotal),
      totalPaid: 0,
      dueAmount: 0,
      ...emptyHold(),
    };
  }

  const money = saleMoneyFromReceipts(sale);
  const pickerStatus = money.due > 0 ? PICKER_STATUS.DUE : PICKER_STATUS.SOLD;
  return {
    pickerStatus,
    selectable: false,
    saleId: sale.id || null,
    buyerName: buyerNameFromSale(sale, flat.soldTo || flat.customer),
    totalPrice: money.grandTotal || round2(flat.grandTotal),
    totalPaid: money.paid,
    dueAmount: money.due,
    ...emptyHold(),
  };
}

function attachPickerSaleStatus(flat = {}) {
  const classified = classifyUnitSale(flat);
  const sale = flat.sale && typeof flat.sale === 'object' ? { ...flat.sale } : flat.sale;
  if (sale && classified.saleId) {
    sale.paid = classified.totalPaid;
    sale.due = classified.dueAmount;
    sale.customerName = classified.buyerName || sale.customerName || '';
    sale.grandTotal = classified.totalPrice;
  }
  return {
    ...flat,
    sale: sale || null,
    pickerStatus: classified.pickerStatus,
    selectable: classified.selectable,
    saleId: classified.saleId,
    buyerName: classified.buyerName,
    totalPrice: classified.totalPrice,
    totalPaid: classified.totalPaid,
    dueAmount: classified.dueAmount,
    holdFor: classified.holdFor,
    holdAt: classified.holdAt,
    soldTo: classified.buyerName || flat.soldTo || '',
    paid: classified.saleId ? classified.totalPaid : flat.paid,
    due: classified.saleId ? classified.dueAmount : flat.due,
  };
}

function sortPickerUnits(units) {
  return [...(units || [])].sort((a, b) => {
    const byStatus = (PICKER_SORT[a.pickerStatus] ?? 9) - (PICKER_SORT[b.pickerStatus] ?? 9);
    if (byStatus) return byStatus;
    return String(a.flatLandNo || a.code || '').localeCompare(
      String(b.flatLandNo || b.code || ''),
      undefined,
      { numeric: true },
    );
  });
}

module.exports = {
  PICKER_STATUS,
  wantsIncludeSold,
  pickActiveSale,
  installmentCollected,
  saleMoneyFromReceipts,
  classifyUnitSale,
  attachPickerSaleStatus,
  sortPickerUnits,
};
