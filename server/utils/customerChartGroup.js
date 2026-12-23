const { Op } = require('sequelize');

// Preferred names, most specific first. Matching is case-insensitive and
// ignores extra spaces so "Sundry  Debtors" still hits.
const CUSTOMER_GROUP_HINTS = [
  'sundry debtors',
  'trade debtors',
  'accounts receivable',
  'account receivable',
  'customer accounts',
  'customers',
  'customer',
  'receivables',
  'receivable',
  'debtors',
];

function normalizeName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function asId(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function pickCustomerGroup(groups) {
  const list = Array.isArray(groups) ? groups.filter((g) => g && g.id != null) : [];
  if (!list.length) return null;

  for (const hint of CUSTOMER_GROUP_HINTS) {
    const exact = list.find((g) => normalizeName(g.name) === hint);
    if (exact) return exact;
  }
  for (const hint of CUSTOMER_GROUP_HINTS) {
    const partial = list.find((g) => normalizeName(g.name).includes(hint));
    if (partial) return partial;
  }
  return null;
}

function optionalText(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function optionalNumber(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function optionalDate(value) {
  if (value === undefined || value === null || value === '') return null;
  return value;
}

function explicitGroupId(body = {}) {
  return asId(body.chartOfGroupId ?? body.chartOfGroup ?? body.chartGroup);
}

async function resolveCustomerChartGroupId(explicit) {
  const given = asId(explicit);
  if (given) return given;

  const ChartOfGroup = require('../models/ChartOfGroup');
  const groups = await ChartOfGroup.findAll({ attributes: ['id', 'name', 'section'] });
  const picked = pickCustomerGroup(groups);
  if (picked) return picked.id;

  // Fall back to the group already used by an existing customer ledger so
  // new customers stay with the rest of Accounts Receivable.
  try {
    const ChartOfAccount = require('../models/ChartOfAccount');
    const existing = await ChartOfAccount.findOne({
      where: {
        contactType: 'Customer',
        chartOfGroupId: { [Op.ne]: null },
      },
      order: [['id', 'DESC']],
      attributes: ['chartOfGroupId'],
    });
    if (existing?.chartOfGroupId) return existing.chartOfGroupId;
  } catch {
    // Chart of accounts may not be available yet; customer create still proceeds.
  }

  return null;
}

function customerWriteFields(body = {}) {
  return {
    name: String(body.name || '').trim(),
    mobile: String(body.mobile || '').trim(),
    email: optionalText(body.email),
    nid: optionalText(body.nid),
    address: optionalText(body.address),
    buyerReference: optionalText(body.buyerReference),
    creditLimit: optionalNumber(body.creditLimit, 0),
    dueDate: optionalDate(body.dueDate),
    openingBalance: optionalNumber(body.openingBalance, 0),
    image: optionalText(body.image),
    createUser: !!body.createUser,
  };
}

module.exports = {
  CUSTOMER_GROUP_HINTS,
  normalizeName,
  pickCustomerGroup,
  resolveCustomerChartGroupId,
  explicitGroupId,
  optionalText,
  optionalNumber,
  optionalDate,
  customerWriteFields,
};
