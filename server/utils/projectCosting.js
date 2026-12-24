// server/utils/projectCosting.js
// Read-only detailed costing for one project (GET /api/projects/:id/costing).
// Uses exactly the same documents and filters as utils/projectFinancials.js,
// so the detailed total always equals the P&L "Cost to build", but goes down
// to line level wherever the ERP stores lines:
//   Material    Purchase -> purchaseitems; supplier Bill -> billlineitems
//   Contractor  ContractorBill -> contractorbillitems
//   Labour      LabourBill -> labourbillitems (qty/days, rate, gross, security, net)
//   Site cash   FundRequisition (no line table: one line per requisition, with
//               its payments from fundrequisitionpayments)
//   Other       Expense (head = category) and PaymentVoucher (head = debit account)
// When a document's lines don't add up to its total (VAT, discount, delivery,
// security), an explicit "adjustment" line carries the difference.
require('../models/associations'); // make sure FK columns (purchaseId, billId ...) are defined
const { Op } = require('sequelize');

const load = (name) => {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
};
const Project = load('Project');
const Purchase = load('Purchase');
const PurchaseItem = load('PurchaseItem');
const Bill = load('Bill');
const BillLineItem = load('BillLineItem');
const ContractorBill = load('ContractorBill');
const ContractorBillItem = load('ContractorBillItem');
const LabourBill = load('LabourBill');
const LabourBillItem = load('LabourBillItem');
const FundRequisition = load('FundRequisition');
const FundRequisitionPayment = load('FundRequisitionPayment');
const Expense = load('Expense');
const PaymentVoucher = load('PaymentVoucher');
const Flat = load('Flat');
const Item = load('Item');
const Category = load('Category');
const Party = load('Party');
const ChartOfAccount = load('ChartOfAccount');
const ChartOfGroup = load('ChartOfGroup');
const { expenseCostCategory, norm } = require('./projectCostCategory');
const { groupsById } = require('./expenseAccountScope');

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;
const dead = (status) => /reject|cancel/i.test(String(status || ''));
const toDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const rows = (Model, where) => (Model ? Model.findAll({ where, raw: true }).catch(() => []) : Promise.resolve([]));
const byIds = (Model, field, ids) => (ids.length ? rows(Model, { [field]: ids }) : Promise.resolve([]));
const uniq = (list) => [...new Set(list.filter((v) => v != null && v !== ''))];
const strip = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const CATEGORY_LABELS = {
  material: 'Material',
  contractor: 'Contractor & services',
  labour: 'Labour',
  site: 'Site cash (fund requisitions)',
  other: 'Other project expenses',
};

function parseRange(query = {}) {
  const from = toDate(query.from);
  const to = toDate(query.to);
  if (to) to.setHours(23, 59, 59, 999);
  return { from, to };
}
const inRange = (d, { from, to }) => {
  if (!from && !to) return true;
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
};

async function projectCosting(id, query = {}) {
  const project = await Project.findByPk(id, { attributes: { exclude: ['image'] }, raw: true });
  if (!project) return null;
  const range = parseRange(query);
  const keep = (r, date) => !dead(r.status) && inRange(toDate(date), range);

  const [purchasesAll, billsAll, cBillsAll, lBillsAll, fundAll, expensesAll, pvAll, flats] = await Promise.all([
    rows(Purchase, { projectId: project.id }),
    rows(Bill, { projectId: project.id }),
    rows(ContractorBill, { projectId: project.id }),
    rows(LabourBill, { projectId: project.id }),
    rows(FundRequisition, { projectId: project.id }),
    Expense
      ? Expense.findAll({
        where: { [Op.or]: [{ projectId: project.id }, { project: project.name }] },
        raw: true,
      }).catch(() => [])
      : Promise.resolve([]),
    rows(PaymentVoucher, { project: project.name }),
    rows(Flat, { projectId: project.id }),
  ]);

  // Supplier bills only (customer bills are revenue, not cost).
  const coaIds = uniq([...billsAll.map((b) => b.customerId), ...purchasesAll.map((p) => p.supplierId)]);
  const coas = await byIds(ChartOfAccount, 'id', coaIds);
  const coaById = Object.fromEntries(coas.map((c) => [c.id, c]));

  const purchases = purchasesAll.filter((r) => keep(r, r.date) && num(r.grandTotal));
  const bills = billsAll.filter((r) => coaById[r.customerId]?.contactType === 'Supplier' && keep(r, r.date) && num(r.grandTotal));
  const cBills = cBillsAll.filter((r) => keep(r, r.date) && num(r.grandTotal));
  const lBills = lBillsAll.filter((r) => keep(r, r.date) && (num(r.totalPayable) || num(r.grandTotal)));
  const funds = fundAll.filter((r) => !r.cancelled && !r.rejected && keep(r, r.date) && num(r.paidAmount));
  const expenses = expensesAll.filter((r) => keep(r, r.date) && num(r.amount));
  const pvs = pvAll.filter((r) => !r.invoiceBill && keep(r, r.date) && num(r.amount));
  const [ledgerAccounts, ledgerGroups] = await Promise.all([
    ChartOfAccount
      ? ChartOfAccount.findAll({ attributes: ['id', 'name', 'chartOfGroupId', 'costCategory'], raw: true }).catch(() => [])
      : Promise.resolve([]),
    ChartOfGroup
      ? ChartOfGroup.findAll({ attributes: ['id', 'name', 'section', 'underId', 'costCategory'], raw: true }).catch(() => [])
      : Promise.resolve([]),
  ]);
  const groupMap = groupsById(ledgerGroups);
  const accountByName = new Map();
  ledgerAccounts.forEach((a) => {
    const key = norm(a.name);
    if (key && !accountByName.has(key)) {
      accountByName.set(key, {
        ...a,
        chartOfGroup: a.chartOfGroupId != null ? groupMap.get(Number(a.chartOfGroupId)) || null : null,
      });
    }
  });

  const [pItems, bItems, cItems, lItems, fPays, parties] = await Promise.all([
    byIds(PurchaseItem, 'purchaseId', purchases.map((r) => r.id)),
    byIds(BillLineItem, 'billId', bills.map((r) => r.id)),
    byIds(ContractorBillItem, 'contractorBillId', cBills.map((r) => r.id)),
    byIds(LabourBillItem, 'labourBillId', lBills.map((r) => r.id)),
    byIds(FundRequisitionPayment, 'fundRequisitionId', funds.map((r) => r.id)),
    byIds(Party, 'id', uniq([...cBills.map((r) => r.partyId), ...lBills.map((r) => r.partyId)])),
  ]);
  const partyById = Object.fromEntries(parties.map((p) => [p.id, p.name]));

  // Item -> material category name (Inventory > Category), matched by itemId or item name.
  const items = await rows(Item, {});
  const cats = await rows(Category, {});
  const catById = Object.fromEntries(cats.map((c) => [c.id, c.name]));
  const itemById = Object.fromEntries(items.map((i) => [i.id, i]));
  const itemByName = Object.fromEntries(items.map((i) => [String(i.name || '').trim().toLowerCase(), i]));
  const itemInfo = (line) => itemById[line.itemId] || itemByName[String(line.itemName || '').trim().toLowerCase()] || null;

  const lines = [];
  const docs = [];
  const push = (line) => lines.push({ ...line, amount: round2(num(line.amount)) });
  const addAdjustment = (doc, linesTotal, base) => {
    const diff = round2(num(doc.total) - linesTotal);
    if (Math.abs(diff) >= 1) {
      push({
        ...base,
        key: `${doc.key}-adj`,
        item: linesTotal ? 'Adjustment (VAT / discount / delivery / security)' : '(no line items on this document)',
        description: linesTotal ? 'Difference between the document total and its lines' : doc.title || '',
        qty: null, unit: '', rate: null,
        amount: diff,
        isAdjustment: true,
      });
    }
  };

  // ---------- Material: purchases ----------
  purchases.forEach((p) => {
    const doc = {
      key: `purchase-${p.id}`, category: 'material', source: 'Purchase', ref: p.code || `Purchase #${p.id}`, date: p.date,
      party: coaById[p.supplierId]?.name || '', title: p.titleOfWork || strip(p.note) || 'Material purchase',
      total: num(p.grandTotal), paid: num(p.paid), due: num(p.due), link: '/inventory-module/purchase-list',
      extra: { subtotal: num(p.subtotal), discount: num(p.discount), deliveryCharge: num(p.deliveryCharge) },
    };
    docs.push(doc);
    const its = pItems.filter((i) => i.purchaseId === p.id);
    const base = { category: 'material', source: 'Purchase', docKey: doc.key, ref: doc.ref, date: doc.date, party: doc.party, link: doc.link };
    let sum = 0;
    its.forEach((i) => {
      const info = itemInfo(i);
      const amount = num(i.amount) || num(i.quantity) * num(i.rate);
      sum += amount;
      push({
        ...base, key: `pi-${i.id}`, subcategory: (info && catById[info.categoryId]) || 'Uncategorised',
        itemCode: i.itemCode || info?.code || '', item: i.itemName || info?.name || 'Item', description: strip(i.details),
        qty: num(i.quantity) || num(i.purchaseQty), unit: i.unit || info?.unit || '', rate: num(i.rate), amount,
      });
    });
    addAdjustment(doc, sum, { ...base, subcategory: 'Adjustments' });
  });

  // ---------- Material: supplier bills ----------
  bills.forEach((b) => {
    const doc = {
      key: `bill-${b.id}`, category: 'material', source: 'Supplier bill', ref: b.code || `Bill #${b.id}`, date: b.date,
      party: coaById[b.customerId]?.name || '', title: strip(b.contentBody) || 'Supplier bill',
      total: num(b.grandTotal), paid: num(b.paid), due: num(b.due), link: `/billing/bill/${b.id}`,
      extra: { subtotal: num(b.subtotal), vat: num(b.vatAmount), ait: num(b.aitAmount), refWoNo: b.refWoNo || '' },
    };
    docs.push(doc);
    const its = bItems.filter((i) => i.billId === b.id);
    const base = { category: 'material', source: 'Supplier bill', docKey: doc.key, ref: doc.ref, date: doc.date, party: doc.party, link: doc.link };
    let sum = 0;
    its.forEach((i) => {
      const info = itemInfo(i);
      const amount = num(i.amount) || num(i.quantity) * num(i.rate);
      sum += amount;
      push({
        ...base, key: `bi-${i.id}`, subcategory: (info && catById[info.categoryId]) || 'Uncategorised',
        itemCode: info?.code || '', item: i.itemName || info?.name || 'Item', description: strip(i.description),
        qty: num(i.quantity), unit: i.unit || info?.unit || '', rate: num(i.rate), amount,
      });
    });
    addAdjustment(doc, sum, { ...base, subcategory: 'Adjustments' });
  });

  // ---------- Contractor bills ----------
  cBills.forEach((b) => {
    const party = partyById[b.partyId] || 'Contractor';
    const doc = {
      key: `cbill-${b.id}`, category: 'contractor', source: 'Contractor bill', ref: b.code || `CB #${b.id}`, date: b.date,
      party, title: b.titleOfWork || b.task || 'Contractor bill', total: num(b.grandTotal), paid: num(b.paid), due: num(b.due),
      link: `/billing/contract_bill/${b.id}`,
      extra: { subtotal: num(b.subtotal), vat: num(b.vatAmount), securityDeposit: num(b.securityDeposit), refWoNo: b.refWoNo || '' },
    };
    docs.push(doc);
    const base = { category: 'contractor', subcategory: party, source: 'Contractor bill', docKey: doc.key, ref: doc.ref, date: doc.date, party, link: doc.link };
    let sum = 0;
    cItems.filter((i) => i.contractorBillId === b.id).forEach((i) => {
      const amount = num(i.amount) || num(i.quantity) * num(i.rate);
      sum += amount;
      push({ ...base, key: `ci-${i.id}`, item: i.itemName || 'Work item', description: strip(i.description), qty: num(i.quantity), unit: i.unit || '', rate: num(i.rate), amount });
    });
    addAdjustment(doc, sum, base);
  });

  // ---------- Labour bills ----------
  lBills.forEach((b) => {
    const party = partyById[b.partyId] || b.creditLedgerLabel || 'Labour / worker';
    const doc = {
      key: `lbill-${b.id}`, category: 'labour', source: 'Labour bill', ref: b.code || `LB #${b.id}`, date: b.date,
      party, title: b.titleOfWork || b.task || 'Labour / worker bill', total: num(b.totalPayable) || num(b.grandTotal),
      paid: num(b.paid), due: num(b.due), link: `/service/labor-worker-bill-add/${b.id}`,
      extra: { grandTotal: num(b.grandTotal), totalSecurity: num(b.totalSecurity), status: b.status || '' },
    };
    docs.push(doc);
    const base = { category: 'labour', subcategory: party, source: 'Labour bill', docKey: doc.key, ref: doc.ref, date: doc.date, party, link: doc.link };
    let sum = 0;
    lItems.filter((i) => i.labourBillId === b.id).forEach((i) => {
      const amount = num(i.netPayable) || num(i.gross) || num(i.qtyDays) * num(i.rate);
      sum += amount;
      push({
        ...base, key: `li-${i.id}`, item: i.itemName || 'Labour', description: strip(i.description), qty: num(i.qtyDays), unit: i.unit || 'days',
        rate: num(i.rate), amount, gross: num(i.gross), security: num(i.security),
      });
    });
    addAdjustment(doc, sum, base);
  });

  // ---------- Site cash (fund requisitions) ----------
  funds.forEach((f) => {
    const payments = fPays.filter((p) => p.fundRequisitionId === f.id).map((p) => ({
      date: p.date, method: p.method || '', amount: num(p.amount), reference: p.reference || p.transactionId || '', note: p.note || '',
    }));
    const doc = {
      key: `fund-${f.id}`, category: 'site', source: 'Fund requisition', ref: f.reference || `REQ #${f.id}`, date: f.date,
      party: f.payTo || '', title: f.purpose || f.category || 'Site fund', total: num(f.paidAmount), paid: num(f.paidAmount),
      due: 0, link: '/requisition-module/fund-requisition',
      extra: { requested: num(f.amount), approved: num(f.approvedAmount), task: f.task || '', subTask: f.subTask || '', payments },
    };
    docs.push(doc);
    push({
      category: 'site', subcategory: f.category || 'Uncategorised', source: 'Fund requisition', docKey: doc.key, key: `fr-${f.id}`,
      ref: doc.ref, date: f.date, party: doc.party, item: f.purpose || f.category || 'Site fund',
      description: [f.task, f.subTask, f.remarks].filter(Boolean).join(' \u00b7 '), qty: null, unit: '', rate: null,
      amount: num(f.paidAmount), link: doc.link,
    });
  });

  // ---------- Other: expenses and payment vouchers ----------
  expenses.forEach((e) => {
    const account = accountByName.get(norm(e.drAccount)) || null;
    const category = expenseCostCategory(e, {
      account,
      group: account?.chartOfGroup,
      groupsById: groupMap,
    });
    push({
      category, subcategory: e.category || e.drAccount || 'General', source: 'Expense', docKey: `exp-${e.id}`, key: `ex-${e.id}`,
      ref: e.reference || `EXP-${e.id}`, date: e.date, party: e.crAccount ? `Paid from ${e.crAccount}` : '',
      item: e.category || e.drAccount || 'Expense',
      description: [e.drAccount && e.drAccount !== e.category ? `Booked under ${e.drAccount}` : '', e.status].filter(Boolean).join(' · '),
      qty: null, unit: '', rate: null, amount: num(e.amount), link: `/accounts-module/expense/${e.id}`,
    });
  });
  pvs.forEach((v) => {
    const what = v.titleOfWork || v.item || v.debitAccount || 'Payment';
    push({
      category: 'other', subcategory: what, source: 'Payment voucher', docKey: `pv-${v.id}`, key: `pv-${v.id}`,
      ref: v.voucherNo || `PV-${v.id}`, date: v.date, party: v.creditAccount ? `Paid from ${v.creditAccount}` : '',
      item: what,
      description: [
        v.debitAccount && v.debitAccount !== what ? `For ${v.debitAccount}` : '',
        v.task, v.site && `Site ${v.site}`, strip(v.comment),
      ].filter(Boolean).join(' · '),
      qty: null, unit: '', rate: null, amount: num(v.amount), link: '/accounts-module/payment-list',
    });
  });

  lines.forEach((l) => {
    const d = toDate(l.date);
    l.date = d ? d.toISOString() : null;
    l.categoryLabel = CATEGORY_LABELS[l.category];
  });
  docs.forEach((d) => {
    const dt = toDate(d.date);
    d.date = dt ? dt.toISOString() : null;
  });
  lines.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  const totalCost = round2(lines.reduce((s, l) => s + l.amount, 0));
  const sold = flats.filter((f) => f.status === 'Sold');
  const totalSqft = flats.reduce((s, f) => s + num(f.size), 0);
  return {
    project: { id: project.id, code: project.code, name: project.name, location: project.location, budget: num(project.budget) },
    range: { from: query.from || null, to: query.to || null },
    categories: CATEGORY_LABELS,
    totalCost,
    metrics: {
      units: flats.length,
      unitsSold: sold.length,
      totalSqft,
      costPerSqft: totalSqft > 0 ? round2(totalCost / totalSqft) : null,
      costPerUnit: flats.length > 0 ? round2(totalCost / flats.length) : null,
      budget: num(project.budget),
    },
    docs,
    lines,
    coverage: {
      purchasesWithoutLines: purchases.filter((p) => !pItems.some((i) => i.purchaseId === p.id)).length,
      billsWithoutLines: bills.filter((b) => !bItems.some((i) => i.billId === b.id)).length,
      contractorBillsWithoutLines: cBills.filter((b) => !cItems.some((i) => i.contractorBillId === b.id)).length,
      labourBillsWithoutLines: lBills.filter((b) => !lItems.some((i) => i.labourBillId === b.id)).length,
    },
  };
}

module.exports = { projectCosting };
