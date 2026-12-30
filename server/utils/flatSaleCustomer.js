// Flat / land sales store Customer.id in customerId (the booking form loads
// /api/customers). Joining ChartOfAccount on that same number shows whichever
// ledger happens to share the id — often a different person or even Cash.
const { Op } = require('sequelize');
const Customer = require('../models/Customer');
const ChartOfAccount = require('../models/ChartOfAccount');

function asPlain(row) {
  if (!row) return row;
  return typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
}

function pickFlatSaleCustomer(sale, customersById, accountsById) {
  const id = Number(sale?.customerId);
  const nested = sale?.Customer
    || (sale?.customer && typeof sale.customer === 'object' && sale.customer.name ? sale.customer : null);
  const customer = (Number.isInteger(id) && customersById.get(id))
    || nested
    || null;
  const account = (Number.isInteger(id) && accountsById.get(id))
    || sale?.ChartOfAccount
    || null;
  const crmName = sale?.CrmClient?.Customer?.name || sale?.CrmClient?.name || '';
  const name = String(customer?.name || crmName || account?.name || '').trim();
  return {
    customer: customer || null,
    account: account || null,
    name,
  };
}

async function loadLookups(ids) {
  const unique = [...new Set((ids || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!unique.length) {
    return { customersById: new Map(), accountsById: new Map() };
  }
  const [customers, accounts] = await Promise.all([
    Customer.findAll({
      where: { id: { [Op.in]: unique } },
      attributes: ['id', 'code', 'name', 'mobile', 'email', 'address'],
    }),
    ChartOfAccount.findAll({
      where: { id: { [Op.in]: unique } },
      attributes: ['id', 'code', 'name', 'mobile', 'email', 'contactType'],
    }),
  ]);
  return {
    customersById: new Map(customers.map((row) => [Number(row.id), row.get({ plain: true })])),
    accountsById: new Map(accounts.map((row) => [Number(row.id), row.get({ plain: true })])),
  };
}

function applyCustomer(plain, lookups) {
  if (!plain) return plain;
  const picked = pickFlatSaleCustomer(plain, lookups.customersById, lookups.accountsById);
  plain.customerName = picked.name || '';
  if (picked.customer) {
    plain.Customer = picked.customer;
    plain.customer = picked.customer;
  } else if (picked.account) {
    plain.customer = picked.account;
  }
  return plain;
}

async function attachFlatSaleCustomers(input) {
  const many = Array.isArray(input);
  const plains = (many ? input : [input]).map(asPlain).filter(Boolean);
  const lookups = await loadLookups(plains.map((sale) => sale.customerId));
  plains.forEach((sale) => applyCustomer(sale, lookups));
  return many ? plains : plains[0] || null;
}

async function resolveFlatSaleCustomerName(sale, fallback = '') {
  const [attached] = [await attachFlatSaleCustomers(asPlain(sale) || {})];
  return attached?.customerName || fallback;
}

async function customerNameMap(customerIds) {
  const lookups = await loadLookups(customerIds);
  const names = {};
  [...lookups.customersById.keys(), ...lookups.accountsById.keys()].forEach((id) => {
    const picked = pickFlatSaleCustomer({ customerId: id }, lookups.customersById, lookups.accountsById);
    if (picked.name) names[id] = picked.name;
  });
  return names;
}

module.exports = {
  pickFlatSaleCustomer,
  attachFlatSaleCustomers,
  resolveFlatSaleCustomerName,
  customerNameMap,
};
