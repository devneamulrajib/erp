// Shared portal security and Phase 5 helpers. Routes call these so the
// same rules can be unit-tested without booting MySQL.

const PORTAL_ROLES = ['customer', 'supplier', 'vendor', 'employee', 'investor', 'site_manager'];

const OFFICE_REQUEST_STATUSES = ['Pending', 'In Progress', 'Resolved'];

function accountTypeOf(role) {
  const r = String(role || '').toLowerCase();
  return PORTAL_ROLES.includes(r) ? r : '';
}

function audienceOf(role) {
  if (role === 'supplier' || role === 'vendor') return 'supplier';
  return accountTypeOf(role) || 'customer';
}

function portalAccessFlag(account) {
  if (!account) return false;
  const raw = account.portal_access ?? account.portalAccess ?? account.createUser;
  if (raw === false || raw === 0 || raw === '0') return false;
  return true;
}

function hasPortalPassword(account) {
  if (!account) return false;
  const data = account.dataValues || account;
  const hasField = Object.prototype.hasOwnProperty.call(data, 'portalPassword')
    || Object.prototype.hasOwnProperty.call(data, 'portal_password');
  if (!hasField) return true;
  return Boolean(account.portal_password || account.portalPassword);
}

function isAccountInactive(account, role) {
  const status = String(account?.status || '').toLowerCase();
  if (role === 'employee' && status === 'inactive') return true;
  if (role === 'investor' && status === 'inactive') return true;
  if (role === 'site_manager' && status === 'inactive') return true;
  return false;
}

// Disabled / inactive portal accounts must fail on the next request, not
// after the 7-day JWT expires.
function isPortalAccountActive(account, role) {
  if (!account) return false;
  if (!portalAccessFlag(account)) return false;
  if (!hasPortalPassword(account)) return false;
  if (isAccountInactive(account, role)) return false;
  return true;
}

function portalRequestScope(portalUser) {
  const accountType = accountTypeOf(portalUser?.role) || 'customer';
  const customerId = Number(portalUser?.customerId || portalUser?.id);
  return { customerId, accountType };
}

function notificationScope(portalUser) {
  const role = portalUser?.role;
  return {
    audience: audienceOf(role),
    audienceId: Number(portalUser?.customerId || portalUser?.id),
    accountType: accountTypeOf(role),
  };
}

function requestVisibleTo(row, portalUser) {
  if (!row || !portalUser) return false;
  const scope = portalRequestScope(portalUser);
  const rowType = row.accountType || 'customer';
  return Number(row.customerId) === scope.customerId && rowType === scope.accountType;
}

function notificationVisibleTo(row, portalUser) {
  if (!row || !portalUser) return false;
  const scope = notificationScope(portalUser);
  const rowType = row.accountType || row.audience;
  return row.audience === scope.audience
    && Number(row.audienceId) === scope.audienceId
    && (!scope.accountType || !rowType || rowType === scope.accountType || (scope.accountType === 'vendor' && rowType === 'supplier'));
}

function quoteRespondBlockReason(quote, decision) {
  if (!['Accepted', 'Rejected'].includes(decision)) return 'Invalid decision';
  if (!quote) return 'Not found';
  const status = String(quote.status || '');
  if (status === 'Accepted' || status === 'Rejected') {
    return 'This quote has already been decided';
  }
  return null;
}

function validateAdvancePayload(amount, repaymentMonths) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return 'Amount must be a finite number greater than 0';
  }
  const months = Number(repaymentMonths);
  if (!Number.isFinite(months) || months <= 0) {
    return 'Repayment months must be a finite number greater than 0';
  }
  return null;
}

function positiveId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function validateMaterialRequisitionPayload(body = {}) {
  const projectId = positiveId(body.projectId || body.project);
  if (!projectId) return { error: 'projectId is required' };
  const items = Array.isArray(body.items) ? body.items : [];
  const cleaned = items
    .map((it) => ({
      itemName: String(it.itemName || it.name || '').trim(),
      unit: String(it.unit || '').trim(),
      demandQty: Number(it.demandQty || it.qty) || 0,
      details: String(it.details || '').trim(),
    }))
    .filter((it) => it.itemName);
  if (!cleaned.length) return { error: 'Add at least one material item' };
  if (!cleaned.some((it) => it.demandQty > 0)) return { error: 'At least one item needs a quantity greater than zero' };
  return {
    projectId,
    siteId: positiveId(body.siteId || body.site),
    titleOfWork: String(body.titleOfWork || body.title || '').trim() || 'Material requisition',
    task: String(body.task || '').trim(),
    demandDate: String(body.demandDate || body.date || '').slice(0, 10) || null,
    note: String(body.note || body.remarks || '').trim(),
    items: cleaned,
  };
}

function validateServiceRequisitionPayload(body = {}) {
  const projectId = positiveId(body.projectId || body.project);
  if (!projectId) return { error: 'projectId is required' };
  const titleOfWork = String(body.titleOfWork || body.title || '').trim();
  if (!titleOfWork) return { error: 'Title of work is required' };
  const items = Array.isArray(body.items) ? body.items : [];
  const cleaned = items
    .map((it) => ({
      name: String(it.name || it.itemName || '').trim(),
      unit: String(it.unit || '').trim(),
      qtyDays: Number(it.qtyDays || it.qty) || 0,
      rate: Number(it.rate) || 0,
      details: String(it.details || '').trim(),
    }))
    .filter((it) => it.name);
  if (!cleaned.length) {
    cleaned.push({
      name: titleOfWork,
      unit: 'job',
      qtyDays: 1,
      rate: Number(body.amount) || 0,
      details: String(body.remarks || '').trim(),
    });
  }
  if (!cleaned.some((it) => it.qtyDays > 0)) return { error: 'At least one item needs a quantity greater than zero' };
  return {
    projectId,
    siteId: positiveId(body.siteId || body.site),
    titleOfWork,
    task: String(body.task || '').trim(),
    requiredByDate: String(body.requiredByDate || body.date || '').slice(0, 10) || null,
    remarks: String(body.remarks || body.note || '').trim(),
    items: cleaned,
  };
}

function validateFundRequisitionPayload(body = {}) {
  const projectId = positiveId(body.projectId || body.project);
  if (!projectId) return { error: 'projectId is required' };
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Amount must be greater than 0' };
  const purpose = String(body.purpose || body.title || '').trim();
  if (!purpose) return { error: 'Purpose is required' };
  return {
    projectId,
    siteId: positiveId(body.siteId || body.site),
    amount,
    purpose,
    category: String(body.category || 'Site Expense').trim() || 'Site Expense',
    payTo: String(body.payTo || '').trim(),
    remarks: String(body.remarks || '').trim(),
    requiredBy: String(body.requiredBy || '').slice(0, 10) || null,
    priority: body.priority === 'Urgent' ? 'Urgent' : 'Normal',
  };
}

function validateSiteExpensePayload(body = {}) {
  const projectId = positiveId(body.projectId || body.project);
  if (!projectId) return { error: 'projectId is required' };
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Amount must be greater than 0' };
  const category = String(body.category || body.purpose || 'Site Expense').trim() || 'Site Expense';
  return {
    projectId,
    amount,
    category,
    drAccount: String(body.drAccount || category).trim() || 'Site Expense',
    crAccount: String(body.crAccount || 'Cash').trim() || 'Cash',
    date: body.date || null,
    note: String(body.note || body.remarks || '').trim(),
  };
}

function shapeInstallment(row) {
  const amount = Number(row.amount || 0);
  const recovered = Number(row.recovered || 0);
  return {
    id: row.id,
    date: row.date || null,
    type: row.type || 'Installment',
    amount,
    recovered,
    due: Math.max(amount - recovered, 0),
    paid: Boolean(row.paid) || recovered >= amount && amount > 0,
  };
}

function shapeFlatSale(sale) {
  const installments = (sale.FlatSaleInstallments || sale.installments || []).map(shapeInstallment);
  const paid = Number(sale.paid || 0);
  const due = Number(sale.due || 0);
  const grandTotal = Number(sale.grandTotal || 0);
  return {
    id: sale.id,
    kind: 'flat',
    code: sale.code,
    date: sale.date,
    status: sale.status,
    projectId: sale.projectId,
    projectName: sale.Project?.name || sale.project?.name || null,
    unit: sale.Flat?.flatLandNo || sale.Flat?.unit || sale.flat?.flatLandNo || sale.bookingNo || sale.code,
    size: sale.size || sale.Flat?.size || sale.flat?.size || 0,
    grandTotal,
    paid,
    due,
    bookingMoney: Number(sale.bookingMoney || 0),
    installments,
  };
}

function shapeLandSale(sale) {
  const receipts = (sale.receipts || sale.LandSaleReceipts || []).map((r) => ({
    id: r.id,
    date: r.date,
    amount: Number(r.amount || 0),
    note: r.note || '',
  }));
  return {
    id: sale.id,
    kind: 'land',
    code: sale.code,
    date: sale.date,
    status: sale.status,
    projectId: sale.projectId,
    projectName: sale.Project?.name || sale.project?.name || null,
    unit: sale.whole ? 'Whole land' : `${sale.saleArea || ''} ${sale.areaUnit || ''}`.trim() || sale.code,
    salePrice: Number(sale.salePrice || 0),
    paid: Number(sale.received || 0),
    due: Number(sale.due || 0),
    receipts,
  };
}

function shapeCustomerProperties({ flats = [], lands = [] } = {}) {
  const flatRows = flats.map(shapeFlatSale);
  const landRows = lands.map(shapeLandSale);
  const due = [...flatRows, ...landRows].reduce((sum, row) => sum + Number(row.due || 0), 0);
  const paid = [...flatRows, ...landRows].reduce((sum, row) => sum + Number(row.paid || 0), 0);
  return {
    flats: flatRows,
    lands: landRows,
    totals: { paid, due, count: flatRows.length + landRows.length },
  };
}

function officeStatusOf(status) {
  const s = String(status || '');
  if (['Resolved', 'Completed', 'Approved'].includes(s)) return 'Resolved';
  if (['In Progress', 'Under Review', 'Processing'].includes(s)) return 'In Progress';
  return 'Pending';
}

function normalizeOfficeStatus(status) {
  const s = String(status || '').trim();
  if (OFFICE_REQUEST_STATUSES.includes(s)) return s;
  if (s === 'Submitted') return 'Pending';
  return null;
}

module.exports = {
  PORTAL_ROLES,
  OFFICE_REQUEST_STATUSES,
  accountTypeOf,
  audienceOf,
  portalAccessFlag,
  isPortalAccountActive,
  portalRequestScope,
  notificationScope,
  requestVisibleTo,
  notificationVisibleTo,
  quoteRespondBlockReason,
  validateAdvancePayload,
  validateMaterialRequisitionPayload,
  validateServiceRequisitionPayload,
  validateFundRequisitionPayload,
  validateSiteExpensePayload,
  shapeCustomerProperties,
  shapeFlatSale,
  shapeLandSale,
  officeStatusOf,
  normalizeOfficeStatus,
};
